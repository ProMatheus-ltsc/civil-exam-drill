# 公考加油站 · 知识库维护指南

本项目是行测 / 申论练习站（React + Vite + Hono + Cloudflare Pages）。知识库以 **Markdown 源文件** 为唯一内容来源，经构建管线生成索引 JSON，前端在聚合页面中自动展示——**新增一篇文档不需要新增页面文件**。

```
content/knowledge/          # 知识库 Markdown 源（唯一内容来源）
  data_analysis/            # 资料分析
  verbal/                   # 言语理解
  judgment/                 # 判断推理
  common_sense/             # 常识判断
  quantitative/             # 数量关系
  essay/                    # 申论（独立页面展示）
scripts/content/
  lib.mjs                   # 元数据 schema、校验规则、HTML 白名单（构建共享逻辑）
  validate.mjs              # npm run content:validate
  build.mjs                 # npm run content:build
src/generated/knowledge/    # 构建产物 index/entries/search-index.json（.gitignore，不入库）
functions/api/[[path]].ts   # API：知识列表/详情、速算、规范词卡片、错题等
```

## 接口文档与数据模型

| 文档 | 内容 |
|---|---|
| [docs/API.md](docs/API.md) | 34 个接口端点，按模块分组，含入参、是否需登录、主要响应字段 |
| [docs/ER.md](docs/ER.md) | 19 张数据表的 ER 图（Mermaid）+ 字段清单 |

数据落库为 Cloudflare D1（`civil-exam-drill-db`），表结构以 `migrations/*.sql` 为准。
两份文档均由源码自动提取生成，与代码同步维护。

## 一、文档格式规范

每个主题一个文件：`content/knowledge/<模块>/<英文slug>.md`。

### frontmatter 字段

| 字段 | 规则 |
|---|---|
| `id` | 小写英文 slug（`^[a-z0-9]+(-[a-z0-9]+)*$`），**必须与文件名一致**、全库唯一；发布后不要改名（详情链接与历史数据会失效） |
| `module` | 枚举：`data_analysis` / `verbal` / `judgment` / `common_sense` / `quantitative` / `essay`，且必须与所在目录一致 |
| `category` | 分组用，建议沿用同模块既有取值（见下）；无前端映射时页面原样显示 |
| `title` | 中文标题，1-100 字符 |
| `summary` | 列表卡片摘要，1-200 字符。手写文章写描述性语句；saduck 全文风格文章用模板「{标题}的完整知识要点与方法说明。」（该模板同时作为构建校验的豁免标记） |
| `order` | 非负整数，同模块内排序（人工文章约 1-100 按 10 步进，给插入留空间） |
| `updatedAt` | 日期字符串或 ISO 时间 |

示例：

```yaml
---
id: growth-basics
module: data_analysis
category: growth
title: 增长四量关系
summary: 所有基础增长题都可以从两条关系推出……
order: 20
updatedAt: 2026-09-02
---
```

### 正文规范

- **方法一律以「能口算完」为标准**（资料分析 `data_analysis` 与数字推理 `quantitative/sequences` 这两个知识库）。需要动笔的算法（竖式、长除、开方、硬乘、逐个代入试算）只能作为**参考与对照**出现，且必须显式标注——写法：`✏️常规法（参考·考场不用）` 或 `**验算对照**：…`。不允许把「按计算器 / 动笔精算」当成推荐做法（守卫在 `tests/knowledge-conventions.test.ts`）。两条总纲：`data_analysis/quick-calculation`（速算方法选择）、`quantitative/number-sequences`（数字推理识别顺序）。
- 首行放 `# 标题`（与 `title` 一致）；内容支持标准 Markdown（标题、列表、表格、代码块、引用、加粗等）。源文件保留这一行，但**生成的 HTML 会把它剥掉**——详情页用 `title` 自己渲染带样式的标题，不剥就会出现同一个标题显示两次（见 `scripts/content/lib.mjs` 的 `stripLeadingTitle`、守卫在 `tests/knowledge-render.test.ts`）。
- **禁止书写 raw HTML**（校验拒绝含 `<script>` 等标签的内容）。
- 图片：`![说明](assets/…/x.png)` 引用允许写在源文件，但渲染白名单不含 `<img>`，**图片不会在页面显示**（属既有系统限制）。
- 全库排版约定：中文与数字之间不加空格（如「增长30%」「1.5倍」）。
- 手写的数量关系（`quantitative`）方法论文章，需含三个二级标题 `## 例题`、`## 答案`、`## 讲解`——详情页据此展示例题卡片，构建校验强制（saduck 全文风格文件豁免）。
- 从外部资料导入的全文可用编号章节结构（`## 一、…`、`### …`）。

