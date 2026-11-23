/**
 * 结算页「本地先回显」的合并口径。
 *
 * 关卡卡片上的星级/题数/正确率是服务端的累计口径（`loadQuizStatus`），
 * 本地这一份只是提前显示；两份算出不同的数，用户就会看到「打完 3 星，
 * 刷新后变 2 星」这种自相矛盾。这里锁住三条：星级取最好的一局、题数累加、
 * 正确率按正确题数加权（不是两个百分比取平均）。
 */
import { describe, expect, it } from "vitest";
import { mergeRunIntoProgress } from "../src/quiz/progressMerge";

describe("本局成绩并入关卡进度", () => {
  it("首局：直接用本局成绩", () => {
    expect(
      mergeRunIntoProgress(undefined, { total: 10, correct: 10, stars: 3 }),
    ).toEqual({ stars: 3, total: 10, accuracy: 1 });
  });

  it("再打一局低分：星级不掉（取历史最好），题数与正确数累加", () => {
    const merged = mergeRunIntoProgress(
      { stars: 3, total: 10, accuracy: 1 },
      { total: 10, correct: 8, stars: 1 },
    );
    expect(merged.stars).toBe(3);
    expect(merged.total).toBe(20);
    expect(merged.accuracy).toBeCloseTo(0.9, 10);
  });

  it("再打一局满分：星级升到 3 星", () => {
    const merged = mergeRunIntoProgress(
      { stars: 1, total: 10, accuracy: 0.8 },
      { total: 10, correct: 10, stars: 3 },
    );
    expect(merged.stars).toBe(3);
    expect(merged.accuracy).toBeCloseTo(0.9, 10);
  });

  it("正确率按题数加权，不是两次百分比取平均", () => {
    // 历史 30 题全对 + 本局 10 题对 8 题：真实 38/40＝95%，简单平均只有 90%
    const merged = mergeRunIntoProgress(
      { stars: 3, total: 30, accuracy: 1 },
      { total: 10, correct: 8, stars: 1 },
    );
    expect(merged.total).toBe(40);
    expect(merged.accuracy).toBeCloseTo(0.95, 10);
    expect(merged.accuracy).not.toBeCloseTo(0.9, 2);
  });
});
