/**
 * 公文格式与内容 · 多选专项接口
 *
 * 与行测一致的口径：**一局只发一次请求**——出题时把答案与解析随题下发，客户端本地判分；
 * 交卷只回传作答，服务端按自己存下的题面**重新判分**（不信任客户端结论）。
 * 题面在出题时落库，是为了错题本能原样复现（生成器改了题库也不影响历史错题）。
 *
 * 出题时排除最近两局的场景（见 RECENT_SCENARIO_WINDOW），保证「跨局不撞题」。
 */
import { Hono } from "hono";
import { z } from "zod";
import {
  DOCUMENT_MASTERY_STAGE,
  buildDocumentQuestions,
  documentAnswerIssue,
  gradeDocumentQuestions,
  isDocumentChoiceCorrect,
} from "../../src/essay/document";
import type { D1WithBatchLike } from "@shared/core/server/d1";

type EssayDocumentEnv = {
  Bindings: { DB: D1WithBatchLike };
  Variables: { userId: string };
};

export const essayDocumentRoutes = new Hono<EssayDocumentEnv>();

/** 出题时排除最近 2 局用过的场景（8 题/局 × 2 = 16，剩下的场景仍够凑满一局） */
const RECENT_SCENARIO_WINDOW = 16;

const ok = <T>(data: T) => ({ success: true as const, data, error: null });
const fail = (code: string, message: string) => ({
  success: false as const,
  data: null,
  error: { code, message },
});
const iso = (date = new Date()) => date.toISOString();
const uuid = (prefix: string) => `${prefix}_${crypto.randomUUID()}`;

const keysSchema = z.array(z.number().int().min(0).max(4)).min(1).max(5);

const submitSchema = z.object({
  answers: z
    .array(z.object({ questionId: z.string().min(1).max(80), keys: keysSchema }))
    .min(1)
    .max(20),
  elapsedMs: z.number().int().min(0).max(3_600_000),
  idempotencyKey: z.string().uuid(),
});

const retrySchema = z.object({
  keys: keysSchema,
  idempotencyKey: z.string().uuid(),
});

type QuestionRow = {
  id: string;
  scenarioId: string;
  profileId: string;
  docName: string;
  kind: "format" | "content";
  stem: string;
  keywordsJson: string;
  optionsJson: string;
  answerKeysJson: string;
  explanation: string;
};

const QUESTION_COLUMNS =
  "q.id AS id,q.scenario_id AS scenarioId,q.profile_id AS profileId,q.doc_name AS docName,q.kind AS kind,q.stem AS stem,q.keywords_json AS keywordsJson,q.options_json AS optionsJson,q.answer_keys_json AS answerKeysJson,q.explanation AS explanation";

function toQuestion(row: QuestionRow) {
  return {
    id: row.id,
    scenarioId: row.scenarioId,
    profileId: row.profileId,
    docName: row.docName,
    kind: row.kind,
    stem: row.stem,
    keywords: JSON.parse(row.keywordsJson) as string[],
    options: JSON.parse(row.optionsJson) as string[],
    answerKeys: JSON.parse(row.answerKeysJson) as number[],
    explanation: row.explanation,
  };
}

