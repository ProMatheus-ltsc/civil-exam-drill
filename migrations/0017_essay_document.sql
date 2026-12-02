PRAGMA foreign_keys = ON;

-- 公文格式与内容 · 多选专项（申论写作部分的新板块）
--
-- 为什么要落库：题目由生成器出，但错题本要能原样复现题面——
-- 生成器改文案、调选项池之后，历史错题不能跟着变形，所以题面在出题时就存快照
-- （options_json / answer_keys_json / explanation 全存），错题本只读快照。
--
-- 判分口径：多选题「全对才得分」——漏选、错选一律 0 分。
-- 因此一局的结果按「答对几道」记（correct/total），不折算半分。
--
-- 复习口径与行测错题本一致：连续重做正确 2 次出清；第一次正确安排次日再考，答错重排。

-- 一局一行：出题时插入（total 已知），交卷时回填 correct 与 elapsed_ms。
CREATE TABLE essay_document_rounds (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  seed TEXT NOT NULL,
  total INTEGER NOT NULL CHECK(total > 0),
  correct INTEGER CHECK(correct IS NULL OR correct >= 0),
  elapsed_ms INTEGER,
  idempotency_key TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  submitted_at TEXT,
  UNIQUE(user_id, idempotency_key),
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX idx_essay_document_rounds_user ON essay_document_rounds(user_id, created_at DESC);

-- 题目快照：一局 8 行。scenario_id 用于「跨局不撞场景」，profile_id 便于按文种复盘。
CREATE TABLE essay_document_questions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  round_id TEXT NOT NULL,
  scenario_id TEXT NOT NULL,
  profile_id TEXT NOT NULL,
  doc_name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('format','content')),
  stem TEXT NOT NULL,
  keywords_json TEXT NOT NULL DEFAULT '[]',
  options_json TEXT NOT NULL,
  answer_keys_json TEXT NOT NULL,
  explanation TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY(round_id) REFERENCES essay_document_rounds(id) ON DELETE CASCADE
);

CREATE INDEX idx_essay_document_questions_round ON essay_document_questions(round_id);
CREATE INDEX idx_essay_document_questions_user ON essay_document_questions(user_id, created_at DESC);

-- 每题一次作答记录（首交落一行）；mastered/review_stage 由错题重做推进
CREATE TABLE essay_document_attempts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  question_id TEXT NOT NULL,
  selected_keys_json TEXT NOT NULL,
  correct INTEGER NOT NULL CHECK(correct IN (0,1)),
  mastered INTEGER NOT NULL DEFAULT 0 CHECK(mastered IN (0,1)),
  review_stage INTEGER NOT NULL DEFAULT 0,
  wrong_count INTEGER NOT NULL DEFAULT 0,
  next_review_at TEXT,
  last_reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id, question_id),
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY(question_id) REFERENCES essay_document_questions(id) ON DELETE CASCADE
);

CREATE INDEX idx_essay_document_attempts_open ON essay_document_attempts(user_id, correct, mastered);

-- 重做留痕：既做幂等（同一次提交只推进一步），也保留重做历史。
-- result_json 存整份响应：幂等命中时原样返回，避免重放拿不到 mastered / answerKeys / explanation。
CREATE TABLE essay_document_retries (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  question_id TEXT NOT NULL,
  selected_keys_json TEXT NOT NULL,
  correct INTEGER NOT NULL CHECK(correct IN (0,1)),
  idempotency_key TEXT NOT NULL,
  result_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id, idempotency_key),
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY(question_id) REFERENCES essay_document_questions(id) ON DELETE CASCADE
);

CREATE INDEX idx_essay_document_retries_question ON essay_document_retries(user_id, question_id, created_at DESC);
