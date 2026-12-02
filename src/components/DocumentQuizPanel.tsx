/**
 * 公文格式与内容 · 多选专项（申论「公文专项」页签）
 *
 * 一局 8 题、每题 5 选项、正确项 2~3 个，**全对才得分**。
 * 出题时服务端把答案与逐项解析随题下发，所以作答过程完全本地判分、不依赖网络；
 * 交卷才回传作答，服务端按落库的题面重判（不信任客户端结论）。
 *
 * 交互取舍：
 *   - 一题一屏而不是八题铺开——选项文字长，铺开会让卡片失去可读性；
 *   - 选项用 <button>（项目全局 input 有 100% 宽度规则，复选框会被撑满整行）；
 *   - 选择状态用函数式更新，避免同一帧连点多个选项互相覆盖。
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { BookOpen, Check, ChevronLeft, ChevronRight, RefreshCw, X } from "lucide-react";
import { api } from "../api/client";
import { useAsync } from "../hooks/useAsync";

type DocumentQuestion = {
  id: string;
  scenarioId: string;
  profileId: string;
  docName: string;
  kind: "format" | "content";
  stem: string;
  keywords: string[];
  options: string[];
  answerKeys: number[];
  explanation: string;
};

type DocumentMark = {
  questionId: string;
  correct: boolean;
  answerKeys: number[];
  selectedKeys: number[];
  explanation: string;
};

type Round = { roundId: string; questions: DocumentQuestion[] };
type SubmitResult = { roundId: string; correct: number; total: number; marks: DocumentMark[] };
type Summary = {
  rounds: number;
  correct: number;
  answered: number;
  accuracy: number | null;
  openMistakes: number;
  lastAt: string | null;
};

const LETTERS = ["A", "B", "C", "D", "E"];
const KIND_LABEL: Record<DocumentQuestion["kind"], string> = {
  format: "考格式",
  content: "考正文内容",
};

function lettersOf(keys: number[]) {
  return keys
    .slice()
    .sort((a, b) => a - b)
    .map((key) => LETTERS[key] ?? "?")
    .join("、");
}

/** 题干第一行是场景，第二行才是判断要求——结果区只展示场景那一句，避免刷屏 */
function stemHead(stem: string) {
  return stem.split("\n")[0];
}