/** 出题：一局 8 题，题目与题面一起落库（客户端拿答案本地判分） */
essayDocumentRoutes.get("/round", async (c) => {
  const userId = c.get("userId");
  const recent = await c.env.DB.prepare(
    "SELECT scenario_id AS scenarioId FROM essay_document_questions WHERE user_id=? ORDER BY created_at DESC LIMIT ?",
  )
    .bind(userId, RECENT_SCENARIO_WINDOW)
    .all<{ scenarioId: string }>();
  const exclude = recent.results.map((row) => row.scenarioId);
  const seed = crypto.randomUUID();
  const drafts = buildDocumentQuestions({ seed, excludeScenarioIds: exclude });
  const roundId = uuid("docr");
  const createdAt = iso();
  const statements = [
    c.env.DB.prepare(
      "INSERT INTO essay_document_rounds(id,user_id,seed,total,created_at) VALUES(?,?,?,?,?)",
    ).bind(roundId, userId, seed, drafts.length, createdAt),
    ...drafts.map((draft, index) =>
      c.env.DB.prepare(
        "INSERT INTO essay_document_questions(id,user_id,round_id,scenario_id,profile_id,doc_name,kind,stem,keywords_json,options_json,answer_keys_json,explanation,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
      ).bind(
        `${roundId}-q${index + 1}`,
        userId,
        roundId,
        draft.scenarioId,
        draft.profileId,
        draft.docName,
        draft.kind,
        draft.stem,
        JSON.stringify(draft.keywords),
        JSON.stringify(draft.options),
        JSON.stringify(draft.answerKeys),
        draft.explanation,
        createdAt,
      ),
    ),
  ];
  await c.env.DB.batch(statements);
  return c.json(
    ok({
      roundId,
      questions: drafts.map((draft, index) => ({
        id: `${roundId}-q${index + 1}`,
        ...draft,
      })),
    }),
  );
});

/** 交卷：服务端按落库题面重判；同一局只能交一次，重复提交返回原结果 */
essayDocumentRoutes.post("/rounds/:roundId/submit", async (c) => {
  const userId = c.get("userId");
  const roundId = c.req.param("roundId");
  const body = await submitSchema.parseAsync(await c.req.json());
  const round = await c.env.DB.prepare(
    "SELECT id,correct,total,submitted_at AS submittedAt,idempotency_key AS idempotencyKey FROM essay_document_rounds WHERE id=? AND user_id=?",
  )
    .bind(roundId, userId)
    .first<{
      id: string;
      correct: number | null;
      total: number;
      submittedAt: string | null;
      idempotencyKey: string | null;
    }>();
  if (!round) return c.json(fail("NOT_FOUND", "这一局不存在或已过期"), 404);

  const rows = await c.env.DB.prepare(
    `SELECT ${QUESTION_COLUMNS} FROM essay_document_questions q WHERE q.round_id=? AND q.user_id=? ORDER BY q.id ASC`,
  )
    .bind(roundId, userId)
    .all<QuestionRow>();
  const questions = rows.results.map(toQuestion);

  // 已交卷：直接回放原结果（同局重放不重复计分）
  if (round.submittedAt) {
    const stored = await c.env.DB.prepare(
      "SELECT question_id AS questionId,selected_keys_json AS selectedKeysJson,correct FROM essay_document_attempts WHERE user_id=? AND question_id IN (SELECT id FROM essay_document_questions WHERE round_id=?)",
    )
      .bind(userId, roundId)
      .all<{ questionId: string; selectedKeysJson: string; correct: number }>();
    const byId = new Map(stored.results.map((row) => [row.questionId, row]));
    return c.json(
      ok({
        roundId,
        correct: Number(round.correct ?? 0),
        total: round.total,
        marks: questions.map((question) => {
          const saved = byId.get(question.id);
          const selectedKeys = saved ? (JSON.parse(saved.selectedKeysJson) as number[]) : [];
          return {
            questionId: question.id,
            correct: Boolean(saved?.correct),
            answerKeys: question.answerKeys,
            selectedKeys,
            explanation: question.explanation,
          };
        }),
      }),
    );
  }

  const issue = documentAnswerIssue(questions, body.answers);
  if (issue) return c.json(fail("ANSWER_INCOMPLETE", issue), 400);

  const result = gradeDocumentQuestions(questions, body.answers);
  const submittedAt = iso();
  const statements = [
    c.env.DB.prepare(
      "UPDATE essay_document_rounds SET correct=?,elapsed_ms=?,idempotency_key=?,submitted_at=? WHERE id=? AND user_id=?",
    ).bind(result.correct, body.elapsedMs, body.idempotencyKey, submittedAt, roundId, userId),
    ...result.marks.map((mark) =>
      c.env.DB.prepare(
        "INSERT INTO essay_document_attempts(id,user_id,question_id,selected_keys_json,correct,mastered,review_stage,wrong_count,next_review_at,created_at) VALUES(?,?,?,?,?,0,0,?,?,?) ON CONFLICT(user_id,question_id) DO NOTHING",
      ).bind(
        uuid("doca"),
        userId,
        mark.questionId,
        JSON.stringify(mark.selectedKeys),
        mark.correct ? 1 : 0,
        mark.correct ? 0 : 1,
        mark.correct ? null : iso(new Date(Date.now() + 600_000)),
        submittedAt,
      ),
    ),
  ];
  await c.env.DB.batch(statements);
  return c.json(ok({ roundId, ...result }));
});

