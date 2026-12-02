import { describe, expect, it } from "vitest";
import { app } from "../functions/api/[[path]]";
import { DOCUMENT_ROUND_SIZE } from "../src/essay/document";

/**
 * 公文多选接口的契约守卫（出题 → 交卷 → 错题 → 重做）。
 *
 * 这里用一张只认这四张表的极简内存库：SQL 认得出来就按语义返回，认不出来直接抛错——
 * 目的是把「路由里的 SQL 与迁移不一致」这类错误在测试里炸出来，而不是等线上 500。
 */
type Row = Record<string, unknown>;

class MiniDb {
  rounds = new Map<string, Row>();
  questions = new Map<string, Row>();
  attempts = new Map<string, Row>();
  retries = new Map<string, Row>();

  /** 模拟 SQL 里的列别名（真实 D1 会按 AS 返回，这里手动补上，测试才能走到解析逻辑） */
  static aliasedQuestion(row: Row): Row {
    return {
      ...row,
      scenarioId: row.scenario_id,
      profileId: row.profile_id,
      docName: row.doc_name,
      keywordsJson: row.keywords_json,
      optionsJson: row.options_json,
      answerKeysJson: row.answer_keys_json,
    };
  }

  prepare(sql: string) {
    return new MiniStatement(this, sql.replace(/\s+/g, " ").trim());
  }

  async batch(statements: MiniStatement[]) {
    const out: unknown[] = [];
    for (const statement of statements) out.push(await statement.run());
    return out;
  }