## 二、category 取值参考（沿用同模块既有值）

| 模块 | 现行取值 |
|---|---|
| data_analysis | `overview`（总纲） `methods` `growth` `proportion` `average` `multiple` |
| verbal | `reading` `cloze` `expression` `foundation` |
| judgment | `graphics` `definition` `analogy` `logic` `science_reasoning` |
| common_sense | `methods` `science` `politics` `management` + 中文篇目（`人文篇` `历史篇` `法律篇` `科技篇` `经济篇` 等） |
| quantitative | `methods` `sequences` `geometry` `counting` `mixture` `engineering` `travel` `profit` `sets` |
| essay | `training-cognition` `training-reading` `training-core` `training-article` `training-document` `training-sprint`（39 关精讲，按六阶段分组）`materials`（素材库）`standard-terms`（规范词卡片） |

英文 key 的中文展示名映射在 `src/pages/KnowledgePage.tsx` 的 `categoryLabels`；新增分类可加一行映射，未映射的 key 会原样显示（中文 key 直接显示中文）。

## 三、添加一篇新文档

1. 按上文规范在对应模块目录新建 `<slug>.md`（slug 取主题英文语义名，如 `fraction-sequences.md`）。
2. 校验：`npm run content:validate` —— 通过则输出 `Validated N knowledge entries.`，失败会逐条列出原因。
3. 重建索引：`npm run content:build` —— 生成 `src/generated/knowledge/{index,entries,search-index}.json`（构建产物，不会被提交）。
4. 本地预览：
   - 终端 A 启动 API mock：`node scripts/dev-api-server.mjs`（监听 4174，每次请求实时读 entries.json，无需重启）
   - 终端 B 启动页面：`npm run dev`（http://localhost:5173 ，`/api` 代理到 4174）
   - 登录：页面仅支持邮箱登录。mock 内置账号 `demo@civil.local` / `civil1234`，也可在注册页直接创建新账号（账号只存在内存中，重启 mock 即清空）
   - 忘记密码：mock 不发邮件，「忘记密码」提交后响应里带 `devResetUrl`，页面直接给出可点链接；重置成功后旧会话全部失效并自动登录
   - 连接本地 D1 跑 `wrangler pages dev` 时，先执行 `npx wrangler d1 migrations apply civil-exam-drill-db --local`（mock 不读 D1，可跳过）
   - 前置条件：先跑过一次 `npm run content:build`（mock 读 `public/generated/knowledge/entries.json`）；mock 用 `import` 直接读 `src/generator/catalog.ts`，因此需要 Node ≥ 22.18（类型剥离默认开启；`node -v` 自查）
5. 验证展示位置（见下节），确认后即可提交源码。

## 四、文档如何出现在页面

| 文章位置 | 页面入口 | 分组依据 |
|---|---|---|
| 行测 5 模块（非 essay） | `/#/knowledge` | 顶部模块按钮（前端硬编码 5 个）；组内按 `category` 分组 |
| `essay` 模块 | `/#/essay` →「申论知识」 | 按 `category` 分组 |
| `essay` + `category: standard-terms` | `/#/essay` →「规范词卡片」 | 见下方卡片规则 |
| 申论闯关 | `/#/essay` →「闯关」 | 见下方「申论闯关」规则 |
| 申论公文格式与内容 | `/#/essay` → 顶部板块 | 生成器出题的多选专项，见下方「申论写作 · 公文格式与内容」 |
| 公文多选错题 | `/#/mistakes` → 顶部「公文格式与内容」分组 | 与行测错题同页、同一套连对两次出清 |
| `essay` + `category: training-*` | `/#/essay` →「申论知识」→「精讲 · 阶段名」 | 39 篇逐日讲解，一关一篇，按六阶段分组 |
| `essay` + `category: materials` | `/#/essay` →「申论知识」→「素材库」 | 名言积累、人物素材、作文写作模板三篇 |
| 专项训练某个关卡的讲解 | `/#/quiz` 关卡右侧 📖（**新标签页**打开） | `src/generator/catalog.ts` 里该关卡的 `docId` |
| 申论闯关某关的延伸讲解 | `/#/essay` →「闯关」关卡右侧 📖（**新标签页**打开） | `src/essay/training.ts` 的 `docId`（**= 关卡 id**，即 `essay-dayNN`） |

