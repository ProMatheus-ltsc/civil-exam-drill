/**
 * 把「刚打完的这一局」并进关卡卡片上的进度。
 *
 * 为什么需要它：关卡星级是服务端按 `run_id` 聚合算出来的，而作答要跨境上报
 * （整局一次请求也要 0.7s 起，弱网几秒）。结算后直接等这个往返，用户看到的就是
 * 「打完三星，回地图还是 0 星，刷新一下才出现」——数据没丢，只是慢。
 * 所以先用本地这份成绩把卡片补上，服务端回包（或下次进页面拉进度）再以它为准覆盖。
 *
 * 口径必须与服务端 `loadQuizStatus` 一致：
 *   - 星级取该难度局历史上最好的一局（`Math.max`），不会因为打了一局低分就掉星；
 *   - `total` / `accuracy` 是该模块该难度的**累计**统计，所以要把这一局加上去；
 *   - 累计正确率按「原正确数 + 本局正确数」重算，不能直接对两个百分比取平均。
 */
export type RunProgress = { stars: number; total: number; accuracy: number };

export function mergeRunIntoProgress(
  prev: RunProgress | undefined,
  run: { total: number; correct: number; stars: number },
): RunProgress {
  const prevTotal = prev?.total ?? 0;
  const total = prevTotal + run.total;
  const correct = Math.round((prev?.accuracy ?? 0) * prevTotal) + run.correct;
  return {
    stars: Math.max(prev?.stars ?? 0, run.stars),
    total,
    accuracy: total > 0 ? correct / total : 0,
  };
}
