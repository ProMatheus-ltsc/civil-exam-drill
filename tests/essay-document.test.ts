import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  DOCUMENT_MAX_CORRECT,
  DOCUMENT_MIN_CORRECT,
  DOCUMENT_OPTIONS,
  DOCUMENT_PROFILES,
  DOCUMENT_ROUND_SIZE,
  DOCUMENT_SCENARIOS,
  buildDocumentQuestions,
  documentAnswerIssue,
  documentProfileById,
  gradeDocumentQuestions,
  isDocumentChoiceCorrect,
} from "../src/essay/document";

/**
 * 公文多选专项的守卫：
 * 生成器是「程序出题」，一旦选项池写错（正确答案不足、干扰项与正确项同义、选项重复），
 * 页面不会报错，只会悄悄出一批没法判的题——所以这里把不变量全部钉死。
 */
describe("公文多选：题库与场景", () => {
  it("每个文种档案都指向真实存在的知识库文档", () => {
    for (const profile of DOCUMENT_PROFILES) {
      expect(
        existsSync(`content/knowledge/essay/${profile.source}.md`),
        `${profile.name} 的 source=${profile.source} 不存在`,
      ).toBe(true);
    }
  });

  it("每个文种的格式与内容选项池都够出一题（正确项 ≥3、干扰项 ≥2）", () => {
    for (const profile of DOCUMENT_PROFILES) {
      for (const [kind, pool] of [
        ["format", profile.format],
        ["content", profile.content],
      ] as const) {
        const good = pool.filter((seed) => seed.ok);
        const bad = pool.filter((seed) => !seed.ok);
        expect(good.length, `${profile.name}/${kind} 正确项不足`).toBeGreaterThanOrEqual(
          DOCUMENT_MAX_CORRECT,
        );
        expect(bad.length, `${profile.name}/${kind} 干扰项不足`).toBeGreaterThanOrEqual(2);
        // 选项文本不能重复，否则洗牌后会出现两个一模一样的选项
        expect(new Set(pool.map((seed) => seed.text)).size).toBe(pool.length);
        // 每个选项都要有解析里的理由，页面直接把 why 渲染出来
        expect(pool.every((seed) => seed.why.trim().length > 0)).toBe(true);
      }
    }
  });

  it("场景不重名、文种都存在、每类文种至少两个场景", () => {
    expect(new Set(DOCUMENT_SCENARIOS.map((item) => item.id)).size).toBe(
      DOCUMENT_SCENARIOS.length,
    );
    for (const scenario of DOCUMENT_SCENARIOS) {
      expect(documentProfileById.has(scenario.profileId), scenario.id).toBe(true);
      expect(scenario.keywords.length).toBeGreaterThan(0);
    }
    for (const profile of DOCUMENT_PROFILES) {
      const count = DOCUMENT_SCENARIOS.filter((item) => item.profileId === profile.id).length;
      expect(count, `${profile.name} 场景不足`).toBeGreaterThanOrEqual(2);
      expect(DOCUMENT_SCENARIOS.length, `场景总数不足一局`).toBeGreaterThanOrEqual(
        DOCUMENT_ROUND_SIZE,
      );
    }
  });
});