### 申论闯关（39 关）

`/#/essay` 的首个 tab 是**申论闯关**：六阶段、39 关、逐关解锁，观感与专项训练的关卡图一致
（阶段徽标 + 基础/进阶/高阶难度档 + 星级 + 「需先通关」提示 + 折叠展开 + 查看延伸讲解）。

- **单一事实源**：关卡文案在 `src/essay/training.ts`（目标、核心要点、实操任务、自评清单、docId），
  客观题库在 `src/essay/bank.ts`（每关 6 道四选一），判星规则在 `src/essay/rules.ts`。
  前端不重复打包一份文案（`GET /api/essay/training` 把定义与进度一起下发），接口校验也用同一份定义。
- **通关口径**：客观题 + 自评清单的加权总分。客观题**每题 2 分**（客观可验证，权重更高），
  自评清单**每条 1 分**（校验「任务真的做了」）；满分 20 分，≥80% 一星（通关）、≥90% 二星、满分三星
  ——与专项训练「一局 10 题准确率」同一套 80/90/100 分界。另有**硬门槛**：客观题答对不足 80%
  （5 题即 <4 题）时，自评勾满也不通关。星级由服务端按提交内容重算（不接受客户端传来的星数），
  且**只增不减**（重新交卷答得更差不会抹掉已得的星）。
- **客观题**：每关题库 6 道、下发 5 道，题序与选项顺序都按 `levelId` **确定性打乱**（同一关每次打开题面一致，
  可续答、可回看，但与题库原文顺序不同）；选项带题库**原始下标 `key`**，前端提交的是 `key`，所以展示顺序
  打乱不影响判分。**下发数据里没有答案与解析**（字段名换写法也不行），交卷后由 `marks` 回传每题对错、
  正确答案与解析，页面据此渲染错题回顾。未答完的提交返回 400 `QUIZ_INCOMPLETE`。
- **逐关解锁**：第一关是入口，其余关卡要求上一关已通关（`essayUnlocked`）；前端锁住提交按钮，
  服务端在 `POST /api/essay/training/:levelId` 再判一次，未解锁返回 409 `LEVEL_LOCKED`。
- **进度存储**：`essay_training_progress`（`migrations/0006` + `0007`），`level_id` 是键——**关卡 id 一经
  发布不要改**；自评勾选只存下标、客观题只存作答（`[{id,key}]`），对错与解析由题库现算，避免「库里存着旧解析」；
  老数据（只有自评那批）的 `quiz_json` 是默认 `'[]'`，读取时视为「客观题未作答」，星级不受影响。
- **加内容**：先在指南里挑出「目标 / 要点 / 任务 / 清单」，写进 `ESSAY_LEVELS`（每关清单固定 10 条，
  阈值才有干净分界）；再为该关在 `BANK` 里补 6 道题（题干、四选项、正确项下标、解析），
  考点标签与解析要能对应本关要点。`tests/essay-training.test.ts` 核关卡结构与解锁链，
  `tests/essay-bank.test.ts` 核题库结构、下发口径（不泄答案）与判星规则。
- **延伸讲解（39 篇逐日讲解）**：每关卡片右侧 📖 在**新标签页**打开自己的讲解（`essay-dayNN`），
  与专项训练的 📖 同口径——讲解是「查资料」的旁支动作，同页跳转会把闯关进度（展开态、未提交的作答）丢掉。
  内容**以《申论 21 天深度操作指南》为主、知识库既有专文为辅**：正文主干是指南当天的「学习目标 /
  核心知识点 / 实操任务 / 课后作业」，老专文里**真有差异**的部分（真题例题、方法库、格式骨架、范文）
  已逐篇精读后重新组织、融进对应行文位置。
