/**
 * 本地开发 API Mock 服务器
 * 读取 src/generated/knowledge/entries.json 提供知识库 API
 * 同时提供 Auth API 模拟（自动登录）
 */

import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import crypto from 'node:crypto'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const WORKSPACE = path.resolve(__dirname, '..')
const ENTRIES_PATH = path.join(WORKSPACE, 'public/generated/knowledge/entries.json')
const PORT = 4174
/**
 * 人为延迟（毫秒），用来在本地模拟线上/弱网的服务端耗时，验证预取等体验优化：
 *   DEV_API_DELAY_MS=400 node scripts/dev-api-server.mjs
 * 只作用于 /api/quiz/* 的写读接口。
 */
const API_DELAY_MS = Number(process.env.DEV_API_DELAY_MS ?? 0)
const delay = API_DELAY_MS > 0 ? () => new Promise((r) => setTimeout(r, API_DELAY_MS)) : null

// 读取 entries.json
function loadEntries() {
  try {
    const raw = fs.readFileSync(ENTRIES_PATH, 'utf-8')
    const data = JSON.parse(raw)
    return data.entries || []
  } catch (e) {
    console.error('[dev-api] Failed to load entries.json:', e.message)
    return []
  }
}

// 简化的知识条目列表（不含 markdown/html 大字段）
function toListItem(entry) {
  return {
    id: entry.id,
    module: entry.module,
    category: entry.category,
    title: entry.title,
    summary: entry.summary || entry.title,
  }
}