describe("公文多选：出题不变量", () => {
  const seeds = Array.from({ length: 30 }, (_, index) => `seed-${index}`);

  it("同一 seed 出题结果完全一致（可重放）", () => {
    const first = buildDocumentQuestions({ seed: "replay" });
    const second = buildDocumentQuestions({ seed: "replay" });
    expect(second).toEqual(first);
  });

  it("一局 8 题、场景不重复、文种不重复", () => {
    for (const seed of seeds) {
      const questions = buildDocumentQuestions({ seed });
      expect(questions).toHaveLength(DOCUMENT_ROUND_SIZE);
      expect(new Set(questions.map((item) => item.scenarioId)).size).toBe(questions.length);
      expect(new Set(questions.map((item) => item.profileId)).size).toBe(questions.length);
    }
  });

  it("每题 5 个选项、正确项 2~3 个、干扰项至少 2 个", () => {
    for (const seed of seeds) {
      for (const question of buildDocumentQuestions({ seed })) {
        expect(question.options, question.stem).toHaveLength(DOCUMENT_OPTIONS);
        expect(question.answerKeys.length).toBeGreaterThanOrEqual(DOCUMENT_MIN_CORRECT);
        expect(question.answerKeys.length).toBeLessThanOrEqual(DOCUMENT_MAX_CORRECT);
        expect(DOCUMENT_OPTIONS - question.answerKeys.length).toBeGreaterThanOrEqual(2);
        // 下标合法且升序、不重复
        expect([...question.answerKeys].sort((a, b) => a - b)).toEqual(question.answerKeys);
        expect(new Set(question.answerKeys).size).toBe(question.answerKeys.length);
        for (const key of question.answerKeys) {
          expect(key).toBeGreaterThanOrEqual(0);
          expect(key).toBeLessThan(question.options.length);
        }
        expect(new Set(question.options).size).toBe(question.options.length);
      }
    }
  });

  it("解析覆盖每一个选项（含干扰项为什么不选），并写明正确答案", () => {
    for (const question of buildDocumentQuestions({ seed: "explain" })) {
      expect(question.explanation).toContain("正确答案：");
      for (const option of question.options) {
        expect(question.explanation, `解析漏了选项：${option}`).toContain(option);
      }
      // 逐项标记：✔ 与 ✘ 的数量要和正误项对上
      const ticks = (question.explanation.match(/✔/g) ?? []).length;
      const crosses = (question.explanation.match(/✘/g) ?? []).length;
      expect(ticks).toBe(question.answerKeys.length);
      expect(crosses).toBe(question.options.length - question.answerKeys.length);
    }
  });

  it("排除最近几局的场景时不撞题（场景池足够时）", () => {
    const first = buildDocumentQuestions({ seed: "round-a" });
    const used = first.map((item) => item.scenarioId);
    const second = buildDocumentQuestions({ seed: "round-b", excludeScenarioIds: used });
    expect(second).toHaveLength(DOCUMENT_ROUND_SIZE);
    const overlap = second.filter((item) => used.includes(item.scenarioId));
    expect(overlap).toEqual([]);
  });

  it("场景不够时宁可放宽排除，也要凑满一局", () => {
    const all = buildDocumentQuestions({ seed: "shrink", count: DOCUMENT_ROUND_SIZE });
    const excludeAll = all.map((item) => item.scenarioId);
    const questions = buildDocumentQuestions({
      seed: "shrink",
      excludeScenarioIds: [...excludeAll, ...excludeAll, ...excludeAll],
    });
    expect(questions).toHaveLength(DOCUMENT_ROUND_SIZE);
  });
});

describe("公文多选：判分（全对才得分）", () => {
  const questions = buildDocumentQuestions({ seed: "grade" }).map((item, index) => ({
    id: `q${index + 1}`,
    answerKeys: item.answerKeys,
    explanation: item.explanation,
    options: item.options,
  }));

  it("选项集合完全相同才算对", () => {
    expect(isDocumentChoiceCorrect([0, 2], [2, 0])).toBe(true);
    expect(isDocumentChoiceCorrect([0, 2], [0])).toBe(false); // 漏选
    expect(isDocumentChoiceCorrect([0, 2], [0, 1, 2])).toBe(false); // 多选
    expect(isDocumentChoiceCorrect([0, 2], [1, 2])).toBe(false); // 错选
    expect(isDocumentChoiceCorrect([0, 2], [])).toBe(false);
  });

  it("全对满分；漏选、错选一律 0 分（不折算半分）", () => {
    const allRight = gradeDocumentQuestions(
      questions,
      questions.map((item) => ({ questionId: item.id, keys: item.answerKeys })),
    );
    expect(allRight.correct).toBe(questions.length);
    expect(allRight.total).toBe(questions.length);

    const missedOne = gradeDocumentQuestions(questions, [
      { questionId: questions[0].id, keys: questions[0].answerKeys.slice(0, 1) },
      ...questions.slice(1).map((item) => ({ questionId: item.id, keys: item.answerKeys })),
    ]);
    expect(missedOne.correct).toBe(questions.length - 1);
    expect(missedOne.marks[0].correct).toBe(false);

    const wrongOne = gradeDocumentQuestions(questions, [
      {
        questionId: questions[0].id,
        keys: questions[0].options
          .map((_, index) => index)
          .filter((index) => !questions[0].answerKeys.includes(index))
          .slice(0, 1),
      },
      ...questions.slice(1).map((item) => ({ questionId: item.id, keys: item.answerKeys })),
    ]);
    expect(wrongOne.correct).toBe(questions.length - 1);
  });

  it("交卷前校验：漏答、重复、越界都要被拦下", () => {
    const base = questions.map((item) => ({ questionId: item.id, keys: item.answerKeys }));
    expect(documentAnswerIssue(questions, base)).toBeNull();
    expect(documentAnswerIssue(questions, base.slice(0, -1))).toContain("未作答");
    expect(documentAnswerIssue(questions, [...base, base[0]])).toContain("重复");
    expect(
      documentAnswerIssue(questions, [
        { questionId: questions[0].id, keys: [99] },
        ...base.slice(1),
      ]),
    ).toContain("越界");
    expect(
      documentAnswerIssue(questions, [{ questionId: "unknown", keys: [0] }, ...base.slice(1)]),
    ).toContain("不属于本局");
    expect(
      documentAnswerIssue(questions, [
        { questionId: questions[0].id, keys: [] },
        ...base.slice(1),
      ]),
    ).toContain("未作答");
  });
});