- **这 39 篇是手写正文，不是生成物**：整合是「读懂后重写」，不是脚本搬家（脚本会把两本书拼在一起、
  同一主题讲两遍），所以早期那个 `scripts/import-essay-guide.mjs` 已删除——它一旦重跑就会覆盖这些手写内容。
  指南更新时按同样的方式逐天精读改写，**改内容直接改文档本身**。
- **老专文已删除**：`overview`、`material-reading`、`summarization`、`proposals`、`comprehensive-analysis`、
  `article-writing`、`official-writing` 七篇的差异化内容全部并入 39 篇讲解（对应关系：overview→Day 1/3、
  material-reading→Day 5/6、summarization→Day 7/8、comprehensive-analysis→Day 10、proposals→Day 11、
  article-writing→Day 13—16、official-writing→Day 12/18/19），内容零丢失，原文件在 git 历史里可查。
  保留的三篇素材库（名言积累 / 人物素材 / 作文写作模板）装的是指南里没有的可用素材，不属重复。
- **讲解与关卡一一对应**：`docId === level.id`（守卫在 `tests/essay-training.test.ts`），一份讲解只服务一个关卡，
  避免「几关共用一篇、点进去发现讲的是别人」。同一守卫还会检查每篇「深入阅读」点名的文档真实存在
  （改名/删文档会红）。
- **本地 mock 的加载约束**：`scripts/dev-api-server.mjs` 用纯 node 直接 `import` 上面这几个源码文件，
  所以它们**不能有静态的相对 import/export**（纯 node 的 ESM 要求相对路径带扩展名，
  会 ERR_MODULE_NOT_FOUND 让 mock 启动即崩；`import type` / `export type` 例外，类型会被擦除）。
  `tests/essay-training.test.ts` 里有这条守卫——不要为了方便把规则再导出回 `training.ts`。

### 申论写作 · 公文格式与内容（多选专项）

`/#/essay` 顶部（39 关之上）的独立板块：一局 **8 道多选题**，每道给一个真题式行文要求，
问「这份文书的**格式要素**该有哪些」或「**正文该写什么**」。它和闯关的客观题不是一套东西——
闯关是每关 5 道四选一、跟关卡绑定；这里是生成器出题、场景随机、随时可练，专门磨贯彻执行里最容易失分的两处。

- **题目来源**：`src/essay/document.ts` 里 15 类文种档案（通知 / 请示 / 报告 / 通报 / 通告 / 公开信 /
  倡议书 / 讲话稿 / 建议书 / 短评 / 编者按 / 简报 / 调研报告 / 推荐材料 / 会议纪要）+ 30 个真题式场景。
  每个文种的**格式选项池**与**内容选项池**都是知识库里的真实写法，**每个选项都带 `why`（为什么属于 / 为什么不属于）**，
  解析就是逐项把这些理由摊开——干扰项不是随便编的错项，而是相邻文种的同类写法（「讲话稿加落款」
  「通告写主送机关」「报告夹带请示」「短评分条列议定事项」）。
- **出题口径**：同一 seed 出题完全可重放；**一局内场景不重复、文种不重复**；格式与内容交替出题；
  每题 5 个选项、正确项 2~3 个、干扰项至少 2 个。跨局由接口把最近 2 局的场景 id 传进来排除，
  场景不够时宁可放宽排除也要凑满一局。
- **判分**：**全对才得分**——漏选、错选一律 0 分（多选题的严格规则），一局得分＝答对题数。
  出题时服务端把 `answerKeys` 与解析随题下发（作答过程不依赖网络），交卷只回传作答，
  服务端按**落库的题面**重判，同一局重复提交不会重复计分。
- **落库**：`migrations/0017` 四张表——`essay_document_rounds`（一局）/ `essay_document_questions`（题面快照）/
  `essay_document_attempts`（每题一次作答 + 掌握进度）/ `essay_document_retries`（重做留痕 + 幂等，`result_json`
  存整份响应，幂等命中原样返回——否则重放拿不到 `mastered`，会卡在「永远没出清」）。