/** 概览：已交卷局数与正确率、待复习错题数（页面顶部展示，不触发出题） */
essayDocumentRoutes.get("/summary", async (c) => {
  const userId = c.get("userId");
  const rounds = await c.env.DB.prepare(
    "SELECT COUNT(*) AS rounds,COALESCE(SUM(correct),0) AS correct,COALESCE(SUM(total),0) AS answered,MAX(submitted_at) AS lastAt FROM essay_document_rounds WHERE user_id=? AND submitted_at IS NOT NULL",
  )
    .bind(userId)
    .first<{ rounds: number; correct: number; answered: number; lastAt: string | null }>();
  const mistakes = await c.env.DB.prepare(
    "SELECT COUNT(*) AS open FROM essay_document_attempts WHERE user_id=? AND correct=0 AND mastered=0",
  )
    .bind(userId)
    .first<{ open: number }>();
  const answered = Number(rounds?.answered ?? 0);
  const correct = Number(rounds?.correct ?? 0);
  return c.json(
    ok({
      rounds: Number(rounds?.rounds ?? 0),
      correct,
      answered,
      accuracy: answered > 0 ? Math.round((correct / answered) * 100) : null,
      openMistakes: Number(mistakes?.open ?? 0),
      lastAt: rounds?.lastAt ?? null,
    }),
  );
});

/** 错题列表：未掌握的错题（全对才得分，答错的整题入册） */
essayDocumentRoutes.get("/mistakes", async (c) => {
  const userId = c.get("userId");
  const limit = Math.min(Math.max(Number(c.req.query("limit") ?? 50) || 50, 1), 100);
  const dueOnly = c.req.query("due") === "1";
  const now = iso();
  const rows = await c.env.DB.prepare(
    `SELECT ${QUESTION_COLUMNS},a.selected_keys_json AS selectedKeysJson,a.review_stage AS reviewStage,a.wrong_count AS wrongCount,a.next_review_at AS nextReviewAt,a.last_reviewed_at AS lastReviewedAt
     FROM essay_document_attempts a JOIN essay_document_questions q ON q.id=a.question_id
     WHERE a.user_id=? AND a.correct=0 AND a.mastered=0${dueOnly ? " AND (a.next_review_at IS NULL OR a.next_review_at<=?)" : ""}
     ORDER BY ${dueOnly ? "a.next_review_at IS NULL DESC,a.next_review_at ASC" : "a.created_at DESC"}
     LIMIT ?`,
  )
    .bind(...(dueOnly ? [userId, now, limit] : [userId, limit]))
    .all<QuestionRow & {
      selectedKeysJson: string;
      reviewStage: number;
      wrongCount: number;
      nextReviewAt: string | null;
      lastReviewedAt: string | null;
    }>();
  const counts = await c.env.DB.prepare(
    "SELECT COUNT(*) AS open,COALESCE(SUM(CASE WHEN next_review_at IS NULL OR next_review_at<=? THEN 1 ELSE 0 END),0) AS due FROM essay_document_attempts WHERE user_id=? AND correct=0 AND mastered=0",
  )
    .bind(now, userId)
    .first<{ open: number; due: number }>();
  return c.json(
    ok({
      items: rows.results.map((row) => ({
        ...toQuestion(row),
        kind: row.kind,
        selectedKeys: JSON.parse(row.selectedKeysJson) as number[],
        reviewStage: Number(row.reviewStage ?? 0),
        wrongCount: Number(row.wrongCount ?? 0),
        nextReviewAt: row.nextReviewAt,
        lastReviewedAt: row.lastReviewedAt,
      })),
      counts: {
        open: Number(counts?.open ?? 0),
        due: Number(counts?.due ?? 0),
      },
    }),
  );
});