  /** 查询：全部返回行数组；聚合查询也返回单行数组，由 first() 取首行 */
  rows(sql: string, values: unknown[]): Row[] {
    // 共享包的会话解析：返回一条有效会话 + 用户
    if (sql.includes("FROM sessions s JOIN users")) {
      return [
        {
          session_id: "ses_test",
          user_id: "usr_test",
          token_hash: String(values[0]),
          expires_at: "2099-01-01T00:00:00Z",
          id: "usr_test",
          email: "test@example.com",
          email_normalized: "test@example.com",
          nickname: "测试用户",
          nickname_normalized: "测试用户",
          status: "active",
          invite_code_id: 1,
          created_at: "2026-01-01T00:00:00Z",
          last_login_at: "2026-01-01T00:00:00Z",
        },
      ];
    }
    if (sql.includes("FROM auth_attempts")) return [{ count: 0 }];

    // 出题：最近用过的场景
    if (sql.startsWith("SELECT scenario_id AS scenarioId FROM essay_document_questions")) {
      return [...this.questions.values()]
        .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
        .slice(0, Number(values[1]))
        .map((row) => ({ scenarioId: row.scenario_id }));
    }
    // 交卷：取本局题目
    if (
      sql.includes("FROM essay_document_questions q WHERE q.round_id=?") &&
      !sql.includes("JOIN")
    ) {
      return [...this.questions.values()]
        .filter(
          (row) => row.round_id === values[0] && row.user_id === values[1],
        )
        .sort((a, b) => String(a.id).localeCompare(String(b.id)))
        .map((row) => MiniDb.aliasedQuestion(row));
    }
    // 交卷：取本局
    if (
      sql.startsWith("SELECT id,correct,total,submitted_at AS submittedAt,idempotency_key AS idempotencyKey FROM essay_document_rounds")
    ) {
      const row = this.rounds.get(String(values[0]));
      return row && row.user_id === values[1] ? [row] : [];
    }
    // 交卷重放：已存作答
    if (
      sql.startsWith("SELECT question_id AS questionId,selected_keys_json AS selectedKeysJson,correct FROM essay_document_attempts")
    ) {
      const roundId = String(values[1]);
      const ids = new Set(
        [...this.questions.values()]
          .filter((row) => row.round_id === roundId)
          .map((row) => String(row.id)),
      );
      return [...this.attempts.values()]
        .filter((row) => row.user_id === values[0] && ids.has(String(row.question_id)))
        .map((row) => ({
          questionId: row.question_id,
          selectedKeysJson: row.selected_keys_json,
          correct: row.correct,
        }));
    }
    // 概览：局数与总正确数
    if (sql.includes("COUNT(*) AS rounds")) {
      const submitted = [...this.rounds.values()].filter(
        (row) => row.user_id === values[0] && row.submitted_at,
      );
      return [
        {
          rounds: submitted.length,
          correct: submitted.reduce((sum, row) => sum + Number(row.correct ?? 0), 0),
          answered: submitted.reduce((sum, row) => sum + Number(row.total ?? 0), 0),
          lastAt: submitted.map((row) => row.submitted_at).sort().pop() ?? null,
        },
      ];
    }
    // 错题计数（两种：只有 open，和 open+due）
    if (sql.includes("COUNT(*) AS open,COALESCE")) {
      const open = [...this.attempts.values()].filter(
        (row) => row.user_id === values[1] && !row.correct && !row.mastered,
      );
      const now = Date.parse(String(values[0]));
      return [
        {
          open: open.length,
          due: open.filter(
            (row) => !row.next_review_at || Date.parse(String(row.next_review_at)) <= now,
          ).length,
        },
      ];
    }
    if (sql.startsWith("SELECT COUNT(*) AS open FROM essay_document_attempts")) {
      return [
        {
          open: [...this.attempts.values()].filter(
            (row) => row.user_id === values[0] && !row.correct && !row.mastered,
          ).length,
        },
      ];
    }
    // 重做：取原题答案与作答阶段
    if (sql.includes("SELECT q.answer_keys_json AS answerKeysJson")) {
      const question = this.questions.get(String(values[1]));
      const attempt = [...this.attempts.values()].find(
        (row) =>
          row.user_id === values[0] &&
          row.question_id === values[1] &&
          !row.correct &&
          !row.mastered,
      );
      if (!question || !attempt) return [];
      return [
        {
          answerKeysJson: question.answer_keys_json,
          explanation: question.explanation,
          attemptId: attempt.id,
          reviewStage: attempt.review_stage,
        },
      ];
    }
    // 错题列表
    if (sql.includes("a.selected_keys_json AS selectedKeysJson")) {
      const dueOnly = sql.includes("a.next_review_at<=?");
      const userId = values[0];
      const now = dueOnly ? Date.parse(String(values[1])) : 0;
      return [...this.attempts.values()]
        .filter((attempt) => attempt.user_id === userId && !attempt.correct && !attempt.mastered)
        .filter(
          (attempt) =>
            !dueOnly ||
            !attempt.next_review_at ||
            Date.parse(String(attempt.next_review_at)) <= now,
        )
        .map((attempt) => {
          const question = this.questions.get(String(attempt.question_id)) as Row;
          return {
            ...MiniDb.aliasedQuestion(question),
            selectedKeysJson: attempt.selected_keys_json,
            reviewStage: attempt.review_stage,
            wrongCount: attempt.wrong_count,
            nextReviewAt: attempt.next_review_at,
            lastReviewedAt: attempt.last_reviewed_at,
          };
        })
        .slice(0, Number(values[values.length - 1]));
    }
    // 重做：幂等查询
    if (sql.startsWith("SELECT result_json AS resultJson FROM essay_document_retries")) {
      const row = [...this.retries.values()].find(
        (item) => item.user_id === values[0] && item.idempotency_key === values[1],
      );
      return row ? [{ resultJson: row.result_json }] : [];
    }
    throw new Error(`MiniDb 未识别的查询：${sql}`);
  }
}