- **错题本联动**：`/#/mistakes` 顶部多一个「公文格式与内容」分组，与行测错题同页；重做还是多选，
  **连续答对两次出清**、第一次答对安排次日再复习，口径与行测错题本一致。行测那套 `/quiz/mistakes` 契约**未改动**。
- **接口**：`functions/api/essay-document.ts`（挂在 `/api/essay/document` 下）——`GET /round` 出题、
  `POST /rounds/:roundId/submit` 交卷、`GET /summary` 概览、`GET /mistakes` 错题、`POST /mistakes/:questionId/retry` 重做。
- **加内容**：只加文种就在 `DOCUMENT_PROFILES` 里补一个档案（格式/内容各至少 3 个正确项 + 2 个干扰项，
  每个选项写明 `why`），再加至少 2 个场景指向它；只扩场景就补 `DOCUMENT_SCENARIOS`。
  `tests/essay-document.test.ts` 会核：`source` 文档真实存在、选项池够出题、选项不重复、一局不撞场景/文种、
  解析覆盖每个选项；`tests/essay-document-api.test.ts` 用内存库跑通出题→交卷→错题→重做（含幂等重放）。

- **搜索**：列表页搜索框对标题 / summary / 正文全文检索（`search-index.json`），无需额外配置。
- **详情**：点击列表条目（`<a target="_blank">`）或训练页的 📖，都在**新标签页**打开 `/#/knowledge/:id`，当前页（列表状态、答题进度）不丢；详情页的「返回知识库」在同一个标签页内跳回列表。
- **规范词卡片**：`standard-terms` 文章正文中的 Markdown 表格会被解析为记忆卡片（正面「材料信号」、背面「规范表达」、提示列可选），表头行含「材料信号」时自动跳过。卡片复习进度存数据库，标题格式建议 `规范词：<主题>`：

```markdown
## 高频转换

| 材料信号 | 规范表达 | 使用提示 |
|---|---|---|
| 多个部门都管，却说不清谁负责 | 权责边界不清 | 若互相推脱可写"推诿扯皮" |
```

### 资料分析与专项训练的对应关系

`data_analysis` 模块的知识库**按专项训练的模块一一对应**（数字推理轨道仍是一对多，见下）：

| 分组（category） | 内容 |
|---|---|
| `overview`（总纲） | 不对应任何关卡的通用文章：解题策略、结构阅读、高频统计术语、速算方法选择、分数比较、估算与秒算策略、常见陷阱、综合分析验证顺序、增长四量关系 |
| `methods` | 加法 / 减法 / 多项求和 / 多项连加 / 多项求差 / 乘法与平方 / 除法估算 / 敏感数与百化分 / 小数速算 |
| `growth` | 增长率 / 增长量 / 基期量 / 倍数与翻番 / 基期差 / 间隔增长率 / 混合增长率 / 年均增长量 / 年均增长率 / 增长贡献率 / 拉动增长率 / 差值增长率 |
| `proportion` | 比重与整体量 / 部分量 / 基期比重 / 两期比重差 |
| `average` | 平均数基础 / 平均数增长率 |
| `multiple` | 倍数与翻番 |

（`category` 按知识内容的家族归类、不按模块，所以“倍数与翻番”单独成组；模块顺序与专项训练的关卡顺序一致，靠 `order` 控制。）

> 2026-09-15：「加减与多项求和」按运算拆成 **加法 / 减法 / 多项求和 / 多项求差** 四关（公考里这四种都单独考，见各篇专文）。
> 2026-10-07：「多项求和」再按**项数**拆出 **多项连加**（4 项以上）：原模块的低=3 项两位数、中=4~5 项三位数，一步同时跨了「项数」与「位数」两阶，中级明显偏难。
> 现在两关各拉一维——多项求和固定 3 项（只升位数）、多项连加 4 项起步（只升项数），连加关专讲基准数法 / 配对凑整 / 分位累加。
> 解锁链：**加法（入口）→ 减法 / 多项求和 →（过了减法）多项求差、（过了求和）乘法与平方 →（过了乘法）多项连加**。
> 2026-10-09：多项连加改挂在**乘法与平方之后**——连加的主力解法（基准数法）要用「基准 × 项数」的乘法，
> 先把乘法练顺，连加关才真的省事；模块表的顺序与文档 `order` 一并同步。
> `migrations/0008_split_sum_many.sql` 把旧 sum-many 里 4~5 项（中/高难度）的记录**复制**一份到多项连加（不是搬走：原记录留在多项求和，两关都算已通关）。旧 id `arithmetic` 只留在 `legacyTopics` 里供历史错题展示与「已拆分为独立关卡」的提示；`migrations/0005_split_arithmetic_modules.sql` 按 `template_id` 把历史题目归位到对应新关卡，避免练习统计与通关状态丢失。

