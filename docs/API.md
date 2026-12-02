# civil-exam-drill 接口文档

> 本文档由源码自动提取生成（`scripts/gen_api_docs.py`），与代码同步维护。
> 数据落库：Cloudflare D1 `civil-exam-drill-db`。

## 路由总览

| 模块 | 端点数 |
|---|---|
| `/auth` | 6 |
| `/essay` | 5 |
| `/health` | 1 |
| `/knowledge` | 2 |
| `/mock` | 7 |
| `/profile` | 1 |
| `/quiz` | 10 |
| `/schulte` | 2 |
| **合计** | **34** |

## `/auth`

| 方法 | 路径 | 需登录 | 入参 | 主要响应字段 |
|---|---|---|---|---|
| `POST` | `/auth/login` | 公开 | `email`, `password` | `user` |
| `POST` | `/auth/logout` | 是 | — | `loggedOut` |
| `GET` | `/auth/me` | 是 | — | `user`, `expiresAt` |
| `POST` | `/auth/password/forgot` | 是 | `email` | `sent` |
| `POST` | `/auth/password/reset` | 是 | `token`, `password` | `user` |
| `POST` | `/auth/register` | 公开 | `email`, `password`, `nickname` | — |

## `/essay`

| 方法 | 路径 | 需登录 | 入参 | 主要响应字段 |
|---|---|---|---|---|
| `GET` | `/essay/cards` | 是 | — | `cards`, `categories` |
| `POST` | `/essay/reviews` | 是 | `termId`, `rating`, `idempotencyKey` | `termId`, `rating` |
| `GET` | `/essay/reviews/history` | 是 | — | `todayCount` |
| `GET` | `/essay/training` | 是 | — | `stages`, `summary` |
| `POST` | `/essay/training/:levelId` | 是 | `quiz`, `id`, `key` | `stars`, `cleared`, `correct`, `quizTotal`, `marks`, `summary` |

## `/health`

| 方法 | 路径 | 需登录 | 入参 | 主要响应字段 |
|---|---|---|---|---|
| `GET` | `/health` | 公开 | — | `status`, `database`, `time` |

## `/knowledge`

| 方法 | 路径 | 需登录 | 入参 | 主要响应字段 |
|---|---|---|---|---|
| `GET` | `/knowledge` | 是 | — | `items`, `nextCursor` |
| `GET` | `/knowledge/:id` | 是 | — | `id`, `module`, `category`, `title`, `html` |

## `/mock`

| 方法 | 路径 | 需登录 | 入参 | 主要响应字段 |
|---|---|---|---|---|
| `GET` | `/mock/exams` | 是 | — | `active` |
| `POST` | `/mock/exams` | 是 | — | `questionCount`, `limitMs` |
| `GET` | `/mock/exams/:id` | 是 | — | `id`, `status`, `questionCount`, `limitMs`, `startedAt`, `submittedAt`, `durationMs`, `correctCount` |
| `POST` | `/mock/exams/:id/answers` | 是 | `questionId`, `selectedIndex`, `elapsedMs` | `saved` |
| `GET` | `/mock/exams/:id/report` | 是 | — | — |
| `POST` | `/mock/exams/:id/submit` | 是 | — | — |
| `GET` | `/mock/reports/:token` | 公开 | — | — |

## `/profile`

| 方法 | 路径 | 需登录 | 入参 | 主要响应字段 |
|---|---|---|---|---|
| `GET` | `/profile/summary` | 是 | — | — |

## `/quiz`

| 方法 | 路径 | 需登录 | 入参 | 主要响应字段 |
|---|---|---|---|---|
| `POST` | `/quiz/answers` | 是 | `questionId`, `selectedIndex`, `elapsedMs`, `idempotencyKey`, `answers` | `total`, `run`, `attemptId`, `correct`, `answerIndex`, `explanation`, `savedAt` |
| `GET` | `/quiz/catalog` | 是 | — | — |
| `GET` | `/quiz/mistakes` | 是 | — | `items` |
| `PATCH` | `/quiz/mistakes/:questionId/cause` | 是 | `cause` | `questionId`, `cause` |
| `PATCH` | `/quiz/mistakes/:questionId/mastery` | 是 | `mastered` | `questionId`, `mastered`, `reviewStage` |
| `POST` | `/quiz/mistakes/:questionId/retry` | 是 | `selectedIndex`, `elapsedMs`, `idempotencyKey` | `answerIndex`, `explanation` |
| `GET` | `/quiz/progress` | 是 | — | — |
| `POST` | `/quiz/questions` | 是 | `topicId`, `difficulty`, `runId`, `index`, `count`, `questionId`, `selectedIndex`, `elapsedMs`, `idempotencyKey` | `runId`, `runLength`, `questions`, `questionId`, `topicId`, `difficulty`, `index`, `stem` |
| `GET` | `/quiz/stats` | 是 | — | `overall` |
| `GET` | `/quiz/topics` | 是 | — | `topics` |

## `/schulte`

| 方法 | 路径 | 需登录 | 入参 | 主要响应字段 |
|---|---|---|---|---|
| `GET` | `/schulte/results` | 是 | — | `items`, `nextCursor` |
| `POST` | `/schulte/results` | 是 | — | `personalBestMs`, `deltaFromBestMs` |

## 通用约定

- 响应统一信封：`{ success: boolean, data: T | null, error: { code, message } | null }`。
- 认证方式：HttpOnly Cookie 会话（登录后由服务端下发），受保护接口未通过校验返回 401。
- 写接口需带 `Origin` 同源或 `Sec-Fetch-Site` 非 cross-site，否则 403。
- 幂等：带 `idempotencyKey` 的写接口重复提交返回首次结果。