export function DocumentQuizPanel({ onDoc }: { onDoc: (docId: string) => void }) {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [round, setRound] = useState<Round | null>(null);
  const [selections, setSelections] = useState<Record<string, number[]>>({});
  const [index, setIndex] = useState(0);
  const [result, setResult] = useState<SubmitResult | null>(null);
  const [startedAt, setStartedAt] = useState(0);
  const { busy, run } = useAsync();

  const loadSummary = useCallback(async () => {
    const data = await api<Summary>("/essay/document/summary");
    setSummary(data);
  }, []);

  useEffect(() => {
    void loadSummary().catch(() => setSummary(null));
  }, [loadSummary]);

  const start = () =>
    run(async () => {
      setResult(null);
      setSelections({});
      setIndex(0);
      const data = await api<Round>("/essay/document/round");
      setRound(data);
      setStartedAt(performance.now());
    });

  const toggleOption = (questionId: string, key: number) =>
    setSelections((current) => {
      const picked = current[questionId] ?? [];
      const next = picked.includes(key)
        ? picked.filter((item) => item !== key)
        : [...picked, key].sort((a, b) => a - b);
      return { ...current, [questionId]: next };
    });

  const answeredCount = useMemo(
    () => (round ? round.questions.filter((question) => (selections[question.id] ?? []).length > 0).length : 0),
    [round, selections],
  );

  const submit = () =>
    run(async () => {
      if (!round) return;
      const data = await api<SubmitResult>(`/essay/document/rounds/${round.roundId}/submit`, {
        method: "POST",
        body: JSON.stringify({
          answers: round.questions.map((question) => ({
            questionId: question.id,
            keys: selections[question.id] ?? [],
          })),
          elapsedMs: Math.max(0, Math.round(performance.now() - startedAt)),
          idempotencyKey: crypto.randomUUID(),
        }),
      });
      setResult(data);
      setSelections({});
      await loadSummary();
    });

  const question = round && !result ? round.questions[index] : undefined;
  const pickOf = (id: string) => selections[id] ?? [];
  const questionOf = (questionId: string) =>
    round?.questions.find((item) => item.id === questionId);

  return (
    <section className="doc-quiz">
      <div className="doc-quiz-head">
        <div>
          <p className="eyebrow">申论写作 · 公文专项</p>
          <h3>公文格式与内容</h3>
          <p className="muted">
            一局 8 题，每道题给一个真题式行文要求，问「格式要素」或「正文该写什么」。
            <strong>多选题全对才得分</strong>，漏选、错选都是 0 分——考场上公文扣的就是这些细节。
          </p>
        </div>
        <div className="doc-quiz-stats">
          {summary ? (
            <>
              <span>已练 {summary.rounds} 局</span>
              {summary.accuracy !== null && <span>正确率 {summary.accuracy}%</span>}
              <span>待复习错题 {summary.openMistakes}</span>
            </>
          ) : (
            <span>还没练过</span>
          )}
        </div>
      </div>

      {!round && !result && (
        <div className="doc-quiz-actions">
          <button onClick={start} disabled={busy}>
            {busy ? "出题中…" : "开始一局"}
          </button>
          <button className="secondary" onClick={() => onDoc("essay-day30")}>
            <BookOpen size={14} /> 先看 Day 30 通用格式
          </button>
        </div>
      )}

      {round && !result && question && (
        <div className="doc-quiz-body">
          <div className="doc-quiz-progress">
            <span>
              第 {index + 1} / {round.questions.length} 题
            </span>
            <span className="doc-quiz-dots" aria-hidden>
              {round.questions.map((item, dotIndex) => (
                <i
                  key={item.id}
                  className={
                    dotIndex === index
                      ? "is-current"
                      : pickOf(item.id).length
                        ? "is-done"
                        : ""
                  }
                />
              ))}
            </span>
            <span className="muted">
              已作答 {answeredCount}/{round.questions.length}
            </span>
          </div>

          <div className="doc-quiz-meta">
            <span className="doc-quiz-doc">{question.docName}</span>
            <span className={`doc-quiz-kind k-${question.kind}`}>{KIND_LABEL[question.kind]}</span>
            {question.keywords.map((keyword) => (
              <span className="doc-quiz-keyword" key={keyword}>
                {keyword}
              </span>
            ))}
          </div>

          <p className="doc-quiz-stem">{question.stem}</p>

          <div className="doc-quiz-options">
            {question.options.map((option, optionIndex) => {
              const picked = pickOf(question.id).includes(optionIndex);
              return (
                <button
                  key={option}
                  type="button"
                  className={`doc-quiz-option ${picked ? "is-picked" : ""}`}
                  aria-pressed={picked}
                  onClick={() => toggleOption(question.id, optionIndex)}
                >
                  <span className="doc-quiz-box" aria-hidden>
                    {picked ? <Check size={12} /> : null}
                  </span>
                  <span className="doc-quiz-option-key">{LETTERS[optionIndex]}</span>
                  <span className="doc-quiz-option-text">{option}</span>
                </button>
              );
            })}
          </div>

          <div className="doc-quiz-nav">
            <button
              className="secondary"
              disabled={index === 0}
              onClick={() => setIndex((current) => Math.max(0, current - 1))}
            >
              <ChevronLeft size={14} /> 上一题
            </button>
            <span className="muted">
              {pickOf(question.id).length === 0
                ? "至少选一项"
                : `已选 ${lettersOf(pickOf(question.id))}`}
            </span>
            {index < round.questions.length - 1 ? (
              <button onClick={() => setIndex((current) => current + 1)}>
                下一题 <ChevronRight size={14} />
              </button>
            ) : (
              <button onClick={submit} disabled={busy || answeredCount < round.questions.length}>
                {busy
                  ? "交卷中…"
                  : answeredCount < round.questions.length
                    ? `还差 ${round.questions.length - answeredCount} 题`
                    : "交卷"}
              </button>
            )}
          </div>
        </div>
      )}

      {result && (
        <div className="doc-quiz-body">
          <div className="doc-quiz-score">
            <strong>
              {result.correct} / {result.total}
            </strong>
            <span className="muted">
              全对才得分 ·{" "}
              {result.total > 0 && result.correct === result.total
                ? "本轮满分"
                : `错 ${result.total - result.correct} 题，逐项解析在下面`}
            </span>
          </div>
          {result.marks.map((mark, markIndex) => {
            const source = questionOf(mark.questionId);
            return (
              <article className={`doc-quiz-mark ${mark.correct ? "ok" : "no"}`} key={mark.questionId}>
                <header>
                  <span className="doc-quiz-mark-no">第 {markIndex + 1} 题</span>
                  <span className={mark.correct ? "doc-quiz-tag ok" : "doc-quiz-tag no"}>
                    {mark.correct ? <Check size={12} /> : <X size={12} />}
                    {mark.correct ? "答对" : "答错"}
                  </span>
                  <span className="muted">
                    你选 {lettersOf(mark.selectedKeys) || "—"} · 正确 {lettersOf(mark.answerKeys)}
                  </span>
                </header>
                {source && (
                  <>
                    <p className="doc-quiz-mark-meta">
                      <span className="doc-quiz-doc">{source.docName}</span>
                      <span className={`doc-quiz-kind k-${source.kind}`}>{KIND_LABEL[source.kind]}</span>
                    </p>
                    <p className="doc-quiz-mark-stem">{stemHead(source.stem)}</p>
                  </>
                )}
                <pre className="doc-quiz-explanation">{mark.explanation}</pre>
              </article>
            );
          })}
          <div className="doc-quiz-actions">
            <button onClick={start} disabled={busy}>
              <RefreshCw size={14} /> {busy ? "出题中…" : "再来一局"}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