**关联口径**（`src/generator/catalog.ts` 里 `docId` 指向文档，前端深链 `/#/knowledge/:docId`）：

1. `docId` 必须是 `content/knowledge/<module>/<id>.md` 里真实存在的 id。文档被删/改名不会引起任何编译错误，只会在页面上变成一个打不开的详情页——`tests/knowledge-links.test.ts` 会强制校验，别绕过；
2. **资料速算轨道：一个模块一篇专文，一一对应**——文档 id 就等于模块 id（`catalog.ts` 里 speed 关卡因此不手写 `docId`，由 `topic()` 自动取 id），文档标题也等于模块标题。新增关卡必须同时补一篇同名文档，否则测试会红；
3. 数字推理轨道的数列专文允许一对多（`basic-sequences` 同时服务基础数列与周期数列、`special-sequences` 同时服务机械划分与因数分解），仍手写 `docId`；
4. 文档 `module` 必须与轨道匹配：`speed`（资料速算）→ `data_analysis`，`sequence`（数字推理）→ `quantitative`；
5. 除 `overview` 分组外，`data_analysis` 里不允许出现“没人引用”的模块专文（测试里有一条孤儿检查）。

### 弱网与接口韧性

`pages.dev` 在国内线路上单次往返约 0.7s、冷启动到过 4.9s，手机端（iOS Safari / 微信）会直接掐断连接
（浏览器抛 `Load failed` / `Failed to fetch`）。速算一局原本是「取题 ×10 + 提交 ×10」共 20 次跨境请求，
单次成功率 97% 时「一局至少失败一次」的概率约 46%——用户感受就是「提交经常报错」。

现在的做法：

1. **一局一次取全**：`POST /api/quiz/questions` 带 `count=RUN_LENGTH` 时返回本局全部题目，并**随题下发
   `answerIndex` / `explanation`** 供客户端本地判分；多条 INSERT 走一次 D1 `batch`。同一 `runId` 重放
   原样返回已生成的题，不会多生成一批。文档小练仍走单题模式（不带 `count`）。
2. **本地判分 + 整局一次提交**：答题过程不依赖网络；一局打完只发**一次**
   `POST /api/quiz/answers`（`{ answers: [...] }`，1 次往返），服务端按每条的
   `idempotencyKey` 去重，并只跑一次局次聚合。这一发失败时，整局作答进 `localStorage` 队列
   （`src/api/answerQueue.ts`）串行补传——网络失败保留、业务错（该题已提交 / 已过期）丢弃，
   进入页面或触发 `online` 时补传。**出队只能按这一条删**（重新读队列再过滤），
   不能把读到的快照整份写回：用户连答时下一条会在这条请求在途时入队，写回旧快照会把它抹掉
   （症状是「答完 10 题、刷新后只剩 9 题、星级归零」，因为 `runStars` 要求 `total≥10`）。
   一局结束 / 返回关卡地图前走 `drainAnswers()`（跨轮重试到队列清空）再拉 `/quiz/progress`。
3. **结算与回显都是本地先算**：星级规则抽到 `src/quiz/rules.ts`，前后端共用同一份实现；
   结算页立刻出成绩，关卡卡片上的星级 / 题数用 `src/quiz/progressMerge.ts` 先把这一局并进去
   （口径与服务端 `loadQuizStatus` 一致），服务端回包后再覆盖——否则用户要等一个跨境往返
   才看到星级，观感就是「打完了没记上，刷新才出现」。