/** 错题重做：全对才算对；连续两次答对出清（与行测错题本同口径） */
essayDocumentRoutes.post("/mistakes/:questionId/retry", async (c) => {
  const userId = c.get("userId");
  const questionId = c.req.param("questionId");
  const body = await retrySchema.parseAsync(await c.req.json());
  /**
   * 幂等命中必须返回与首次**同构**的响应：只回一行 { retryId, correct, savedAt } 的话，
   * 前端拿不到 mastered / answerKeys / explanation，重试就永远看不到「已出清」——
   * 所以整份结果直接存进 result_json，重放时原样返回。
   */
  const previous = await c.env.DB.prepare(
    "SELECT result_json AS resultJson FROM essay_document_retries WHERE user_id=? AND idempotency_key=?",
  )
    .bind(userId, body.idempotencyKey)
    .first<{ resultJson: string }>();
  if (previous) return c.json(ok(JSON.parse(previous.resultJson)));

  const mistake = await c.env.DB.prepare(
    `SELECT q.answer_keys_json AS answerKeysJson,q.explanation AS explanation,a.id AS attemptId,a.review_stage AS reviewStage FROM essay_document_attempts a JOIN essay_document_questions q ON q.id=a.question_id WHERE a.user_id=? AND a.question_id=? AND a.correct=0`,
  )
    .bind(userId, questionId)
    .first<{
      answerKeysJson: string;
      explanation: string;
      attemptId: string;
      reviewStage: number;
    }>();
  if (!mistake) return c.json(fail("NOT_FOUND", "错题不存在"), 404);

  const answerKeys = JSON.parse(mistake.answerKeysJson) as number[];
  const correct = isDocumentChoiceCorrect(answerKeys, body.keys);
  const savedAt = iso();
  const reviewStage = correct ? Number(mistake.reviewStage ?? 0) + 1 : 0;
  const mastered = reviewStage >= DOCUMENT_MASTERY_STAGE;
  const nextReviewAt = mastered
    ? null
    : iso(new Date(Date.now() + (correct ? 86_400_000 : 600_000)));
  const retryId = uuid("docrr");
  const payload = {
    retryId,
    correct,
    answerKeys,
    explanation: mistake.explanation,
    mastered,
    reviewStage,
    nextReviewAt,
    savedAt,
  };
  const insert = c.env.DB.prepare(
    "INSERT INTO essay_document_retries(id,user_id,question_id,selected_keys_json,correct,idempotency_key,result_json,created_at) VALUES(?,?,?,?,?,?,?,?)",
  ).bind(
    retryId,
    userId,
    questionId,
    JSON.stringify(body.keys),
    correct ? 1 : 0,
    body.idempotencyKey,
    JSON.stringify(payload),
    savedAt,
  );
  const update = c.env.DB.prepare(
    "UPDATE essay_document_attempts SET mastered=?,review_stage=?,next_review_at=?,last_reviewed_at=?,selected_keys_json=?,wrong_count=wrong_count+? WHERE id=?",
  ).bind(
    mastered ? 1 : 0,
    reviewStage,
    nextReviewAt,
    savedAt,
    JSON.stringify(body.keys),
    correct ? 0 : 1,
    mistake.attemptId,
  );
  try {
    await c.env.DB.batch([insert, update]);
  } catch (error) {
    const raced = await c.env.DB.prepare(
      "SELECT result_json AS resultJson FROM essay_document_retries WHERE user_id=? AND idempotency_key=?",
    )
      .bind(userId, body.idempotencyKey)
      .first<{ resultJson: string }>();
    if (raced) return c.json(ok(JSON.parse(raced.resultJson)));
    throw error;
  }
  return c.json(ok(payload));
});