class MiniStatement {
  values: unknown[] = [];
  constructor(
    readonly db: MiniDb,
    readonly sql: string,
  ) {}
  bind(...values: unknown[]) {
    this.values = values;
    return this;
  }
  async first<T>() {
    const rows = this.db.rows(this.sql, this.values);
    return (rows[0] ?? null) as T | null;
  }
  async all<T>() {
    return { results: this.db.rows(this.sql, this.values) as T[] };
  }
  async run() {
    const { db, sql, values } = this;
    if (sql.startsWith("INSERT INTO essay_document_rounds")) {
      db.rounds.set(String(values[0]), {
        id: values[0],
        user_id: values[1],
        seed: values[2],
        total: values[3],
        correct: null,
        elapsed_ms: null,
        idempotency_key: null,
        created_at: values[4],
        submitted_at: null,
      });
      return { success: true };
    }
    if (sql.startsWith("INSERT INTO essay_document_questions")) {
      db.questions.set(String(values[0]), {
        id: values[0],
        user_id: values[1],
        round_id: values[2],
        scenario_id: values[3],
        profile_id: values[4],
        doc_name: values[5],
        kind: values[6],
        stem: values[7],
        keywords_json: values[8],
        options_json: values[9],
        answer_keys_json: values[10],
        explanation: values[11],
        created_at: values[12],
      });
      return { success: true };
    }
    if (sql.startsWith("UPDATE essay_document_rounds SET correct=?")) {
      const row = db.rounds.get(String(values[4]));
      if (row && row.user_id === values[5]) {
        row.correct = values[0];
        row.elapsed_ms = values[1];
        row.idempotency_key = values[2];
        row.submitted_at = values[3];
      }
      return { success: true };
    }
    if (sql.startsWith("INSERT INTO essay_document_attempts")) {
      const key = `${values[1]}:${values[2]}`;
      if (!db.attempts.has(key)) {
        db.attempts.set(key, {
          id: values[0],
          user_id: values[1],
          question_id: values[2],
          selected_keys_json: values[3],
          correct: values[4],
          mastered: 0,
          review_stage: 0,
          wrong_count: values[5],
          next_review_at: values[6],
          last_reviewed_at: null,
          created_at: values[7],
        });
      }
      return { success: true };
    }
    if (sql.startsWith("INSERT INTO essay_document_retries")) {
      db.retries.set(String(values[5]), {
        id: values[0],
        user_id: values[1],
        question_id: values[2],
        selected_keys_json: values[3],
        correct: values[4],
        idempotency_key: values[5],
        result_json: values[6],
        created_at: values[7],
      });
      return { success: true };
    }
    if (sql.startsWith("UPDATE essay_document_attempts SET mastered=?")) {
      const row = [...db.attempts.values()].find((item) => item.id === values[6]);
      if (row) {
        row.mastered = values[0];
        row.review_stage = values[1];
        row.next_review_at = values[2];
        row.last_reviewed_at = values[3];
        row.selected_keys_json = values[4];
        row.wrong_count = Number(row.wrong_count) + Number(values[5]);
      }
      return { success: true };
    }
    if (sql.startsWith("DELETE FROM sessions") || sql.includes("UPDATE sessions")) {
      return { success: true };
    }
    throw new Error(`MiniDb 未识别的写入：${sql}`);
  }
}

const env = {
  ASSETS: {
    async fetch() {
      return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
    },
  },
};
const auth = { cookie: "civil_exam_session=test-session" };

const request = (db: MiniDb, path: string, init: RequestInit = {}) =>
  app.request(
    path,
    { ...init, headers: { ...(init.headers ?? {}), ...auth } },
    { ...env, DB: db as never },
  );

const jsonOf = async (response: Response) => (await response.json()) as {
  success: boolean;
  data: any;
  error: { code: string; message: string } | null;
};