// 与 functions/api/[[path]].ts 的 splitSections 保持一致：按一级/二级标题切段
function splitSections(markdown) {
  const sections = []
  let heading = '正文'
  let lines = []
  for (const line of markdown.split('\n')) {
    if (/^#{1,2}\s+/.test(line)) {
      if (lines.join('\n').trim()) sections.push({ heading, content: lines.join('\n').trim() })
      heading = line.replace(/^#{1,2}\s+/, '')
      lines = []
    } else lines.push(line)
  }
  if (lines.join('\n').trim()) sections.push({ heading, content: lines.join('\n').trim() })
  return sections
}

function takeSection(markdown, name) {
  return splitSections(markdown).find((section) => section.heading === name)?.content ?? ''
}

function parseQuery(url) {
  const idx = url.indexOf('?')
  if (idx === -1) return {}
  const qs = url.slice(idx + 1)
  const params = {}
  for (const part of qs.split('&')) {
    const [k, v] = part.split('=')
    params[decodeURIComponent(k)] = decodeURIComponent(v || '')
  }
  return params
}

const SESSION_COOKIE = 'civil_exam_session'
/** 本地 mock 的邮箱账号与会话（仅内存，重启即失效） */
const authState = {
  users: new Map(), // email -> { id, nickname, email, password }
  sessions: new Map(), // token -> email
  passwordResets: new Map(), // token -> { email, expiresAt }
}
const DEMO_ACCOUNT = { email: 'demo@civil.local', password: 'civil1234', nickname: '开发用户' }
authState.users.set(DEMO_ACCOUNT.email, {
  id: 'dev-user-001',
  nickname: DEMO_ACCOUNT.nickname,
  email: DEMO_ACCOUNT.email,
  password: DEMO_ACCOUNT.password,
})

function cookieValue(req, name) {
  const raw = req.headers.cookie || ''
  for (const part of raw.split(';')) {
    const [key, ...rest] = part.trim().split('=')
    if (key === name) return decodeURIComponent(rest.join('='))
  }
  return ''
}

function currentMockUser(req) {
  const token = cookieValue(req, SESSION_COOKIE)
  if (!token) return null
  const email = authState.sessions.get(token)
  return email ? authState.users.get(email) ?? null : null
}

function publicUser(record) {
  return { id: record.id, nickname: record.nickname, email: record.email }
}

function startMockSession(res, email) {
  const token = crypto.randomUUID().replaceAll('-', '')
  authState.sessions.set(token, email)
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=2592000`,
  )
}

function sendJson(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify(payload))
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    req.on('data', (chunk) => chunks.push(chunk))
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')))
    req.on('error', reject)
  })
}

// ==================== Quiz（模拟闯关双轨；开发占位，与生产同响应形状） ====================
// 关卡目录直接取自 src/generator/catalog.ts（单一事实源），不再手抄一份：
// 手抄副本会和目录脱钩——比如 data_analysis/direct-division.md 被删掉后，副本里的 docId 依然指着一个不存在的文档，
// 本地点「查看知识讲解」就打不开详情页，而线上（functions/api 读 catalog.ts）和本地还不一致。
// 依赖 Node 的类型剥离（≥22.18 默认开启，`node -v` 应 ≥ v22.18）；本文件下方只做“补字段”，不再重复数据。
const catalogUrl = new URL('../src/generator/catalog.ts', import.meta.url).href
const { topics: CATALOG, difficultyRuns: RUN_META, tracks: TRACKS, titleOf, topicBudget, difficultyBudgetMs } =
  await import(catalogUrl)

// 申论 21 天闯关：关卡定义同样直接取自 src/essay/training.ts（单一事实源），本地只维护内存进度
const essayTrainingUrl = new URL('../src/essay/training.ts', import.meta.url).href
const {
  ESSAY_STAGES,
  ESSAY_LEVELS,
  essayMinutes,
  essayPreviousLevel,
  essayUnlocked,
} = await import(essayTrainingUrl)
// 客观题：题库与判分同样取自 src/essay/bank.ts
const essayBankUrl = new URL('../src/essay/bank.ts', import.meta.url).href
const essayRulesUrl = new URL('../src/essay/rules.ts', import.meta.url).href
const { essayStars } = await import(essayRulesUrl)
const { essayQuizIssue, essayQuizOf, gradeEssayQuiz } = await import(essayBankUrl)
// 错因标签同源 src/mistakes.ts，避免本地与线上的可选值不一致
const mistakesUrl = new URL('../src/mistakes.ts', import.meta.url).href
const { MISTAKE_CAUSE_IDS } = await import(mistakesUrl)
/** levelId -> { checked: number[], quiz: [{id,key}], notes: string, stars: number } */
const essayTrainingState = new Map()
// 公文格式与内容 · 多选专项：题库与判分同样取自 src/essay/document.ts（单一事实源）
const essayDocumentUrl = new URL('../src/essay/document.ts', import.meta.url).href
const {
  DOCUMENT_MASTERY_STAGE,
  buildDocumentQuestions,
  documentAnswerIssue,
  gradeDocumentQuestions,
  isDocumentChoiceCorrect,
} = await import(essayDocumentUrl)
/** 本地的公文多选状态：局 / 题面快照 / 作答 / 重做（与线上四张表同形，只是放在内存里） */
const essayDocumentState = {
  rounds: new Map(),
  questions: new Map(),
  attempts: new Map(),
  retries: new Map(),
  recentScenarios: [],
}

const RUN_LENGTH = 10
const DIFFS = ['easy', 'medium', 'hard']
const quizState = {
  questions: new Map(),
  runs: new Map(), // runId -> { topicId, difficulty, answered: [] }
}
/** 本地错题本：questionId -> 题目 + 复习状态（连续答对 2 次出清） */
const mistakeState = {
  items: new Map([
    [
      'q_demo_addition',
      {
        questionId: 'q_demo_addition',
        topicId: 'addition',
        difficulty: 'easy',
        stem: '模拟加法题：486 + 397 =（ ）',
        options: ['873', '883', '893', '783'],
        material: null,
        answerIndex: 1,
        explanation: '486 + 400 - 3 = 886 - 3 = 883。',
        mastered: false,
        wrongCount: 2,
        causeTag: null,
        reviewStage: 0,
        nextReviewAt: new Date(Date.now() - 60_000).toISOString(),
        lastReviewedAt: null,
      },
    ],
    [
      'q_demo_growth',
      {
        questionId: 'q_demo_growth',
        topicId: 'growth-rate',
        difficulty: 'medium',
        stem: '模拟增长率题：基期 800，现期 920，同比增长率为（ ）',
        options: ['12%', '13%', '15%', '18%'],
        material: null,
        answerIndex: 2,
        explanation: '(920 - 800) ÷ 800 = 120 ÷ 800 = 15%。',
        mastered: false,
        wrongCount: 1,
        causeTag: 'calculation',
        reviewStage: 1,
        nextReviewAt: new Date(Date.now() + 86400_000).toISOString(),
        lastReviewedAt: new Date().toISOString(),
      },
    ],
  ]),
}
/** 本地模考：examId -> 考试（含题目与作答），重启即失效 */
const mockExams = new Map()
const topicOfId = (id) => CATALOG.find((t) => t.id === id)
/** 各难度局是否通过（stars ≥1）；模块解锁看前置模块 high 局 */
const passedRuns = () => {
  const starsByKey = new Map() // `${topicId}|${difficulty}` -> stars
  for (const run of quizState.runs.values()) {
    if (run.answered.length < RUN_LENGTH) continue
    const correct = run.answered.filter((a) => a.correct).length
    if (correct < 8) continue
    const key = `${run.topicId}|${run.difficulty}`
    const accuracy = correct / run.answered.length
    const stars = accuracy >= 1 ? 3 : accuracy >= 0.9 ? 2 : 1
    starsByKey.set(key, Math.max(starsByKey.get(key) ?? 0, stars))
  }
  return starsByKey
}
/** 各（模块 × 难度）的累计作答统计：进度卡片上的「N 题 · X%」用它 */
const statsOf = () => {
  const map = new Map()
  for (const run of quizState.runs.values()) {
    const key = `${run.topicId}|${run.difficulty}`
    const acc = map.get(key) ?? { total: 0, correct: 0 }
    acc.total += run.answered.length
    acc.correct += run.answered.filter((a) => a.correct).length
    map.set(key, acc)
  }
  return map
}
const topicUnlocked = (starsByKey, topicId) => {
  const topic = topicOfId(topicId)
  if (!topic) return false
  return (topic.unlock || []).every((prereq) => (starsByKey.get(`${prereq}|hard`) ?? 0) >= 1)
}

const server = http.createServer(async (req, res) => {
  // CORS
  res.setHeader('Access-Control-Allow-Origin', 'http://127.0.0.1:5173')
  res.setHeader('Access-Control-Allow-Credentials', 'true')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')

  if (req.method === 'OPTIONS') {
    res.writeHead(204)
    res.end()
    return
  }

  const url = new URL(req.url, `http://${req.headers.host}`)
  const pathname = url.pathname
  const query = parseQuery(req.url)

  console.log(`[dev-api] ${req.method} ${pathname}`)

  // === Auth API（邮箱注册 / 登录，仅本地 mock） ===
  if (pathname === '/api/auth/me' && req.method === 'GET') {
    const user = currentMockUser(req)
    if (!user) {
      sendJson(res, 401, { success: false, data: null, error: { code: 'UNAUTHORIZED', message: '请先登录' } })
      return
    }
    sendJson(res, 200, { success: true, data: { user: publicUser(user) }, error: null })
    return
  }

  if (pathname === '/api/auth/register' && req.method === 'POST') {
    const body = JSON.parse(await readBody(req))
    const email = String(body.email ?? '').trim().toLowerCase()
    const password = String(body.password ?? '')
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || password.length < 8) {
      sendJson(res, 400, { success: false, data: null, error: { code: 'INVALID_PARAM', message: '邮箱或密码格式不正确' } })
      return
    }
    if (authState.users.has(email)) {
      sendJson(res, 409, { success: false, data: null, error: { code: 'EMAIL_TAKEN', message: '该邮箱已注册，请直接登录' } })
      return
    }
    const nickname = String(body.nickname || email.split('@')[0]).slice(0, 12)
    const record = {
      id: `dev-${crypto.randomUUID()}`,
      nickname,
      email,
      password,
    }
    authState.users.set(email, record)
    startMockSession(res, email)
    sendJson(res, 201, { success: true, data: { user: publicUser(record) }, error: null })
    return
  }

  if (pathname === '/api/auth/login' && req.method === 'POST') {
    const body = JSON.parse(await readBody(req))
    const email = String(body.email ?? '').trim().toLowerCase()
    const password = String(body.password ?? '')
    const record = authState.users.get(email)
    if (!record || record.password !== password) {
      sendJson(res, 401, { success: false, data: null, error: { code: 'INVALID_CREDENTIALS', message: '邮箱或密码不正确' } })
      return
    }
    startMockSession(res, email)
    sendJson(res, 200, { success: true, data: { user: publicUser(record) }, error: null })
    return
  }

  if (pathname === '/api/auth/logout' && req.method === 'POST') {
    const token = cookieValue(req, SESSION_COOKIE)
    if (token) authState.sessions.delete(token)
    res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`)
    sendJson(res, 200, { success: true, data: { loggedOut: true }, error: null })
    return
  }

  if (pathname === '/api/auth/password/forgot' && req.method === 'POST') {
    const body = JSON.parse(await readBody(req))
    const email = String(body.email ?? '').trim().toLowerCase()
    const record = authState.users.get(email)
    let devResetUrl
    if (record) {
      const token = crypto.randomBytes(32).toString('base64url')
      authState.passwordResets.set(token, {
        email,
        expiresAt: Date.now() + 30 * 60_000,
      })
      devResetUrl = `http://localhost:5173/#/reset?token=${encodeURIComponent(token)}`
      console.log(`[dev-api] 重置密码链接（${email}）：${devResetUrl}`)
    }
    sendJson(res, 200, {
      success: true,
      data: { sent: true, ...(devResetUrl ? { devResetUrl } : {}) },
      error: null,
    })
    return
  }

  if (pathname === '/api/auth/password/reset' && req.method === 'POST') {
    const body = JSON.parse(await readBody(req))
    const token = String(body.token ?? '')
    const password = String(body.password ?? '')
    const reset = authState.passwordResets.get(token)
    if (!reset || reset.expiresAt < Date.now()) {
      sendJson(res, 400, {
        success: false,
        data: null,
        error: { code: 'INVALID_RESET_TOKEN', message: '重置链接已失效，请重新申请' },
      })
      return
    }
    if (password.length < 8) {
      sendJson(res, 400, {
        success: false,
        data: null,
        error: { code: 'INVALID_PARAM', message: '密码至少 8 位' },
      })
      return
    }
    const record = authState.users.get(reset.email)
    if (!record) {
      sendJson(res, 400, {
        success: false,
        data: null,
        error: { code: 'INVALID_RESET_TOKEN', message: '重置链接已失效，请重新申请' },
      })
      return
    }
    record.password = password
    authState.passwordResets.delete(token)
    for (const [sessionToken, email] of authState.sessions) {
      if (email === record.email) authState.sessions.delete(sessionToken)
    }
    startMockSession(res, record.email)
    sendJson(res, 200, {
      success: true,
      data: { user: publicUser(record) },
      error: null,
    })
    return
  }

  // === Knowledge API ===
  // GET /api/knowledge?limit=100&q=xxx
  if (pathname === '/api/knowledge' && req.method === 'GET') {
    const entries = loadEntries()
    let items = entries

    // 搜索过滤
    const q = (query.q || '').trim().toLowerCase()
    if (q) {
      items = items.filter(e =>
        (e.title || '').toLowerCase().includes(q) ||
        (e.category || '').toLowerCase().includes(q) ||
        (e.summary || '').toLowerCase().includes(q) ||
        (e.markdown || '').toLowerCase().includes(q)
      )
    }

    // 本地开发模式返回全部条目，不受前端 limit=100 限制
    const sliced = items.map(toListItem)

    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ success: true, data: { items: sliced }, error: null }))
    return
  }

  // GET /api/knowledge/:id
  const detailMatch = pathname.match(/^\/api\/knowledge\/(.+)$/)
  if (detailMatch && req.method === 'GET') {
    const id = detailMatch[1]
    const entries = loadEntries()
    const entry = entries.find(e => e.id === id)

    if (entry) {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({
        success: true,
        // 与 functions/api/[[path]].ts 的 /knowledge/:id 同形：title 必须给，
        // 详情页用它渲染自己的标题（正文开头的 h1 已在构建时剥掉），少给就会没标题
        data: {
          id: entry.id,
          module: entry.module,
          category: entry.category,
          title: entry.title,
          html: entry.html,
          sections: splitSections(entry.markdown || ''),
          example: entry.module === 'quantitative'
            ? {
                stem: takeSection(entry.markdown || '', '例题'),
                answer: takeSection(entry.markdown || '', '答案'),
                explanation: takeSection(entry.markdown || '', '讲解'),
              }
            : null,
        },
        error: null,
      }))
    } else {
      res.writeHead(404, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ success: false, data: null, error: { message: '知识条目不存在' } }))
    }
    return
  }

  // === 公文格式与内容 · 多选专项（申论写作部分；与 functions/api/essay-document.ts 同形）===
  if (pathname === '/api/essay/document/round' && req.method === 'GET') {
    const exclude = essayDocumentState.recentScenarios.slice(0, 16)
    const drafts = buildDocumentQuestions({ seed: crypto.randomUUID(), excludeScenarioIds: exclude })
    const roundId = `docr_${crypto.randomUUID()}`
    const createdAt = new Date().toISOString()
    const questions = drafts.map((draft, index) => ({ id: `${roundId}-q${index + 1}`, ...draft }))
    essayDocumentState.rounds.set(roundId, {
      id: roundId,
      total: questions.length,
      correct: null,
      submittedAt: null,
      elapsedMs: 0,
      createdAt,
      questionIds: questions.map((question) => question.id),
    })
    for (const question of questions) essayDocumentState.questions.set(question.id, question)
    essayDocumentState.recentScenarios = [
      ...drafts.map((draft) => draft.scenarioId),
      ...essayDocumentState.recentScenarios,
    ].slice(0, 40)
    sendJson(res, 200, { success: true, data: { roundId, questions }, error: null })
    return
  }

  if (pathname.startsWith('/api/essay/document/rounds/') && pathname.endsWith('/submit') && req.method === 'POST') {
    const roundId = decodeURIComponent(pathname.slice('/api/essay/document/rounds/'.length, -'/submit'.length))
    const round = essayDocumentState.rounds.get(roundId)
    if (!round) {
      sendJson(res, 404, { success: false, data: null, error: { code: 'NOT_FOUND', message: '这一局不存在或已过期' } })
      return
    }
    const body = JSON.parse(await readBody(req))
    const questions = round.questionIds.map((id) => essayDocumentState.questions.get(id))
    if (round.submittedAt) {
      const marks = questions.map((question) => {
        const attempt = essayDocumentState.attempts.get(question.id)
        return {
          questionId: question.id,
          correct: Boolean(attempt?.correct),
          answerKeys: question.answerKeys,
          selectedKeys: attempt?.selectedKeys ?? [],
          explanation: question.explanation,
        }
      })
      sendJson(res, 200, { success: true, data: { roundId, correct: round.correct, total: round.total, marks }, error: null })
      return
    }
    const issue = documentAnswerIssue(questions, body.answers)
    if (issue) {
      sendJson(res, 400, { success: false, data: null, error: { code: 'ANSWER_INCOMPLETE', message: issue } })
      return
    }
    const result = gradeDocumentQuestions(questions, body.answers)
    round.correct = result.correct
    round.submittedAt = new Date().toISOString()
    round.elapsedMs = body.elapsedMs ?? 0
    for (const mark of result.marks) {
      essayDocumentState.attempts.set(mark.questionId, {
        selectedKeys: mark.selectedKeys,
        correct: mark.correct,
        mastered: false,
        reviewStage: 0,
        wrongCount: mark.correct ? 0 : 1,
        nextReviewAt: mark.correct ? null : new Date(Date.now() + 600000).toISOString(),
        lastReviewedAt: null,
        createdAt: round.submittedAt,
      })
    }
    sendJson(res, 200, { success: true, data: { roundId, ...result }, error: null })
    return
  }

  if (pathname === '/api/essay/document/summary' && req.method === 'GET') {
    const submitted = [...essayDocumentState.rounds.values()].filter((round) => round.submittedAt)
    const answered = submitted.reduce((sum, round) => sum + round.total, 0)
    const correct = submitted.reduce((sum, round) => sum + round.correct, 0)
    const openMistakes = [...essayDocumentState.attempts.values()].filter(
      (attempt) => !attempt.correct && !attempt.mastered,
    ).length
    sendJson(res, 200, {
      success: true,
      data: {
        rounds: submitted.length,
        correct,
        answered,
        accuracy: answered > 0 ? Math.round((correct / answered) * 100) : null,
        openMistakes,
        lastAt: submitted.map((round) => round.submittedAt).sort().pop() ?? null,
      },
      error: null,
    })
    return
  }

  if (pathname === '/api/essay/document/mistakes' && req.method === 'GET') {
    const now = Date.now()
    const dueOnly = (url.searchParams.get('due') ?? '') === '1'
    const items = [...essayDocumentState.attempts.entries()]
      .filter(([, attempt]) => !attempt.correct && !attempt.mastered)
      .filter(([, attempt]) => !dueOnly || !attempt.nextReviewAt || Date.parse(attempt.nextReviewAt) <= now)
      .map(([questionId, attempt]) => {
        const question = essayDocumentState.questions.get(questionId)
        return {
          id: questionId,
          docName: question.docName,
          kind: question.kind,
          stem: question.stem,
          options: question.options,
          answerKeys: question.answerKeys,
          explanation: question.explanation,
          selectedKeys: attempt.selectedKeys,
          reviewStage: attempt.reviewStage,
          wrongCount: attempt.wrongCount,
          nextReviewAt: attempt.nextReviewAt,
          lastReviewedAt: attempt.lastReviewedAt,
        }
      })
    const open = [...essayDocumentState.attempts.values()].filter((attempt) => !attempt.correct && !attempt.mastered)
    sendJson(res, 200, {
      success: true,
      data: {
        items,
        counts: {
          open: open.length,
          due: open.filter((attempt) => !attempt.nextReviewAt || Date.parse(attempt.nextReviewAt) <= now).length,
        },
      },
      error: null,
    })
    return
  }

  if (pathname.startsWith('/api/essay/document/mistakes/') && pathname.endsWith('/retry') && req.method === 'POST') {
    const questionId = decodeURIComponent(pathname.slice('/api/essay/document/mistakes/'.length, -'/retry'.length))
    const body = JSON.parse(await readBody(req))
    const previous = essayDocumentState.retries.get(body.idempotencyKey)
    if (previous) {
      sendJson(res, 200, { success: true, data: previous, error: null })
      return
    }
    const attempt = essayDocumentState.attempts.get(questionId)
    const question = essayDocumentState.questions.get(questionId)
    if (!attempt || !question || attempt.correct) {
      sendJson(res, 404, { success: false, data: null, error: { code: 'NOT_FOUND', message: '错题不存在' } })
      return
    }
    const correct = isDocumentChoiceCorrect(question.answerKeys, body.keys ?? [])
    const reviewStage = correct ? attempt.reviewStage + 1 : 0
    const mastered = reviewStage >= DOCUMENT_MASTERY_STAGE
    const savedAt = new Date().toISOString()
    const nextReviewAt = mastered ? null : new Date(Date.now() + (correct ? 86400000 : 600000)).toISOString()
    attempt.selectedKeys = body.keys ?? []
    attempt.correct = correct ? attempt.correct : false
    attempt.mastered = mastered
    attempt.reviewStage = reviewStage
    attempt.wrongCount += correct ? 0 : 1
    attempt.nextReviewAt = nextReviewAt
    attempt.lastReviewedAt = savedAt
    const payload = {
      correct,
      answerKeys: question.answerKeys,
      explanation: question.explanation,
      mastered,
      reviewStage,
      nextReviewAt,
      savedAt,
    }
    essayDocumentState.retries.set(body.idempotencyKey, payload)
    sendJson(res, 200, { success: true, data: payload, error: null })
    return
  }

  // === 申论 21 天闯关（与线上 functions/api 同形：定义来自 src/essay/training.ts）===
  if (pathname === '/api/essay/training' && req.method === 'GET') {
    const starsOf = (id) => essayTrainingState.get(id)?.stars ?? 0
    const levels = ESSAY_LEVELS.map((level) => {
      const record = essayTrainingState.get(level.id)
      const checked = (record?.checked ?? []).filter((index) => index >= 0 && index < level.checklist.length)
      return {
        id: level.id,
        day: level.day,
        stage: level.stage,
        title: level.title,
        goal: level.goal,
        rating: level.rating,
        minutes: essayMinutes(level),
        points: level.points,
        tasks: level.tasks,
        checklist: level.checklist,
        docId: level.docId,
        previousTitle: essayPreviousLevel(level)?.title ?? null,
        unlocked: essayUnlocked(level.id, starsOf),
        stars: record?.stars ?? 0,
        checked,
        notes: record?.notes ?? '',
        updatedAt: record?.updatedAt ?? null,
        quiz: essayQuizOf(level.id),
        quizResult: record?.quiz ? gradeEssayQuiz(level.id, record.quiz) : null,
      }
    })
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({
      success: true,
      data: {
        stages: ESSAY_STAGES,
        levels,
        summary: {
          total: levels.length,
          cleared: levels.filter((level) => level.stars >= 1).length,
          stars: levels.reduce((sum, level) => sum + level.stars, 0),
          quizAnswered: levels.reduce((sum, level) => sum + (level.quizResult?.total ?? 0), 0),
          quizCorrect: levels.reduce((sum, level) => sum + (level.quizResult?.correct ?? 0), 0),
        },
      },
      error: null,
    }))
    return
  }

  if (pathname.startsWith('/api/essay/training/') && req.method === 'POST') {
    const levelId = decodeURIComponent(pathname.slice('/api/essay/training/'.length))
    const level = ESSAY_LEVELS.find((item) => item.id === levelId)
    if (!level) {
      res.writeHead(404, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ success: false, data: null, error: { code: 'NOT_FOUND', message: '关卡不存在' } }))
      return
    }
    try {
      const body = JSON.parse(await readBody(req))
      const starsByLevel = new Map([...essayTrainingState].map(([id, record]) => [id, record.stars ?? 0]))
      if (!essayUnlocked(levelId, (id) => starsByLevel.get(id) ?? 0)) {
        res.writeHead(409, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({
          success: false,
          data: null,
          error: { code: 'LEVEL_LOCKED', message: `需先通关：${essayPreviousLevel(level)?.title ?? '上一关'}` },
        }))
        return
      }
      const quiz = Array.isArray(body.quiz) ? body.quiz : []
      const quizIssue = essayQuizIssue(levelId, quiz)
      if (quizIssue) {
        res.writeHead(400, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({
          success: false,
          data: null,
          error: { code: 'QUIZ_INCOMPLETE', message: quizIssue },
        }))
        return
      }
      const marked = gradeEssayQuiz(levelId, quiz)
      const existing = essayTrainingState.get(levelId)
      const checked = [...new Set((body.checked ?? []).filter((index) => Number.isInteger(index) && index >= 0 && index < level.checklist.length))].sort((a, b) => a - b)
      const stars = Math.max(existing?.stars ?? 0, essayStars({
        correct: marked.correct,
        quizTotal: marked.total,
        checked: checked.length,
        checklistTotal: level.checklist.length,
      }))
      const notes = body.notes ?? existing?.notes ?? ''
      essayTrainingState.set(levelId, { checked, quiz, notes, stars, updatedAt: new Date().toISOString() })
      const all = [...essayTrainingState.values()]
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({
        success: true,
        data: {
          levelId,
          checked,
          notes,
          stars,
          cleared: stars >= 1,
          correct: marked.correct,
          quizTotal: marked.total,
          marks: marked.marks,
          summary: {
            cleared: all.filter((record) => record.stars >= 1).length,
            stars: all.reduce((sum, record) => sum + record.stars, 0),
          },
        },
        error: null,
      }))
    } catch (e) {
      res.writeHead(400, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ success: false, data: null, error: { message: e.message } }))
    }
    return
  }

  // === Essay API（返回空数据，避免卡死）===
  if (pathname === '/api/essay/cards' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({
      success: true,
      data: { cards: [], summary: { total: 0, new: 0, due: 0, learning: 0, mastered: 0, accuracy: 0 }, categories: [] },
      error: null,
    }))
    return
  }

  if (pathname.startsWith('/api/essay/') && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({
      success: true,
      data: { items: [], todayCount: 0 },
      error: null,
    }))
    return
  }

  if (pathname.startsWith('/api/essay/') && req.method === 'POST') {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ success: true, data: null, error: null }))
    return
  }

  // GET /api/quiz/catalog（字段与 functions/api/[[path]].ts 的 /quiz/catalog 完全对齐）
  if (pathname === '/api/quiz/catalog' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({
      success: true,
      data: {
        runLength: RUN_LENGTH,
        passAccuracy: 0.8,
        generatorVersion: 3,
        difficultyRuns: RUN_META,
        tracks: TRACKS.map((track) => ({
          ...track,
          topics: CATALOG.filter((t) => t.track === track.id).map((t) => ({
            ...t,
            budgetMs: topicBudget(t),
            budgetsMs: {
              easy: difficultyBudgetMs(t, 'easy'),
              medium: difficultyBudgetMs(t, 'medium'),
              hard: difficultyBudgetMs(t, 'hard'),
            },
            unlockTitles: t.unlock.map(titleOf),
            docId: t.docId ?? null,
          })),
        })),
      },
      error: null,
    }))
    return
  }
  
  // GET /api/quiz/progress：按（模块 × 难度局）返回；解锁看前置模块高难度局
  if (pathname === '/api/quiz/progress' && req.method === 'GET') {
    const starsByKey = passedRuns()
    const stats = statsOf()
    const data = CATALOG.flatMap((topic) => {
      const unlocked = topicUnlocked(starsByKey, topic.id)
      return DIFFS.map((difficulty) => {
        const stat = stats.get(`${topic.id}|${difficulty}`)
        return {
          topicId: topic.id,
          difficulty,
          unlocked,
          stars: starsByKey.get(`${topic.id}|${difficulty}`) ?? 0,
          // 「N 题 · X%」是累计口径（与线上 loadQuizStatus 一致）
          total: stat?.total ?? 0,
          accuracy: stat && stat.total ? stat.correct / stat.total : 0,
          averageMs: 0,
          lastRunAt: null,
        }
      })
    })
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ success: true, data, error: null }))
    return
  }
  
  const quizQuestionsMatch = pathname === '/api/quiz/questions' && req.method === 'POST'
  if (quizQuestionsMatch) {
    if (delay) await delay()
    const body = await readBody(req)
    try {
      const { topicId, runId, index = 0, difficulty = 'medium', count = 1 } = JSON.parse(body)
      // 未知/已拆分的模块：与线上一致地拒绝（线上还会提示「已拆分为独立关卡」，
      // 本地没有 legacyTopics 文案，这里只保证不会给已下线的 id 出题）
      if (!topicOfId(topicId)) {
        res.writeHead(400, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ success: false, data: null, error: { code: 'TOPIC_RETIRED', message: `${topicId} 不是有效模块，请从「专项训练」关卡地图进入` } }))
        return
      }
      /**
       * 一局一次取全（与线上 /quiz/questions 的 count 分支同形）：
       * 客户端开局只发一次请求，题目里带回答案与解析供本地判分。
       * mock 必须支持，否则本地开发时页面会拿不到 questions 而报「题目加载失败」。
       */
      const buildMock = (at) => {
        const questionId = `q_${crypto.randomUUID()}`
        const stem = topicId.startsWith('seq-')
          ? `模拟数推题（${topicOfId(topicId)?.title ?? topicId}）：3、7、11、15、（ ），求括号中的数。`
          : `模拟${topicOfId(topicId)?.title ?? topicId}题（${difficulty}局）：请选出正确选项。`
        const options = topicId.startsWith('seq-') ? ['19', '21', '17', '18'] : ['选项 A', '选项 B', '选项 C', '选项 D']
        const answerIndex = topicId.startsWith('seq-') ? 0 : at % 4
        const generatedAt = new Date().toISOString()
        const expiresAt = new Date(Date.now() + 7 * 86400000).toISOString()
        quizState.questions.set(questionId, {
          topicId, difficulty, runId: runId ?? null, answerIndex,
          explanation: '这是本地开发环境生成的模拟题目与解析。',
          options, stem, generatedAt, expiresAt,
        })
        return {
          questionId, topicId, difficulty, runId: runId ?? null, index: at,
          runLength: RUN_LENGTH, stem, options, material: null,
          answerIndex, explanation: '这是本地开发环境生成的模拟题目与解析。',
          generatedAt, expiresAt,
        }
      }
      if (runId && count > 1) {
        if (!quizState.runs.has(runId)) quizState.runs.set(runId, { topicId, difficulty, answered: [], questions: [] })
        const run = quizState.runs.get(runId)
        run.questions ??= []
        if (run.questions.length === 0) {
          const starsByKey = passedRuns()
          const topic = topicOfId(topicId)
          const locked = topic && (topic.unlock || []).filter((u) => (starsByKey.get(`${u}|hard`) ?? 0) < 1)
          if (locked && locked.length) {
            res.writeHead(409, { 'Content-Type': 'application/json' })
            res.end(JSON.stringify({ success: false, data: null, error: { code: 'TOPIC_LOCKED', message: `请先通过前置关卡的高难度局（实战）：${locked.map(titleOf).join('、')}` } }))
            return
          }
        } else {
          const firstQ = quizState.questions.get(run.questions[0])
          if (firstQ && (firstQ.topicId !== topicId || firstQ.difficulty !== difficulty)) {
            res.writeHead(409, { 'Content-Type': 'application/json' })
            res.end(JSON.stringify({ success: false, data: null, error: { code: 'RUN_STATE', message: '本局已切换到其它模块，请重新开始本局' } }))
            return
          }
        }
        const questions = []
        for (let at = 0; at < Math.min(count, RUN_LENGTH); at += 1) {
          const existingId = run.questions[at]
          const existing = existingId ? quizState.questions.get(existingId) : null
          if (existing) {
            questions.push({
              questionId: existingId, topicId: existing.topicId, difficulty: existing.difficulty,
              runId, index: at, runLength: RUN_LENGTH, stem: existing.stem, options: existing.options,
              material: null, answerIndex: existing.answerIndex, explanation: existing.explanation,
              generatedAt: existing.generatedAt, expiresAt: existing.expiresAt, reused: true,
            })
            continue
          }
          const built = buildMock(at)
          run.questions[at] = built.questionId
          questions.push(built)
        }
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ success: true, data: { runId, runLength: RUN_LENGTH, questions }, error: null }))
        return
      }
      if (runId) {
        if (!quizState.runs.has(runId)) quizState.runs.set(runId, { topicId, difficulty, answered: [], questions: [] })
        const run = quizState.runs.get(runId)
        run.questions ??= []
        if (run.questions.length === 0) {
          // 开新局才判解锁（与线上一致：局内不再重复做用户级校验）
          const starsByKey = passedRuns()
          const topic = topicOfId(topicId)
          const locked = topic && (topic.unlock || []).filter((u) => (starsByKey.get(`${u}|hard`) ?? 0) < 1)
          if (locked && locked.length) {
            res.writeHead(409, { 'Content-Type': 'application/json' })
            res.end(JSON.stringify({ success: false, data: null, error: { code: 'TOPIC_LOCKED', message: `请先通过前置关卡的高难度局（实战）：${locked.map(titleOf).join('、')}` } }))
            return
          }
        } else {
          const firstQ = quizState.questions.get(run.questions[0])
          if (firstQ && (firstQ.topicId !== topicId || firstQ.difficulty !== difficulty)) {
            res.writeHead(409, { 'Content-Type': 'application/json' })
            res.end(JSON.stringify({ success: false, data: null, error: { code: 'RUN_STATE', message: '本局已切换到其它模块，请重新开始本局' } }))
            return
          }
        }
        // 与 functions/api/[[path]].ts 一致：本局已生成的题按顺序记在 run.questions，
        // 第 index 题已存在就**原样返回**（预取与「下一题」撞车、客户端重试都不该报错），
        // 只有真的越界时才回 RUN_COMPLETE / RUN_STATE。
        const existingId = run.questions[index]
        if (existingId && quizState.questions.has(existingId)) {
          const q = quizState.questions.get(existingId)
          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({
            success: true,
            data: {
              questionId: existingId, topicId: q.topicId, difficulty: q.difficulty, runId,
              index, runLength: RUN_LENGTH, stem: q.stem, options: q.options, material: null,
              generatedAt: q.generatedAt, expiresAt: q.expiresAt, reused: true,
            },
            error: null,
          }))
          return
        }
        if (run.questions.length >= RUN_LENGTH) {
          res.writeHead(409, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ success: false, data: null, error: { code: 'RUN_COMPLETE', message: '本局已完成，请重新开始' } }))
          return
        }
        if (run.questions.length !== index) {
          res.writeHead(409, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ success: false, data: null, error: { code: 'RUN_STATE', message: '题目序号不连续，请重新开始本局' } }))
          return
        }
      }
      const questionId = `q_${crypto.randomUUID()}`
      const stem = topicId.startsWith('seq-')
        ? `模拟数推题（${topicOfId(topicId)?.title ?? topicId}）：3、7、11、15、（ ），求括号中的数。`
        : `模拟${topicOfId(topicId)?.title ?? topicId}题（${difficulty}局）：请选出正确选项。`
      const options = topicId.startsWith('seq-') ? ['19', '21', '17', '18'] : ['选项 A', '选项 B', '选项 C', '选项 D']
      const answerIndex = topicId.startsWith('seq-') ? 0 : index % 4
      const generatedAt = new Date().toISOString()
      const expiresAt = new Date(Date.now() + 7 * 86400000).toISOString()
      quizState.questions.set(questionId, { topicId, difficulty, runId: runId ?? null, answerIndex, explanation: '这是本地开发环境生成的模拟题目与解析。', options, stem, generatedAt, expiresAt })
      if (runId) quizState.runs.get(runId).questions[index] = questionId
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({
        success: true,
        data: {
          questionId, topicId, difficulty, runId: runId ?? null, index: runId ? index : null,
          runLength: RUN_LENGTH, stem, options, material: null,
          generatedAt,
          expiresAt,
        },
        error: null,
      }))
    } catch (e) {
      res.writeHead(503, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ success: false, data: null, error: { message: e.message } }))
    }
    return
  }
  
  const quizAnswerMatch = pathname === '/api/quiz/answers' && req.method === 'POST'
  if (quizAnswerMatch) {
    if (delay) await delay()
    const body = await readBody(req)
    try {
      /**
       * 单条作答落库（与线上 saveAnswer 同形）：写错题本 + 推进局次进度。
       * 线上支持「整局一次提交」（{answers:[...]}）——mock 必须同形，
       * 否则本地页面的结算会拿到 400，成绩永远回显不了。
       */
      const record = ({ questionId, selectedIndex, elapsedMs }) => {
        const question = quizState.questions.get(questionId)
        if (!question) return { status: 'missing' }
        const correct = selectedIndex === question.answerIndex
        if (!correct) {
          const existing = mistakeState.items.get(questionId)
          if (existing) {
            existing.wrongCount += 1
            existing.mastered = false
            existing.reviewStage = 0
            existing.nextReviewAt = new Date().toISOString()
          } else {
            mistakeState.items.set(questionId, {
              questionId,
              topicId: question.topicId,
              difficulty: question.difficulty,
              stem: question.stem,
              options: question.options,
              material: question.material ?? null,
              answerIndex: question.answerIndex,
              explanation: question.explanation,
              mastered: false,
              wrongCount: 1,
              causeTag: null,
              reviewStage: 0,
              nextReviewAt: new Date().toISOString(),
              lastReviewedAt: null,
            })
          }
        }
        let run = null
        if (question.runId && quizState.runs.has(question.runId)) {
          const runData = quizState.runs.get(question.runId)
          // 重放不计：同一条作答重复上报只推进一次局次进度
          if (!runData.answered.some((item) => item.questionId === questionId)) {
            runData.answered.push({ questionId, correct, durationMs: elapsedMs })
          }
          if (runData.answered.length >= RUN_LENGTH) {
            const ok = runData.answered.filter((a) => a.correct).length
            const durationMs = runData.answered.reduce((s, a) => s + a.durationMs, 0)
            const accuracy = ok / runData.answered.length
            const passed = accuracy >= 0.8 && durationMs <= 600000
            run = { finished: true, total: runData.answered.length, correct: ok, accuracy, durationMs, passed, stars: passed ? (accuracy >= 1 ? 3 : accuracy >= 0.9 ? 2 : 1) : 0 }
          }
        }
        return {
          status: 'saved',
          correct,
          answerIndex: question.answerIndex,
          explanation: question.explanation,
          savedAt: new Date().toISOString(),
          run,
        }
      }

      const parsed = JSON.parse(body)
      if (Array.isArray(parsed.answers)) {
        const outcomes = []
        let saved = 0
        let run = null
        for (const input of parsed.answers) {
          const result = record(input)
          outcomes.push({ questionId: input.questionId, status: result.status })
          if (result.status === 'saved') saved += 1
          if (result.run) run = result.run
        }
        sendJson(res, 200, { success: true, data: { saved, total: parsed.answers.length, outcomes, run }, error: null })
        return
      }

      const result = record(parsed)
      if (result.status === 'missing') {
        res.writeHead(404, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ success: false, data: null, error: { code: 'NOT_FOUND', message: '题目不存在' } }))
        return
      }
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({
        success: true,
        data: { correct: result.correct, answerIndex: result.answerIndex, explanation: result.explanation, savedAt: result.savedAt, run: result.run },
        error: null,
      }))
    } catch (e) {
      res.writeHead(400, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ success: false, data: null, error: { message: e.message } }))
    }
    return
  }
  
  // === 错题本：列表 / 重做（连续答对 2 次出清）/ 错因标签 / 手动掌握 ===
  if (pathname === '/api/quiz/mistakes' && req.method === 'GET') {
    const dueOnly = query.due === '1'
    const now = Date.now()
    const open = [...mistakeState.items.values()].filter((item) => !item.mastered)
    const due = open.filter((item) => !item.nextReviewAt || new Date(item.nextReviewAt).getTime() <= now)
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20))
    const list = (dueOnly ? due : open)
      .slice()
      .sort((a, b) =>
        dueOnly
          ? new Date(a.nextReviewAt ?? 0).getTime() - new Date(b.nextReviewAt ?? 0).getTime()
          : new Date(b.lastReviewedAt ?? 0).getTime() - new Date(a.lastReviewedAt ?? 0).getTime(),
      )
      .slice(0, limit)
    sendJson(res, 200, {
      success: true,
      data: { items: list, counts: { open: open.length, due: due.length }, nextCursor: null },
      error: null,
    })
    return
  }

  const mistakeRetryMatch = pathname.match(/^\/api\/quiz\/mistakes\/([^/]+)\/retry$/)
  if (mistakeRetryMatch && req.method === 'POST') {
    const questionId = decodeURIComponent(mistakeRetryMatch[1])
    const item = mistakeState.items.get(questionId)
    if (!item) {
      sendJson(res, 404, { success: false, data: null, error: { code: 'NOT_FOUND', message: '错题不存在' } })
      return
    }
    const body = JSON.parse(await readBody(req))
    const correct = Number(body.selectedIndex) === item.answerIndex
    item.reviewStage = correct ? item.reviewStage + 1 : 0
    item.mastered = item.reviewStage >= 2
    item.lastReviewedAt = new Date().toISOString()
    item.nextReviewAt = item.mastered
      ? null
      : new Date(Date.now() + (correct ? 86400_000 : 600_000)).toISOString()
    sendJson(res, 200, {
      success: true,
      data: {
        retryId: `retry_${crypto.randomUUID()}`,
        correct,
        answerIndex: item.answerIndex,
        explanation: item.explanation,
        mastered: item.mastered,
        reviewStage: item.reviewStage,
        nextReviewAt: item.nextReviewAt,
        savedAt: new Date().toISOString(),
      },
      error: null,
    })
    return
  }

  const mistakeCauseMatch = pathname.match(/^\/api\/quiz\/mistakes\/([^/]+)\/cause$/)
  if (mistakeCauseMatch && req.method === 'PATCH') {
    const item = mistakeState.items.get(decodeURIComponent(mistakeCauseMatch[1]))
    const body = JSON.parse(await readBody(req))
    if (!item) {
      sendJson(res, 404, { success: false, data: null, error: { code: 'NOT_FOUND', message: '错题不存在' } })
      return
    }
    if (body.cause !== null && !MISTAKE_CAUSE_IDS.includes(body.cause)) {
      sendJson(res, 400, { success: false, data: null, error: { code: 'INVALID_PARAM', message: '错因标签不合法' } })
      return
    }
    item.causeTag = body.cause
    sendJson(res, 200, { success: true, data: { questionId: item.questionId, cause: item.causeTag }, error: null })
    return
  }

  const mistakeMasteryMatch = pathname.match(/^\/api\/quiz\/mistakes\/([^/]+)\/mastery$/)
  if (mistakeMasteryMatch && req.method === 'PATCH') {
    const item = mistakeState.items.get(decodeURIComponent(mistakeMasteryMatch[1]))
    const body = JSON.parse(await readBody(req))
    if (!item) {
      sendJson(res, 404, { success: false, data: null, error: { code: 'NOT_FOUND', message: '错题不存在' } })
      return
    }
    item.mastered = Boolean(body.mastered)
    item.reviewStage = item.mastered ? 2 : 0
    item.nextReviewAt = item.mastered ? null : new Date().toISOString()
    sendJson(res, 200, {
      success: true,
      data: {
        questionId: item.questionId,
        mastered: item.mastered,
        reviewStage: item.reviewStage,
        nextReviewAt: item.nextReviewAt,
      },
      error: null,
    })
    return
  }

  const quizStatsMatch = pathname === '/api/quiz/stats' && req.method === 'GET'
  if (quizStatsMatch) {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({
      success: true,
      data: { groups: [], overall: { total: 0, correct: 0, accuracy: 0, averageMs: 0 } },
      error: null,
    }))
    return
  }
  
  const profileSummaryMatch = pathname === '/api/profile/summary' && req.method === 'GET'
  if (profileSummaryMatch) {
    const starsByKey = passedRuns()
    const answeredRuns = [...quizState.runs.values()].filter((run) => run.answered.length > 0)
    const days = Math.min(90, Math.max(7, Number(query.days) || 30))
    const dayKey = (time) => new Date(time + 8 * 3600_000).toISOString().slice(0, 10)
    const today = dayKey(Date.now())
    const dayMap = new Map()
    const bumpDay = (date, patch) => {
      const entry = dayMap.get(date) ?? {
        quizCount: 0,
        correct: 0,
        durationMs: 0,
        cardReviews: 0,
        schulteRuns: 0,
        retries: 0,
      }
      entry.quizCount += patch.quizCount ?? 0
      entry.correct += patch.correct ?? 0
      entry.durationMs += patch.durationMs ?? 0
      dayMap.set(date, entry)
    }
    const itemsMap = new Map()
    const diffMap = new Map(DIFFS.map((difficulty) => [difficulty, { difficulty, total: 0, correct: 0, msSum: 0 }]))
    let total = 0
    let correctTotal = 0
    let msSum = 0
    let openMistakes = 0

    answeredRuns.forEach((run, index) => {
      const date = new Date(Date.now() + 8 * 3600_000 - (index % 90) * 86400_000)
        .toISOString()
        .slice(0, 10)
      const runTotal = run.answered.length
      const runCorrect = run.answered.filter((answer) => answer.correct).length
      const runMs = run.answered.reduce((sum, answer) => sum + (answer.durationMs ?? 0), 0)
      bumpDay(date, { quizCount: runTotal, correct: runCorrect, durationMs: runMs })
      const item = itemsMap.get(run.topicId) ?? { topicId: run.topicId, total: 0, correct: 0, msSum: 0 }
      item.total += runTotal
      item.correct += runCorrect
      item.msSum += runMs
      itemsMap.set(run.topicId, item)
      const diff = diffMap.get(run.difficulty)
      if (diff) {
        diff.total += runTotal
        diff.correct += runCorrect
        diff.msSum += runMs
      }
      total += runTotal
      correctTotal += runCorrect
      msSum += runMs
      openMistakes += runTotal - runCorrect
    })

    const trend = Array.from({ length: days }, (_, index) => {
      const date = new Date(Date.now() + 8 * 3600_000 - (days - 1 - index) * 86400_000)
        .toISOString()
        .slice(0, 10)
      const entry = dayMap.get(date)
      return {
        date,
        quizCount: entry?.quizCount ?? 0,
        correct: entry?.correct ?? 0,
        accuracy: entry?.quizCount ? entry.correct / entry.quizCount : 0,
        durationMs: entry?.durationMs ?? 0,
        cardReviews: 0,
        schulteRuns: 0,
        retries: 0,
      }
    })
    const rangeDates = new Set(trend.map((day) => day.date))
    const weekday = Array.from({ length: 7 }, (_, index) => ({ weekday: index, quizCount: 0, correct: 0 }))
    answeredRuns.forEach((run, index) => {
      const date = new Date(Date.now() + 8 * 3600_000 - (index % 90) * 86400_000)
        .toISOString()
        .slice(0, 10)
      if (!rangeDates.has(date)) return
      const weekdayIndex = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7
      weekday[weekdayIndex].quizCount += run.answered.length
      weekday[weekdayIndex].correct += run.answered.filter((answer) => answer.correct).length
    })
    let streak = 0
    const cursor = new Date(`${today}T00:00:00Z`)
    while (dayMap.has(cursor.toISOString().slice(0, 10))) {
      streak += 1
      cursor.setUTCDate(cursor.getUTCDate() - 1)
    }
    const todayEntry = dayMap.get(today)
    const quizItems = [...itemsMap.values()].map((item) => {
      const topic = topicOfId(item.topicId)
      return {
        topicId: item.topicId,
        track: topic?.track ?? 'speed',
        total: item.total,
        correct: item.correct,
        accuracy: item.total ? item.correct / item.total : 0,
        averageMs: item.total ? Math.round(item.msSum / item.total) : 0,
        stars: starsByKey.get(`${item.topicId}|hard`) ?? 0,
      }
    })
    const progressTracks = TRACKS.map((track) => {
      const trackTopics = CATALOG.filter((topic) => topic.track === track.id)
      const trackItems = quizItems.filter((item) => item.track === track.id)
      let cleared = 0
      let stars = 0
      for (const topic of trackTopics) {
        const value = starsByKey.get(`${topic.id}|hard`) ?? 0
        stars += value
        if (value >= 1) cleared += 1
      }
      const trackTotal = trackItems.reduce((sum, item) => sum + item.total, 0)
      const trackCorrect = trackItems.reduce((sum, item) => sum + item.correct, 0)
      const trackMsSum = trackItems.reduce(
        (sum, item) => sum + item.averageMs * item.total,
        0,
      )
      return {
        id: track.id,
        title: track.title,
        totalTopics: trackTopics.length,
        clearedTopics: cleared,
        stars,
        maxStars: trackTopics.length * 3,
        total: trackTotal,
        correct: trackCorrect,
        accuracy: trackTotal ? trackCorrect / trackTotal : 0,
        averageMs: trackTotal ? Math.round(trackMsSum / trackTotal) : 0,
      }
    })
    const starsDistribution = [0, 1, 2, 3].map((stars) => ({
      stars,
      count: CATALOG.filter((topic) => (starsByKey.get(`${topic.id}|hard`) ?? 0) === stars).length,
    }))
    sendJson(res, 200, {
      success: true,
      data: {
        rangeDays: days,
        activity: {
          studyDays: [...dayMap.keys()].filter((date) => rangeDates.has(date)).length,
          streak,
          activeToday: Boolean(todayEntry?.quizCount),
          today: {
            quizCount: todayEntry?.quizCount ?? 0,
            cardReviews: 0,
            schulteRuns: 0,
            retries: 0,
          },
        },
        trend,
        quiz: {
          items: quizItems,
          byDifficulty: [...diffMap.values()].map((item) => ({
            difficulty: item.difficulty,
            total: item.total,
            correct: item.correct,
            accuracy: item.total ? item.correct / item.total : 0,
            averageMs: item.total ? Math.round(item.msSum / item.total) : 0,
          })),
          weekday,
          overall: {
            total,
            correct: correctTotal,
            accuracy: total ? correctTotal / total : 0,
            averageMs: total ? Math.round(msSum / total) : 0,
          },
        },
        progress: {
          totalTopics: CATALOG.length,
          clearedTopics: progressTracks.reduce((sum, track) => sum + track.clearedTopics, 0),
          totalStars: progressTracks.reduce((sum, track) => sum + track.stars, 0),
          maxStars: CATALOG.length * 3,
          starsDistribution,
          tracks: progressTracks,
        },
        cards: { summary: { total: 0, new: 0, due: 0, learning: 0, mastered: 0, accuracy: 0 }, today: 0, last7: 0 },
        mistakes: { open: openMistakes, mastered: 0, retryTotal: 0, retryAccuracy: 0 },
        schulte: { bests: [], runs: 0 },
      },
      error: null,
    })
    return
  }

  // ==================== 资料分析小模考（本地 mock，与线上同响应形状） ====================
  const mockTopicIds = [
    'formula-growth-rate',
    'formula-growth-amount',
    'formula-base-amount',
    'formula-base-ratio',
    'formula-average-basic',
  ]
  const mockLimitMs = 30 * 60 * 1000
  const mockReport = (exam, publicView = false) => {
    const correctCount = exam.questions.filter(
      (q) => q.selectedIndex !== null && q.selectedIndex === q.answerIndex,
    ).length
    const byTopic = mockTopicIds
      .map((topicId) => {
        const rows = exam.questions.filter((q) => q.topicId === topicId)
        const correct = rows.filter((q) => q.selectedIndex === q.answerIndex).length
        const answered = rows.filter((q) => q.selectedIndex !== null)
        return {
          topicId,
          title: titleOf(topicId),
          total: rows.length,
          correct,
          accuracy: rows.length ? correct / rows.length : 0,
          averageMs: answered.length
            ? Math.round(answered.reduce((sum, q) => sum + q.elapsedMs, 0) / answered.length)
            : 0,
        }
      })
      .filter((item) => item.total)
    const ranked = [...byTopic].sort((a, b) => a.accuracy - b.accuracy)
    const others = [...mockExams.values()].filter(
      (item) =>
        item.userId === exam.userId &&
        item.status === 'submitted' &&
        item.id !== exam.id,
    )
    const previous = others
      .filter((item) => (item.submittedAt ?? '') < (exam.submittedAt ?? ''))
      .sort((a, b) => (b.submittedAt ?? '').localeCompare(a.submittedAt ?? ''))[0]
    const previousScore = previous ? previous.score : null
    return {
      id: exam.id,
      status: 'submitted',
      nickname: publicView
        ? `${Array.from(exam.nickname)[0] ?? '学'}同学`
        : exam.nickname,
      score: exam.score,
      correctCount: exam.correctCount,
      questionCount: exam.questionCount,
      accuracy: exam.correctCount / Math.max(1, exam.questionCount),
      durationMs: exam.durationMs,
      limitMs: exam.limitMs,
      startedAt: exam.startedAt,
      submittedAt: exam.submittedAt,
      shareToken: publicView ? null : exam.shareToken,
      byTopic,
      weakTopics: ranked.filter((item) => item.accuracy < 0.6),
      focusTopics: ranked.slice(0, 2),
      slowestTopic:
        [...byTopic].sort((a, b) => b.averageMs - a.averageMs)[0] ?? null,
      comparison: {
        attemptCount: others.length + 1,
        bestScore: Math.max(exam.score, ...others.map((item) => item.score ?? 0)),
        previousScore,
        deltaScore: previousScore === null ? null : exam.score - previousScore,
      },
      questions: publicView
        ? null
        : exam.questions.map((q) => ({
            ...q,
            correct: q.selectedIndex === q.answerIndex,
          })),
    }
  }

  const sharedMockMatch = pathname.match(/^\/api\/mock\/reports\/([a-f0-9]{32})$/)
  if (sharedMockMatch && req.method === 'GET') {
    const exam = [...mockExams.values()].find(
      (item) => item.shareToken === sharedMockMatch[1] && item.status === 'submitted',
    )
    if (!exam) {
      sendJson(res, 404, {
        success: false,
        data: null,
        error: { code: 'NOT_FOUND', message: '分享链接无效或已失效' },
      })
      return
    }
    sendJson(res, 200, { success: true, data: mockReport(exam, true), error: null })
    return
  }

  if (pathname === '/api/mock/exams' && req.method === 'POST') {
    const user = currentMockUser(req)
    const questions = Array.from({ length: 20 }, (_, position) => {
      const topicId = mockTopicIds[position % mockTopicIds.length]
      const difficulty = position % 2 === 0 ? 'hard' : 'medium'
      return {
        id: `mq_${crypto.randomUUID()}`,
        position,
        topicId,
        topicTitle: titleOf(topicId),
        difficulty,
        stem: `【本地模考】第 ${position + 1} 题（${titleOf(topicId)} · ${difficulty === 'hard' ? '高难度' : '中难度'}）：根据材料选择正确列式。`,
        options: ['列式 A', '列式 B', '列式 C', '列式 D'],
        material: null,
        answerIndex: (position * 3 + 1) % 4,
        explanation: '这是本地开发环境的模拟解析：先定位数据，再按对应公式列式。',
        selectedIndex: null,
        elapsedMs: 0,
      }
    })
    const exam = {
      id: `mock_${crypto.randomUUID()}`,
      userId: user?.id ?? 'dev-guest',
      nickname: user?.nickname ?? '开发用户',
      status: 'active',
      questionCount: questions.length,
      limitMs: mockLimitMs,
      startedAt: new Date().toISOString(),
      submittedAt: null,
      durationMs: null,
      correctCount: null,
      score: null,
      shareToken: null,
      questions,
    }
    mockExams.set(exam.id, exam)
    sendJson(res, 200, {
      success: true,
      data: {
        examId: exam.id,
        startedAt: exam.startedAt,
        questionCount: exam.questionCount,
        limitMs: exam.limitMs,
      },
      error: null,
    })
    return
  }

  if (pathname === '/api/mock/exams' && req.method === 'GET') {
    const user = currentMockUser(req)
    const items = [...mockExams.values()]
      .filter((item) => item.userId === (user?.id ?? 'dev-guest'))
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
      .map((exam) => ({
        id: exam.id,
        status: exam.status,
        questionCount: exam.questionCount,
        limitMs: exam.limitMs,
        startedAt: exam.startedAt,
        submittedAt: exam.submittedAt,
        durationMs: exam.durationMs ?? 0,
        correctCount: exam.correctCount,
        score: exam.score,
        shareToken: exam.status === 'submitted' ? exam.shareToken : null,
        remainingMs:
          exam.status === 'active'
            ? Math.max(0, exam.limitMs - (Date.now() - Date.parse(exam.startedAt)))
            : 0,
      }))
    sendJson(res, 200, {
      success: true,
      data: { items, active: items.find((item) => item.status === 'active') ?? null },
      error: null,
    })
    return
  }

  const mockExamMatch = pathname.match(/^\/api\/mock\/exams\/([^/]+)$/)
  if (mockExamMatch && req.method === 'GET') {
    const user = currentMockUser(req)
    const exam = mockExams.get(mockExamMatch[1])
    if (!exam || exam.userId !== (user?.id ?? 'dev-guest')) {
      sendJson(res, 404, {
        success: false,
        data: null,
        error: { code: 'NOT_FOUND', message: '模考不存在或无权访问' },
      })
      return
    }
    if (exam.status === 'submitted') {
      sendJson(res, 200, {
        success: true,
        data: {
          id: exam.id,
          status: exam.status,
          questionCount: exam.questionCount,
          limitMs: exam.limitMs,
          startedAt: exam.startedAt,
          submittedAt: exam.submittedAt,
          durationMs: exam.durationMs,
          correctCount: exam.correctCount,
          score: exam.score,
          shareToken: exam.shareToken,
          remainingMs: 0,
          questions: [],
        },
        error: null,
      })
      return
    }
    sendJson(res, 200, {
      success: true,
      data: {
        id: exam.id,
        status: exam.status,
        questionCount: exam.questionCount,
        limitMs: exam.limitMs,
        startedAt: exam.startedAt,
        submittedAt: null,
        durationMs: 0,
        correctCount: null,
        score: null,
        shareToken: null,
        remainingMs: Math.max(
          0,
          exam.limitMs - (Date.now() - Date.parse(exam.startedAt)),
        ),
        questions: exam.questions.map(({ answerIndex, explanation, ...question }) => question),
      },
      error: null,
    })
    return
  }

  const mockAnswerMatch = pathname.match(/^\/api\/mock\/exams\/([^/]+)\/answers$/)
  if (mockAnswerMatch && req.method === 'POST') {
    const exam = mockExams.get(mockAnswerMatch[1])
    if (!exam) {
      sendJson(res, 404, {
        success: false,
        data: null,
        error: { code: 'NOT_FOUND', message: '模考不存在或无权访问' },
      })
      return
    }
    if (exam.status === 'submitted') {
      sendJson(res, 409, {
        success: false,
        data: null,
        error: { code: 'MOCK_SUBMITTED', message: '本场模考已交卷' },
      })
      return
    }
    const body = JSON.parse(await readBody(req))
    const question = exam.questions.find((item) => item.id === body.questionId)
    if (question) {
      question.selectedIndex = body.selectedIndex
      question.elapsedMs = body.elapsedMs
    }
    sendJson(res, 200, { success: true, data: { saved: true }, error: null })
    return
  }

  const mockSubmitMatch = pathname.match(/^\/api\/mock\/exams\/([^/]+)\/submit$/)
  if (mockSubmitMatch && req.method === 'POST') {
    const exam = mockExams.get(mockSubmitMatch[1])
    if (!exam) {
      sendJson(res, 404, {
        success: false,
        data: null,
        error: { code: 'NOT_FOUND', message: '模考不存在或无权访问' },
      })
      return
    }
    if (exam.status === 'active') {
      exam.correctCount = exam.questions.filter(
        (q) => q.selectedIndex !== null && q.selectedIndex === q.answerIndex,
      ).length
      exam.durationMs = Math.min(
        exam.limitMs,
        Math.max(0, Date.now() - Date.parse(exam.startedAt)),
      )
      exam.score = Math.round((exam.correctCount / exam.questionCount) * 100)
      exam.submittedAt = new Date().toISOString()
      exam.shareToken = crypto.randomUUID().replaceAll('-', '')
      exam.status = 'submitted'
    }
    sendJson(res, 200, { success: true, data: mockReport(exam), error: null })
    return
  }

  const mockReportMatch = pathname.match(/^\/api\/mock\/exams\/([^/]+)\/report$/)
  if (mockReportMatch && req.method === 'GET') {
    const exam = mockExams.get(mockReportMatch[1])
    if (!exam || exam.status !== 'submitted') {
      sendJson(res, 404, {
        success: false,
        data: null,
        error: { code: 'NOT_FOUND', message: '交卷后才能查看成绩报告' },
      })
      return
    }
    sendJson(res, 200, { success: true, data: mockReport(exam), error: null })
    return
  }

  // === 其他 API 返回空成功 ===
  if (pathname.startsWith('/api/')) {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ success: true, data: null, error: null }))
    return
  }

  // 非 API 路由，不处理
  res.writeHead(404)
  res.end()
})

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[dev-api] Mock API server running at http://127.0.0.1:${PORT}`)
  console.log(`[dev-api] Entries: ${path.relative(WORKSPACE, ENTRIES_PATH)}`)
  console.log(`[dev-api] 登录账号：${DEMO_ACCOUNT.email} / ${DEMO_ACCOUNT.password}`)
})