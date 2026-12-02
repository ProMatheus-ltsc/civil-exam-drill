# civil-exam-drill 数据库 ER 图

> 由 `migrations/*.sql` 自动提取生成，共 19 张业务表。

```mermaid
erDiagram
  auth_attempts {
    INTEGER id
  }
  essay_document_attempts {
    TEXT id
    TEXT user_id
    TEXT question_id
    TEXT selected_keys_json
    INTEGER correct
    INTEGER mastered
    INTEGER review_stage
    INTEGER wrong_count
    TEXT next_review_at
    TEXT last_reviewed_at
    TEXT created_at
  }
  essay_document_questions {
    TEXT id
    TEXT user_id
    TEXT round_id
    TEXT scenario_id
    TEXT profile_id
    TEXT doc_name
    TEXT kind
    TEXT stem
    TEXT keywords_json
    TEXT options_json
    TEXT answer_keys_json
    TEXT explanation
    TEXT created_at
  }
  essay_document_retries {
    TEXT id
    TEXT user_id
    TEXT question_id
    TEXT selected_keys_json
    INTEGER correct
    TEXT idempotency_key
    TEXT result_json
    TEXT created_at
  }
  essay_document_rounds {
    TEXT id
    TEXT user_id
    TEXT seed
    INTEGER total
    INTEGER correct
    INTEGER elapsed_ms
    TEXT idempotency_key
    TEXT created_at
    TEXT submitted_at
  }
  essay_review_events {
    TEXT id
    TEXT user_id
    TEXT term_id
    TEXT rating
    INTEGER interval_days
    TEXT due_at
    TEXT idempotency_key
    TEXT reviewed_at
  }
  essay_submissions {
    TEXT id
    TEXT user_id
    TEXT prompt_id
    TEXT prompt_title
    TEXT title
    TEXT content
    INTEGER word_count
    INTEGER score
    TEXT grade
    TEXT dimensions_json
    TEXT feedback_json
    TEXT created_at
  }
  essay_term_progress {
    TEXT user_id
    TEXT term_id
    INTEGER repetitions
    INTEGER interval_days
    REAL ease
    TEXT due_at
    TEXT last_reviewed_at
    INTEGER remembered_count
    INTEGER forgot_count
  }
  essay_training_progress {
    TEXT user_id
    TEXT level_id
    TEXT notes
    INTEGER stars
    TEXT updated_at
    TEXT quiz_json
  }
  generated_questions {
    TEXT id
    TEXT material_json
    TEXT run_id
  }
  invite_codes {
    INTEGER id
  }
  mock_exam_questions {
    TEXT id
    TEXT exam_id
    INTEGER position
    TEXT topic_id
    TEXT topic_title
    TEXT difficulty
    TEXT stem
    TEXT options_json
    TEXT material_json
    INTEGER answer_index
    TEXT explanation
    INTEGER selected_index
    INTEGER elapsed_ms
    TEXT answered_at
  }
  mock_exams {
    TEXT id
    TEXT user_id
    TEXT status
    INTEGER question_count
    INTEGER duration_limit_ms
    TEXT started_at
    TEXT submitted_at
    INTEGER duration_ms
    INTEGER correct_count
    INTEGER score
    TEXT share_token
    TEXT created_at
  }
  password_resets {
    TEXT id
    TEXT user_id
    TEXT token_hash
    TEXT expires_at
    TEXT used_at
    TEXT created_at
  }
  quiz_attempts {
    TEXT id
    TEXT run_id
    TEXT cause_tag
    INTEGER review_stage
    TEXT next_review_at
    TEXT last_reviewed_at
  }
  quiz_retry_attempts {
    TEXT id
    TEXT user_id
    TEXT question_id
    INTEGER selected_index
    INTEGER correct
    INTEGER duration_ms
    TEXT idempotency_key
    TEXT created_at
  }
  schulte_results {
    TEXT id
  }
  sessions {
    TEXT id
  }
  users {
    TEXT id
    TEXT email
    TEXT email_normalized
    TEXT password_hash
    TEXT username
    TEXT username_normalized
  }
  essay_document_questions ||--o{ essay_document_attempts : "question_id"
  essay_document_questions ||--o{ essay_document_retries : "question_id"
  essay_document_rounds ||--o{ essay_document_questions : "round_id"
  generated_questions ||--o{ quiz_retry_attempts : "question_id"
  mock_exams ||--o{ mock_exam_questions : "exam_id"
  users ||--o{ essay_document_attempts : "user_id"
  users ||--o{ essay_document_questions : "user_id"
  users ||--o{ essay_document_retries : "user_id"
  users ||--o{ essay_document_rounds : "user_id"
  users ||--o{ essay_review_events : "user_id"
  users ||--o{ essay_submissions : "user_id"
  users ||--o{ essay_term_progress : "user_id"
  users ||--o{ essay_training_progress : "user_id"
  users ||--o{ mock_exams : "user_id"
  users ||--o{ password_resets : "user_id"
  users ||--o{ quiz_retry_attempts : "user_id"
```

## 表清单

| 表 | 字段数 | 来源迁移 |
|---|---|---|
| `auth_attempts` | 1 | 0001_initial.sql |
| `essay_document_attempts` | 11 | 0017_essay_document.sql |
| `essay_document_questions` | 13 | 0017_essay_document.sql |
| `essay_document_retries` | 8 | 0017_essay_document.sql |
| `essay_document_rounds` | 9 | 0017_essay_document.sql |
| `essay_review_events` | 8 | 0002_essay_reviews.sql |
| `essay_submissions` | 12 | 0012_essay_submissions.sql |
| `essay_term_progress` | 9 | 0002_essay_reviews.sql |
| `essay_training_progress` | 6 | 0006_essay_training.sql |
| `generated_questions` | 3 | 0001_initial.sql |
| `invite_codes` | 1 | 0001_initial.sql |
| `mock_exam_questions` | 14 | 0011_mock_exams.sql |
| `mock_exams` | 12 | 0011_mock_exams.sql |
| `password_resets` | 6 | 0010_password_resets.sql |
| `quiz_attempts` | 6 | 0001_initial.sql |
| `quiz_retry_attempts` | 8 | 0003_quiz_retry_attempts.sql |
| `schulte_results` | 1 | 0001_initial.sql |
| `sessions` | 1 | 0001_initial.sql |
| `users` | 6 | 0001_initial.sql |