describe("公文多选接口：出题 → 交卷 → 错题 → 重做", () => {
  it("出题返回 8 道带答案与解析的多选题，并落库快照", async () => {
    const db = new MiniDb();
    const response = await request(db, "/api/essay/document/round");
    expect(response.status).toBe(200);
    const payload = await jsonOf(response);
    const questions = payload.data.questions as Array<{
      id: string;
      options: string[];
      answerKeys: number[];
      explanation: string;
      stem: string;
    }>;
    expect(questions).toHaveLength(DOCUMENT_ROUND_SIZE);
    for (const question of questions) {
      expect(question.options).toHaveLength(5);
      expect(question.answerKeys.length).toBeGreaterThanOrEqual(2);
      expect(question.explanation).toContain("正确答案");
    }
    expect(db.rounds.size).toBe(1);
    expect(db.questions.size).toBe(DOCUMENT_ROUND_SIZE);
    expect(db.attempts.size).toBe(0);
  });

  it("交卷按服务端题面判分；同局重复提交不重复计分", async () => {
    const db = new MiniDb();
    const round = await jsonOf(await request(db, "/api/essay/document/round"));
    const questions = round.data.questions as Array<{ id: string; answerKeys: number[] }>;
    const roundId = round.data.roundId as string;
    const answers = questions.map((item) => ({ questionId: item.id, keys: item.answerKeys }));

    const first = await request(db, `/api/essay/document/rounds/${roundId}/submit`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        answers,
        elapsedMs: 60_000,
        idempotencyKey: crypto.randomUUID(),
      }),
    });
    expect(first.status).toBe(200);
    const firstPayload = await jsonOf(first);
    expect(firstPayload.data.correct).toBe(DOCUMENT_ROUND_SIZE);
    expect(firstPayload.data.marks).toHaveLength(DOCUMENT_ROUND_SIZE);
    expect(db.attempts.size).toBe(DOCUMENT_ROUND_SIZE);

    const replay = await jsonOf(
      await request(db, `/api/essay/document/rounds/${roundId}/submit`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          answers,
          elapsedMs: 10,
          idempotencyKey: crypto.randomUUID(),
        }),
      }),
    );
    expect(replay.data.correct).toBe(DOCUMENT_ROUND_SIZE);
    expect(db.rounds.size).toBe(1);

    const summary = await jsonOf(await request(db, "/api/essay/document/summary"));
    expect(summary.data.rounds).toBe(1);
    expect(summary.data.accuracy).toBe(100);
    expect(summary.data.openMistakes).toBe(0);
  });

  it("漏答会被拦下，不写成任何作答", async () => {
    const db = new MiniDb();
    const round = await jsonOf(await request(db, "/api/essay/document/round"));
    const questions = round.data.questions as Array<{ id: string; answerKeys: number[] }>;
    const response = await request(db, `/api/essay/document/rounds/${round.data.roundId}/submit`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        answers: questions.slice(1).map((item) => ({ questionId: item.id, keys: item.answerKeys })),
        elapsedMs: 1000,
        idempotencyKey: crypto.randomUUID(),
      }),
    });
    expect(response.status).toBe(400);
    expect((await jsonOf(response)).error?.code).toBe("ANSWER_INCOMPLETE");
    expect(db.attempts.size).toBe(0);
  });

  it("答错整题入错题本；重做全对一次进阶段，连对两次出清", async () => {
    const db = new MiniDb();
    const round = await jsonOf(await request(db, "/api/essay/document/round"));
    const questions = round.data.questions as Array<{
      id: string;
      options: string[];
      answerKeys: number[];
    }>;
    // 第一题故意选错：挑一个不在正确答案里的选项
    const wrongKeys = [questions[0].options.findIndex((_, index) => !questions[0].answerKeys.includes(index))];
    const answers = questions.map((item, index) => ({
      questionId: item.id,
      keys: index === 0 ? wrongKeys : item.answerKeys,
    }));
    const submitted = await jsonOf(
      await request(db, `/api/essay/document/rounds/${round.data.roundId}/submit`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ answers, elapsedMs: 5000, idempotencyKey: crypto.randomUUID() }),
      }),
    );
    expect(submitted.data.correct).toBe(DOCUMENT_ROUND_SIZE - 1);

    const mistakes = await jsonOf(await request(db, "/api/essay/document/mistakes"));
    expect(mistakes.data.items).toHaveLength(1);
    expect(mistakes.data.items[0].id).toBe(questions[0].id);
    expect(mistakes.data.counts.open).toBe(1);

    const questionId = questions[0].id as string;
    const firstRetry = await jsonOf(
      await request(db, `/api/essay/document/mistakes/${questionId}/retry`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ keys: questions[0].answerKeys, idempotencyKey: crypto.randomUUID() }),
      }),
    );
    expect(firstRetry.data.correct).toBe(true);
    expect(firstRetry.data.mastered).toBe(false);
    expect(firstRetry.data.reviewStage).toBe(1);

    // 第二次重做（换个幂等键）：阶段推到 2，出清
    const retryBody = JSON.stringify({
      keys: questions[0].answerKeys,
      idempotencyKey: crypto.randomUUID(),
    });
    const secondRetry = await jsonOf(
      await request(db, `/api/essay/document/mistakes/${questionId}/retry`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: retryBody,
      }),
    );
    expect(secondRetry.data.mastered).toBe(true);
    expect(secondRetry.data.reviewStage).toBe(2);

    // 同一次重做重复提交（幂等键相同）不能再往前推，且响应与首次同构
    const replay = await jsonOf(
      await request(db, `/api/essay/document/mistakes/${questionId}/retry`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: retryBody,
      }),
    );
    expect(replay.data).toEqual(secondRetry.data);

    const after = await jsonOf(await request(db, "/api/essay/document/mistakes"));
    expect(after.data.items).toHaveLength(0);
    expect(after.data.counts.open).toBe(0);
  });
});