4. **请求层**（`src/api/client.ts`）：12s 超时、幂等请求指数退避 + 抖动重试、4xx 不重试，
   `Load failed` / 网关 HTML 错误页统一换成能看懂的中文。
5. **避免旧版本滞留**：`public/sw.js` 的 `CACHE` 升版本，导航请求用 `cache: 'reload'` 绕过 HTTP 缓存；
   `src/main.tsx` 在 `controllerchange` 时刷新一次。**代码上线后如果用户还看到已经被替换掉的旧文案，
   先怀疑这一条**——改 `sw.js` 必须同时升 `CACHE` 版本号。

### 账号与学习数据

- **邮箱注册/登录**：密码以 PBKDF2-SHA256（12 万次、每用户随机盐）存哈希；会话是 HttpOnly + SameSite=Strict Cookie，`sessions` 表只存 token 的 SHA-256。
- **忘记密码**：`POST /api/auth/password/forgot` 无论邮箱是否存在都返回相同成功响应（防枚举），命中账号时写入 `password_resets`（`migrations/0010`，30 分钟有效、单次使用、只存 token 哈希）；`POST /api/auth/password/reset` 成功后作废旧令牌、删除该用户全部会话并直接建立新会话。线上发信需在 Cloudflare Pages 配置 `RESEND_API_KEY`、`MAIL_FROM`，`APP_URL` 用于拼重置链接（缺省取请求 Origin）；未配置邮件服务时不发信、功能静默降级，本地 mock 则回传 `devResetUrl`。
- **分析页**：`GET /api/profile/summary?days=7|30|90`（默认 30，取值 7–90），服务端一次取回 90 天原始记录再按视图裁剪，热力图 / 趋势图 / 星期分布共用同一范围；弱项可直接深链到 `/#/quiz?topic=<topicId>`，自动切轨道、展开并滚动到目标关卡。

## 五、新增独立页面（真正需要新入口时）

只有内容形态与现有页面差异足够大时才需要：

1. 在 `src/pages/` 新建页面组件；
2. `src/App.tsx` 的 `<Routes>` 中加 `<Route path="/xxx" …>`，并在 `SignedIn` 的 `nav` 数组加导航项（图标取自 lucide-react）；
3. 如需新接口，在 `functions/api/[[path]].ts`（Hono）添加路由；本地开发时同步扩展 `scripts/dev-api-server.mjs` 的 mock。

## 六、常用命令

| 命令 | 作用 |
|---|---|
| `npm run content:validate` | 校验 frontmatter / 命名 / 结构（CI 与 prebuild 都会执行） |
| `npm run content:build` | 重建索引 JSON |
| `npm run build` | 先 `content:validate` + `content:build`，再类型检查 + 打包（`prebuild` 钩子自动完成前两步） |
| `npm test` | 单元测试（含 `knowledge-links`：关卡 docId 必须命中真实文档、模块要与轨道一致） |
| `npm run dev` | 本地开发（需先起 mock API，见第三节） |
| `npx wrangler d1 migrations apply civil-exam-drill-db --local` | 本地应用 D1 迁移（`wrangler pages dev` 前执行） |
| `npx wrangler pages deploy dist --project-name civil-exam-drill` | 部署到 Cloudflare Pages |

推送 `main` 会触发 `.github/workflows/deploy.yml`（仓库根，已入库）：clone shared-core（pin 971b3e6）→ `npm ci` → `content:validate` / `content:build` → `npm test` → `npm run build` → `wrangler d1 migrations apply --remote` → 部署到 Cloudflare Pages。

## 七、已知限制与注意事项

- 列表接口单次最多返回 100 条（生产 `functions/api` 的 limit 上限；本地 mock 无此限制）。文章总数超过 100 后，生产环境的「全部行测」视图会截断，需要调大上限或做分页。
- `src/generated/knowledge/*.json` 是构建产物（已被 .gitignore 忽略），提交代码无需也不应包含；克隆后首次 `npm run build` 会经 `prebuild` 自动生成。
- `id` 一经发布不要修改：详情接口、搜索索引、错题与复习记录都以 id 为键；本项目曾一次性将 101 个 `saduck-NNN` 编号文件迁移为语义 id，属于一次性数据迁移，日常维护不应再做。
