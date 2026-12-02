/**
 * 公文格式与内容 · 多选专项（申论写作部分）
 *
 * 为什么单独成块：贯彻执行（公文）是申论最容易「会写但扣格式分」的题型，
 * 而现有 39 关的客观题是四选一、一关只考 5 道，练不到「格式要素取舍」与「正文该写什么」这两个易错点。
 * 这里按「文种档案 + 真题式场景」生成多选题：一道题只问一个维度（格式 / 内容），
 * 选项全是知识库里的真实写法，正确答案照文种规则给，干扰项取自相邻文种的同类写法——
 * 不是随便编几个错项，而是把「通知写成通告」「报告夹带请示」「讲话稿加落款」这些真实失分点摆出来。
 *
 * 数据来源（改这里之前先读文档，别凭印象加选项）：
 *   - Day 19 贯彻执行：格式四类（书面类 / 讲话类 / 短文类 / 提纲类）
 *   - Day 30 通用格式五要素与通知
 *   - Day 31 行文方向与通告
 *   - Day 32 意见 / 纪要 / 倡议书 / 宣传稿 / 讲话稿
 *   - Day 33 建议书 / 工作建议 / 公开信
 *   - Day 34 调研报告 / 简报 / 摘要 / 推荐材料
 *   - Day 35 短评 / 编者按 / 导言
 *   - Day 36 语言风格与文种速查
 * `tests/essay-document.test.ts` 会核每个档案的 source 文档真实存在。
 *
 * 出题口径（三条硬规则）：
 *   1. 一局内场景不重复、文种不重复；跨局由接口把最近几局的场景 id 传进来排除。
 *   2. 每题 5 个选项、正确项 2~3 个，至少 2 个干扰项，且干扰项不与正确项同义。
 *   3. 判分「全对才得分」——漏选、错选一律 0 分，模拟多选题的严格规则。
 */
import type { Rng } from "../generator/types";

export type DocumentKind = "format" | "content";

export interface DocumentOptionSeed {
  /** 选项文本（就是知识库里的写法，不要写「以上都对」这类空项） */
  text: string;
  /** 是否属于该文种 */
  ok: boolean;
  /** 解析里的逐项说明：为什么属于 / 为什么不属于 */
  why: string;
}

export interface DocumentProfile {
  id: string;
  /** 文种名 */
  name: string;
  /** 行文方向（展示用） */
  direction: string;
  /** 知识库来源文档 id */
  source: string;
  formatNote: string;
  contentNote: string;
  format: DocumentOptionSeed[];
  content: DocumentOptionSeed[];
}

export interface DocumentScenario {
  id: string;
  profileId: string;
  /** 真题式的要求描述：谁、为什么、向谁、要一份什么文书 */
  task: string;
  /** 真题里常见的限定语（题干下方作为「关键词」展示） */
  keywords: string[];
}

export interface DocumentQuestion {
  id: string;
  scenarioId: string;
  profileId: string;
  docName: string;
  kind: DocumentKind;
  stem: string;
  keywords: string[];
  options: string[];
  /** 正确项下标（升序），多选 */
  answerKeys: number[];
  explanation: string;
}

export type DocumentDraftQuestion = Omit<DocumentQuestion, "id">;

export interface DocumentAnswer {
  questionId: string;
  keys: number[];
}

export interface DocumentMark {
  questionId: string;
  correct: boolean;
  answerKeys: number[];
  selectedKeys: number[];
  explanation: string;
}

export interface DocumentResult {
  correct: number;
  total: number;
  marks: DocumentMark[];
}

/** 一局 8 题、每题 5 选项、正确项 2~3 个 */
export const DOCUMENT_ROUND_SIZE = 8;
export const DOCUMENT_OPTIONS = 5;
export const DOCUMENT_MIN_CORRECT = 2;
export const DOCUMENT_MAX_CORRECT = 3;
/** 错题重做连续答对两次出清（与行测错题本同口径） */
export const DOCUMENT_MASTERY_STAGE = 2;

/* ------------------------------------------------------------------ *
 * 一、文种档案（15 类，覆盖贯彻执行常考的法定公文与事务文书）
 * ------------------------------------------------------------------ */

const PROFILES: DocumentProfile[] = [
  {
    id: "notice",
    name: "通知",
    direction: "下行文 / 平行文",
    source: "essay-day30",
    formatNote:
      "通知六要素齐全：标题（发文机关＋事由＋文种）、主送机关顶格、正文、结语、落款、成文日期。",
    contentNote: "通知正文＝写作缘由＋具体事项（做什么、谁来做、何时完成）＋保障措施。",
    format: [
      { text: "标题写「发文机关＋事由＋文种」，如《××市关于开展电动自行车安全隐患整治的通知》", ok: true, why: "下行文标题三要素齐全，事由与文种都不能省。" },
      { text: "主送机关顶格书写，写明受文的下级机关", ok: true, why: "通知有明确受文对象，主送机关顶格、不空两格。" },
      { text: "正文先交代发文缘由，再用「现将有关事项通知如下」转入分条事项", ok: true, why: "缘由＋过渡句＋分条事项是通知的标准骨架。" },
      { text: "结语用「特此通知」，落款署发文机关并注明成文日期", ok: true, why: "下行文结语与落款、日期都是格式要素。" },
      { text: "不写主送机关，直接向社会公布", ok: false, why: "那是通告的写法；通知必须有明确受文机关。" },
      { text: "结语写「以上请示，请批复」", ok: false, why: "请示的结语，通知不用。" },
      { text: "以「编者按：」领起全文", ok: false, why: "编者按的写法，不是通知的格式。" },
      { text: "标题只写「通知」二字", ok: false, why: "缺事由，读者无法判断通知什么。" },
    ],
    content: [
      { text: "开展这项工作的缘由与依据", ok: true, why: "通知开头必须交代为什么发这份文。" },
      { text: "具体事项：做什么、谁来做、什么时间完成", ok: true, why: "通知的核心是分条事项，责任与时限缺一不可。" },
      { text: "保障措施：组织领导、督促检查、情况报送", ok: true, why: "事项之后要落到怎么保障落实。" },
      { text: "先进事迹与群众评价", ok: false, why: "事迹与评价属于推荐材料、表彰性通报的内容。" },
      { text: "会议议定事项", ok: false, why: "议定事项是纪要的专属内容。" },
      { text: "请求上级批准的具体事项", ok: false, why: "向上要批准用请示，通知里不写请示事项。" },
      { text: "对下级机关处理决定的申辩理由", ok: false, why: "申辩理由不是通知的内容要素。" },
    ],
  },
  {
    id: "request",
    name: "请示",
    direction: "上行文",
    source: "essay-day30",
    formatNote: "请示是上行文：标题「关于××的请示」、主送一个上级机关、缘由＋事项、结语请批复、落款与日期。",
    contentNote: "请示正文＝请示缘由（困难与依据）＋请求批准的具体事项（钱、政策、时限）＋可行性说明。",
    format: [
      { text: "标题写「关于××的请示」，事由具体明确", ok: true, why: "上行文标题同样要事由清楚。" },
      { text: "主送机关只写一个直接上级机关", ok: true, why: "请示应主送一个上级机关，不能多头主送。" },
      { text: "正文先写请示缘由与政策依据，再写请求批准的事项", ok: true, why: "先讲为什么，再讲要什么，是请示的标准顺序。" },
      { text: "结语用「以上请示，请批复」，落款署发文机关与日期", ok: true, why: "请示与批复成对出现，结语必须请求批复。" },
      { text: "同时主送多个上级机关，便于尽快获批", ok: false, why: "多头主送违反行文规则，请示只主送一个上级。" },
      { text: "一份请示中一并提出三项互不相关的请求", ok: false, why: "请示必须一文一事。" },
      { text: "结语写「特此通知」", ok: false, why: "「特此通知」是下行文结语。" },
      { text: "不写落款，以领导签字代替发文机关", ok: false, why: "落款与成文日期是法定格式要素。" },
    ],
    content: [
      { text: "请示缘由：面临的困难、现实需要与政策依据", ok: true, why: "没有缘由，上级无从判断该不该批。" },
      { text: "请求批准的具体事项：资金额度、政策口径或时限", ok: true, why: "请示事项要具体到可批，不能只说「给予支持」。" },
      { text: "事项的可行性与预期效益", ok: true, why: "说明做得到、有效果，才便于上级批准。" },
      { text: "对下级机关的工作要求与考核办法", ok: false, why: "那是对下部署，属于通知、意见的内容。" },
      { text: "先进事迹与群众评价", ok: false, why: "事迹评价属于推荐材料、表彰性通报。" },
      { text: "会议议定事项", ok: false, why: "议定事项是纪要的内容。" },
      { text: "批评错误的处理决定", ok: false, why: "处理决定属于通报。" },
    ],
  },
  {
    id: "report",
    name: "报告",
    direction: "上行文",
    source: "essay-day30",
    formatNote: "报告是上行文：标题「关于××情况的报告」、主送上级机关、正文、结语「特此报告」、落款与日期。",
    contentNote: "报告正文＝工作情况与做法＋成效（可带数据）＋存在问题＋下一步打算，不夹带请示事项。",
    format: [
      { text: "标题写「关于××情况的报告」", ok: true, why: "报告标题以「情况」「工作」点明事由。" },
      { text: "主送机关写呈报的上级机关", ok: true, why: "报告是上行文，必须有明确呈报对象。" },
      { text: "正文按工作情况、主要成效、存在问题、下一步打算展开", ok: true, why: "报告要全面反映情况，四块内容缺一不可。" },
      { text: "结语用「特此报告」，落款署发文机关与日期", ok: true, why: "报告结语只报不请，落款与日期齐全。" },
      { text: "在报告中夹带请求上级批准拨款的事项", ok: false, why: "报告不得夹带请示事项，需批准应另行文请示。" },
      { text: "结语写「以上请示，请批复」", ok: false, why: "报告不需要批复，这是请示的结语。" },
      { text: "面向社会公众发布，故不写主送机关", ok: false, why: "报告是上行文，主送机关不能省。" },
      { text: "标题写成「关于××的通告」", ok: false, why: "文种用错：报告与通告的行文方向完全不同。" },
    ],
    content: [
      { text: "工作开展情况与主要做法", ok: true, why: "报告首先要说清做了什么、怎么做的。" },
      { text: "取得的成效，可用数据支撑", ok: true, why: "成效是报告的核心说服力。" },
      { text: "存在的问题与原因分析", ok: true, why: "只报成绩不报问题，不是实事求是的报告。" },
      { text: "下一步工作打算", ok: true, why: "报告要有后续安排，体现工作连续性。" },
      { text: "请求上级批准的具体事项", ok: false, why: "报告不得夹带请示事项。" },
      { text: "对请示事项的批复意见", ok: false, why: "批复是上级机关对下级请示的答复。" },
      { text: "先进事迹的完整叙述", ok: false, why: "事迹叙述属于推荐材料。" },
    ],
  },
  {
    id: "bulletin",
    name: "通报",
    direction: "下行文",
    source: "essay-day30",
    formatNote: "通报是下行文：标题「关于××的通报」、主送机关、正文（事实—认定—决定）、结语、落款与日期。",
    contentNote: "通报正文＝事实经过＋性质认定与评价＋表彰或处理决定＋希望要求。",
    format: [
      { text: "标题写「关于××的通报」，点明表彰或批评的事由", ok: true, why: "通报标题要让人一眼看出是哪类通报。" },
      { text: "主送机关顶格写明受文单位", ok: true, why: "通报面向下级机关，须有主送机关。" },
      { text: "正文先叙述事实经过，再作性质认定并写明表彰或处理决定", ok: true, why: "先事实后认定再决定，是通报的标准结构。" },
      { text: "结语提出希望要求，落款署发文机关与日期", ok: true, why: "通报以要求收束，落款与日期不可省。" },
      { text: "结语写「特此通告」", ok: false, why: "「特此通告」是通告的结语。" },
      { text: "不写主送机关，直接向社会公布", ok: false, why: "通报是下行文，不是面向社会的通告。" },
      { text: "只写评价结论，不交代事实经过", ok: false, why: "没有事实，表彰或处理就失去依据。" },
      { text: "加「编者按：」领起全文", ok: false, why: "编者按是独立的短文写法。" },
    ],
    content: [
      { text: "事件的基本事实与经过", ok: true, why: "事实是通报的基础，时间、地点、人物、经过要清楚。" },
      { text: "性质认定与评价", ok: true, why: "通报的价值在于定性，明确该学还是该戒。" },
      { text: "表彰决定或处理决定", ok: true, why: "表彰通报给荣誉，批评通报给处理，必须有决定。" },
      { text: "对受文单位的希望与要求", ok: true, why: "通报要落到学习先进或引以为戒。" },
      { text: "分条部署下一阶段工作任务", ok: false, why: "工作部署是通知、意见的内容。" },
      { text: "请求上级批准的处理意见", ok: false, why: "向上请求批准用请示。" },
      { text: "会议议定事项", ok: false, why: "议定事项是纪要的专属内容。" },
    ],
  },
  {
    id: "announcement",
    name: "通告",
    direction: "面向社会",
    source: "essay-day31",
    formatNote: "通告面向社会公众：标题、正文、结语「特此通告」、落款与日期，不写主送机关。",
    contentNote: "通告正文＝公布的具体事项（范围、时间、要求）＋执行说明＋违反后果。",
    format: [
      { text: "标题写「关于××的通告」，事项范围一目了然", ok: true, why: "通告标题点明公布事项，便于公众识别。" },
      { text: "正文直接写公布事项与执行要求", ok: true, why: "通告面向社会，开门见山写事项。" },
      { text: "结语用「特此通告」或「本通告自发布之日起执行」", ok: true, why: "通告的固定结语，兼具告知与约束。" },
      { text: "落款署发布机关并注明成文日期", ok: true, why: "通告具有约束力，必须标明发布主体与生效时间。" },
      { text: "主送机关顶格写明各有关单位", ok: false, why: "通告面向社会公众，不写主送机关。" },
      { text: "结语写「特此通知」", ok: false, why: "「特此通知」是通知的结语。" },
      { text: "以「编者按：」领起全文", ok: false, why: "编者按是推荐类短文的写法。" },
      { text: "只写工作要求，不写执行时间与范围", ok: false, why: "通告必须让公众知道何时、何地、怎么做。" },
    ],
    content: [
      { text: "公布的具体事项：范围、时间、路段或对象", ok: true, why: "通告的核心是把事项说清楚、可执行。" },
      { text: "执行要求与注意事项", ok: true, why: "公众需要知道具体怎么配合。" },
      { text: "违反规定的后果与依据", ok: true, why: "通告有约束力，须写明后果与依据。" },
      { text: "发布机关与生效时间", ok: false, why: "这属于格式要素，不是正文内容项。" },
      { text: "请示上级批准的过程", ok: false, why: "社会公布类文书不写内部请示过程。" },
      { text: "单位内部的工作分工与考核", ok: false, why: "内部部署属于通知的内容。" },
      { text: "先进事迹与群众评价", ok: false, why: "事迹评价属于推荐材料、表彰性通报。" },
    ],
  },
  {
    id: "public-letter",
    name: "公开信",
    direction: "面向特定群体",
    source: "essay-day33",
    formatNote: "公开信是书面类全格式：标题、称谓、正文、结语、落款、日期，缺一不可。",
    contentNote: "公开信正文＝写信缘由与背景＋需要对方知晓或配合的事项＋感谢与号召。",
    format: [
      { text: "标题写「致××的一封信」或「关于××致××的公开信」", ok: true, why: "公开信标题要写明致信对象与事由。" },
      { text: "称谓顶格写「广大居民朋友们：」这类称呼", ok: true, why: "公开信有明确读者，称谓不能省。" },
      { text: "正文写缘由、事项与希望，结语可用「此致 敬礼」或号召", ok: true, why: "书信体要有完整的起讫。" },
      { text: "落款署发文单位或个人，并注明日期", ok: true, why: "公开信属于书面类，落款与日期是必备要素。" },
      { text: "不写称谓，直接以公告口吻发布", ok: false, why: "那是通告；公开信必须有称呼。" },
      { text: "结语写「特此通告」", ok: false, why: "通告结语用在公开信上不伦不类。" },
      { text: "只写正文，不落款不署日期", ok: false, why: "书面类文书缺落款与日期即格式不全。" },
      { text: "标题只写「公开信」三个字", ok: false, why: "缺致信对象与事由，无法判断写给谁、为什么写。" },
    ],
    content: [
      { text: "写这封信的缘由与背景", ok: true, why: "先讲清为什么写，读者才愿意往下看。" },
      { text: "需要居民知晓或配合的具体事项", ok: true, why: "公开信的目的在于沟通与动员。" },
      { text: "结尾的感谢、希望与号召", ok: true, why: "书信体以情感与号召收束。" },
      { text: "会议议定事项", ok: false, why: "议定事项是纪要的内容。" },
      { text: "对下级机关的工作要求与考核", ok: false, why: "公开信面向群体，不是内部部署。" },
      { text: "请求上级批准的具体事项", ok: false, why: "向上请求批准用请示。" },
      { text: "处罚依据与处理决定", ok: false, why: "处罚与处理决定属于通报、通告的内容。" },
    ],
  },
  {
    id: "initiative",
    name: "倡议书",
    direction: "面向社会 / 群体",
    source: "essay-day32",
    formatNote: "倡议书是全格式：标题、称谓（倡议对象）、正文、结语、落款（倡议单位）、日期。",
    contentNote: "倡议书正文＝背景与意义＋分条具体的倡议内容＋号召与承诺。",
    format: [
      { text: "标题写「关于××的倡议书」", ok: true, why: "事由清楚的标题是倡议书的基本要求。" },
      { text: "称谓写倡议对象，如「全体市民：」", ok: true, why: "倡议要有明确对象，才能形成动员。" },
      { text: "正文先讲背景意义，再分条列出倡议内容", ok: true, why: "晓之以理＋分条倡议，是倡议书的标准结构。" },
      { text: "落款署倡议单位并注明日期", ok: true, why: "倡议书属于书面类，落款与日期必备。" },
      { text: "用「必须」「不得」等命令口吻提出要求", ok: false, why: "倡议靠认同而非强制，语气应商量、感召。" },
      { text: "不写落款，视为倡议不必署名", ok: false, why: "没有倡议主体，倡议书失去可信度。" },
      { text: "标题只写「倡议书」", ok: false, why: "缺事由，读者不知倡议什么。" },
      { text: "结语写「以上请示，请批复」", ok: false, why: "倡议书不需要批复。" },
    ],
    content: [
      { text: "发出倡议的背景与意义", ok: true, why: "讲清为什么要倡议，才有认同基础。" },
      { text: "分条具体的倡议内容，可执行可检验", ok: true, why: "倡议要落到具体行为，不能只喊口号。" },
      { text: "号召与共同承诺", ok: true, why: "结尾要把个体行动汇成共同目标。" },
      { text: "对违反者的处罚规定", ok: false, why: "处罚规定属于通告、决定的内容。" },
      { text: "请求上级批准的具体事项", ok: false, why: "倡议书不是上行文。" },
      { text: "先进事迹的完整叙述", ok: false, why: "事迹叙述属于推荐材料。" },
      { text: "会议议定事项", ok: false, why: "议定事项是纪要的内容。" },
    ],
  },
  {
    id: "speech",
    name: "讲话稿",
    direction: "会议发言",
    source: "essay-day32",
    formatNote: "讲话稿只写标题与称谓（如「同志们：」），不写落款与成文日期，这是最容易失分的一处。",
    contentNote: "讲话稿正文＝形势与背景＋成绩与问题＋工作要求与希望＋动员号召。",
    format: [
      { text: "标题写「在××会议上的讲话」或在××工作推进会上的发言", ok: true, why: "讲话稿标题点明场合与主题。" },
      { text: "称谓顶格写「同志们：」「各位代表：」", ok: true, why: "讲话稿必须有称呼，这是讲话类的格式特征。" },
      { text: "正文按形势、成绩、问题、要求的顺序展开", ok: true, why: "讲话稿以说理与动员为主，层次要清楚。" },
      { text: "结尾用号召性、鼓励性语言收束", ok: true, why: "讲话稿以动员结尾，不写公文式结语。" },
      { text: "文末署发文机关并注明成文日期", ok: false, why: "讲话稿不写落款与日期，这是讲话类与书面类的分界。" },
      { text: "以「特此通知」收束全文", ok: false, why: "「特此通知」是通知的结语。" },
      { text: "主送机关写上级机关名称", ok: false, why: "讲话稿没有主送机关，只有称谓。" },
      { text: "标题写成「关于××的通知」", ok: false, why: "文种用错：讲话稿不是通知。" },
    ],
    content: [
      { text: "分析当前形势与任务", ok: true, why: "讲话要先立起背景与判断。" },
      { text: "总结成绩、指出问题", ok: true, why: "有成绩有问题是讲话稿的实感所在。" },
      { text: "提出工作要求与希望", ok: true, why: "讲话稿的落点是要求与动员。" },
      { text: "结尾的动员与号召", ok: true, why: "讲话以鼓舞人心收束。" },
      { text: "发文机关署名与成文日期", ok: false, why: "那是格式要素，且讲话稿本就不写。" },
      { text: "请求上级批准的具体事项", ok: false, why: "向上请求批准用请示。" },
      { text: "会议议定事项的逐条确认", ok: false, why: "议定事项属于纪要。" },
    ],
  },
  {
    id: "proposal",
    name: "建议书",
    direction: "面向单位 / 个人",
    source: "essay-day33",
    formatNote: "建议书四部分：标题、称谓（建议对象）、正文、落款（建议人与日期）。",
    contentNote: "建议书正文＝现状与问题＋分条建议＋建议理由与预期效果；语气商量，仅供对方参考。",
    format: [
      { text: "标题写「关于××的建议」", ok: true, why: "建议书标题点明建议事项。" },
      { text: "称谓写建议对象的名称", ok: true, why: "建议书有明确呈送对象，称谓不能省。" },
      { text: "正文先摆现状问题，再分条提出建议并说明理由", ok: true, why: "有据有议，建议才站得住。" },
      { text: "落款署建议人并注明日期", ok: true, why: "建议书四要素之一，落款不可缺。" },
      { text: "用「必须」「立即整改」等命令口吻提出要求", ok: false, why: "建议书是商量语气，不能越权下命令。" },
      { text: "不写落款，视同公文附件", ok: false, why: "缺落款即格式不全。" },
      { text: "标题写成「关于××的决定」", ok: false, why: "决定是法定公文，个人或单位建议不能用。" },
      { text: "标题只写「建议」二字", ok: false, why: "缺事由，无法判断建议什么。" },
    ],
    content: [
      { text: "现状与存在的问题", ok: true, why: "建议要建立在真实问题之上。" },
      { text: "分条具体的建议事项", ok: true, why: "建议的价值在于具体可操作。" },
      { text: "建议的理由与预期效果", ok: true, why: "说明为什么这样建议、能带来什么。" },
      { text: "对下级机关的命令性要求", ok: false, why: "建议书没有指挥权，只能提建议。" },
      { text: "会议议定事项", ok: false, why: "议定事项是纪要的内容。" },
      { text: "先进事迹与群众评价", ok: false, why: "事迹评价属于推荐材料。" },
      { text: "处罚依据与处理决定", ok: false, why: "处罚决定属于通报。" },
    ],
  },
  {
    id: "short-comment",
    name: "短评",
    direction: "媒体评论",
    source: "essay-day35",
    formatNote: "短评是短文类：标题＋正文，没有称谓、没有落款，篇幅短小。",
    contentNote: "短评正文＝引出话题＋分析评论（明确判断）＋结论或启示，对内在逻辑要求最高。",
    format: [
      { text: "标题点明评论对象或亮出观点", ok: true, why: "短评标题要能立住观点。" },
      { text: "正文先引出话题，再展开分析评论", ok: true, why: "由事及理，是评论的基本路径。" },
      { text: "结尾给出明确判断或结论", ok: true, why: "短评必须表态，不能只述不评。" },
      { text: "全文控制在短小篇幅，不铺成分条公文", ok: true, why: "短评是文章不是公文，忌分条罗列。" },
      { text: "文末署作者单位并注明日期", ok: false, why: "短评一般不落款，这是短文类与书面类的区别。" },
      { text: "开头写主送机关", ok: false, why: "短评没有主送机关。" },
      { text: "分条列出会议议定事项", ok: false, why: "议定事项是纪要的内容，不是评论。" },
      { text: "按「标题—称谓—正文—落款」全格式书写", ok: false, why: "全格式是书面类的要求，短评不适用。" },
    ],
    content: [
      { text: "引出评论对象与现象", ok: true, why: "先立靶子，评论才有对象。" },
      { text: "分析原因或影响，给出明确判断", ok: true, why: "评论的核心是有理有据的判断。" },
      { text: "结尾的结论或启示", ok: true, why: "短评要收在观点上。" },
      { text: "分条部署下一阶段工作任务", ok: false, why: "部署工作属于通知、意见。" },
      { text: "请求上级批准的具体事项", ok: false, why: "短评不是上行文。" },
      { text: "先进事迹的完整叙述", ok: false, why: "通篇叙事就成了报道，不是评论。" },
      { text: "会议议定事项", ok: false, why: "议定事项属于纪要。" },
    ],
  },
  {
    id: "editor-note",
    name: "编者按",
    direction: "推荐 / 引导",
    source: "essay-day35",
    formatNote: "编者按不另拟标题，直接以「编者按：」领起，几句话到一段即可，无称谓、无落款。",
    contentNote: "编者按＝推荐缘由＋值得关注的看点或经验价值＋引导读者思考的角度。",
    format: [
      { text: "直接以「编者按：」领起，不另拟标题", ok: true, why: "编者按的格式特征就是「无标题、有标识」。" },
      { text: "篇幅控制在几句话到一段", ok: true, why: "编者按是画龙点睛，不是完整文章。" },
      { text: "排在所推荐稿件的前面", ok: true, why: "编者按的位置在文前，起引导作用。" },
      { text: "语言简洁明快，与正文衔接自然", ok: true, why: "编者按要能顺畅把读者带进正文。" },
      { text: "另拟标题并在文末落款", ok: false, why: "编者按不另拟标题、不落款。" },
      { text: "写成三五百字的完整评论文章", ok: false, why: "那是短评，篇幅与功能都不同。" },
      { text: "开头写称谓「各位读者：」", ok: false, why: "编者按不写称谓。" },
      { text: "按「标题—主送机关—正文—日期」书写", ok: false, why: "那是法定公文的格式。" },
    ],
    content: [
      { text: "推荐或提示这篇稿件的缘由", ok: true, why: "先说为什么值得一看。" },
      { text: "稿件中值得关注的看点或经验价值", ok: true, why: "点出价值，读者才知道看什么。" },
      { text: "引导读者思考的角度", ok: true, why: "编者按的作用是引导，不是代替阅读。" },
      { text: "完整叙述事件全过程", ok: false, why: "那是报道的职责，编者按只做引导。" },
      { text: "分条部署工作", ok: false, why: "部署工作属于通知、意见。" },
      { text: "请求批准的具体事项", ok: false, why: "编者按不是上行文。" },
      { text: "处罚依据与处理决定", ok: false, why: "处罚决定属于通报。" },
    ],
  },
  {
    id: "briefing",
    name: "简报",
    direction: "内部情况反映",
    source: "essay-day34",
    formatNote: "简报以「关于××的简报」为题，正文分条呈现；一般无称谓、无落款，需要时加编发单位与日期。",
    contentNote: "简报正文＝情况概述＋主要做法＋阶段性成效（可带数据）＋困难与下一步安排。",
    format: [
      { text: "标题写「关于××工作的简报」", ok: true, why: "简报标题点明反映的是哪项工作。" },
      { text: "正文分条呈现情况，语言简练、以事实为主", ok: true, why: "简报求快求实，忌铺陈议论。" },
      { text: "题干只要求「写一份简报供领导参考」时，只写标题与正文", ok: true, why: "供参考的简报不必铺全套格式。" },
      { text: "明确要求「写一期简报」时，加编发单位与编发日期", ok: true, why: "正式编发才需要编发信息。" },
      { text: "文末以「以上请示，请批复」收束", ok: false, why: "简报不向上请示，这是请示的结语。" },
      { text: "标题写成「关于××的通知」", ok: false, why: "文种用错：简报反映情况，不下达任务。" },
      { text: "开头写主送机关并落款署发文机关", ok: false, why: "简报一般无称谓、无落款。" },
      { text: "用大段理论阐述代替事实陈述", ok: false, why: "简报以事实和数据说话。" },
    ],
    content: [
      { text: "工作进展与主要做法", ok: true, why: "简报首先要反映做了什么。" },
      { text: "阶段性成效与关键数据", ok: true, why: "数据是简报最有力的信息。" },
      { text: "存在的困难与下一步安排", ok: true, why: "简报要让人看到问题与走向。" },
      { text: "请求批准的具体事项", ok: false, why: "向上请求批准用请示。" },
      { text: "对下级的处分决定", ok: false, why: "处分决定属于通报。" },
      { text: "大段的理论阐释与政策沿革", ok: false, why: "简报求简，理论铺陈不合体例。" },
      { text: "先进事迹的完整叙述", ok: false, why: "事迹叙述属于推荐材料。" },
    ],
  },
  {
    id: "research",
    name: "调研报告",
    direction: "专题报告",
    source: "essay-day34",
    formatNote: "调研报告以「关于××的调研报告」为题，标题＋正文，一般无称谓、无落款。",
    contentNote: "调研报告正文＝调研背景与方法＋现状与问题＋原因分析＋对策建议，一切分析建立在客观事实之上。",
    format: [
      { text: "标题写「关于××的调研报告」", ok: true, why: "调研报告标题点明调研对象。" },
      { text: "正文按背景、现状、问题、原因、建议的顺序展开", ok: true, why: "这是调研报告的标准结构。" },
      { text: "建议部分分条呈现，可操作可落地", ok: true, why: "调研的价值最终落在建议上。" },
      { text: "标题与正文即可，不铺主送机关与落款", ok: true, why: "调研报告一般不加称谓与落款。" },
      { text: "文末署发文机关并注明成文日期", ok: false, why: "调研报告通常不落款，与法定公文不同。" },
      { text: "正文以「现将有关事项通知如下」开头", ok: false, why: "那是通知的过渡句。" },
      { text: "结语写「特此通告」", ok: false, why: "「特此通告」是通告的结语。" },
      { text: "只写成绩不写问题，避免影响评价", ok: false, why: "调研报告必须客观，回避问题就失去价值。" },
    ],
    content: [
      { text: "调研的背景与方法", ok: true, why: "交代怎么调的，结论才可信。" },
      { text: "现状与存在的突出问题", ok: true, why: "现状与问题是调研的主体。" },
      { text: "原因分析", ok: true, why: "没有问题成因，建议就是拍脑袋。" },
      { text: "对策建议", ok: true, why: "调研报告要落到可执行的建议。" },
      { text: "请求上级批准的具体事项", ok: false, why: "向上请示批准应另行文。" },
      { text: "表彰决定与奖励名单", ok: false, why: "表彰决定属于通报。" },
      { text: "会议议定事项", ok: false, why: "议定事项属于纪要。" },
    ],
  },
  {
    id: "recommend",
    name: "推荐材料",
    direction: "汇报 / 报送",
    source: "essay-day34",
    formatNote: "推荐材料本质是汇报提纲：标题＋正文，用客观事实说话，不追求辞藻。",
    contentNote: "推荐材料正文＝推荐对象基本情况＋先进事迹（具体事例）＋群众评价与社会反响＋推荐理由。",
    format: [
      { text: "标题写「关于推荐××的推荐材料」或「××同志先进事迹材料」", ok: true, why: "标题点明推荐对象与材料性质。" },
      { text: "正文按基本情况、先进事迹、群众评价、推荐理由分层", ok: true, why: "推荐材料是汇报提纲，层次要清楚。" },
      { text: "用具体事例与数据支撑，不空泛夸奖", ok: true, why: "事实是推荐材料的说服力所在。" },
      { text: "语言平实客观，避免抒情与排比堆砌", ok: true, why: "推荐材料属汇报类，忌辞藻取胜。" },
      { text: "以「特此通知」收束并要求各单位执行", ok: false, why: "推荐材料不是通知，不提出执行要求。" },
      { text: "大段写下一步工作部署", ok: false, why: "工作部署不属于推荐材料的内容。" },
      { text: "标题写成「关于××的通报」", ok: false, why: "文种用错：通报是下行文，推荐材料是报送材料。" },
      { text: "按「标题—称谓—正文—落款」全格式书写", ok: false, why: "推荐材料通常是标题＋正文，不加称谓落款。" },
    ],
    content: [
      { text: "推荐对象的基本情况", ok: true, why: "先让人知道推荐的是谁。" },
      { text: "先进事迹：具体事例与关键细节", ok: true, why: "事迹是推荐材料的核心证据。" },
      { text: "群众评价与社会反响", ok: true, why: "第三方评价能增强可信度。" },
      { text: "推荐理由", ok: true, why: "最后要明确说清为什么推荐。" },
      { text: "下一步工作部署与要求", ok: false, why: "部署工作属于通知、意见。" },
      { text: "请求批准的具体事项", ok: false, why: "向上请求批准用请示。" },
      { text: "处罚依据与处理决定", ok: false, why: "处罚决定属于通报。" },
    ],
  },
  {
    id: "minutes",
    name: "会议纪要",
    direction: "内部行文",
    source: "essay-day32",
    formatNote: "纪要＝标题＋正文（会议情况、议定事项），不加主送机关与落款，以「议定事项」为要点。",
    contentNote: "纪要正文＝会议基本情况＋讨论内容要点＋议定事项（谁在什么时限完成什么）。",
    format: [
      { text: "标题写「××会议纪要」或「关于××工作的会议纪要」", ok: true, why: "纪要标题点明会议名称或主题。" },
      { text: "正文先写会议时间、地点、主持人、参加人员", ok: true, why: "会议基本情况是纪要的开头要素。" },
      { text: "分条列出议定事项，明确责任单位与时限", ok: true, why: "议定事项是纪要的核心与执行依据。" },
      { text: "一般不加主送机关与落款，标题＋正文即可", ok: true, why: "纪要是内部行文，格式相对简化。" },
      { text: "按「标题—主送机关—正文—落款—日期」全格式书写", ok: false, why: "全格式是书面类公文的要求。" },
      { text: "以「特此通告」收束", ok: false, why: "「特此通告」是通告的结语。" },
      { text: "通篇记录每位参会者的发言原话", ok: false, why: "纪要不是会议记录，要提炼议定事项。" },
      { text: "结尾写「以上请示，请批复」", ok: false, why: "纪要不需要批复。" },
    ],
    content: [
      { text: "会议的基本情况：时间、地点、参加人员", ok: true, why: "基本情况是纪要成立的前提。" },
      { text: "讨论的主要问题与倾向性意见", ok: true, why: "要点在于形成共识的过程与结论。" },
      { text: "议定事项：谁、在什么时限、完成什么", ok: true, why: "议定事项是纪要最有执行价值的部分。" },
      { text: "先进事迹与群众评价", ok: false, why: "事迹评价属于推荐材料。" },
      { text: "请求上级批准的具体事项", ok: false, why: "向上请示批准应另行文。" },
      { text: "向社会公众发布的公告内容", ok: false, why: "社会公布用通告。" },
      { text: "完整的事件经过叙述", ok: false, why: "事件经过属于通报、报道。" },
    ],
  },
];

export const DOCUMENT_PROFILES: DocumentProfile[] = PROFILES;
export const documentProfileById = new Map(PROFILES.map((profile) => [profile.id, profile]));

/* ------------------------------------------------------------------ *
 * 二、真题式场景（每类文种 2 个，共 30 个；一局抽 8 个互不重复）
 * ------------------------------------------------------------------ */

export const DOCUMENT_SCENARIOS: DocumentScenario[] = [
  { id: "notice-ev", profileId: "notice", task: "××市人民政府办公室拟就电动自行车安全隐患整治向各县（市、区）人民政府发文，部署为期三个月的专项整治", keywords: ["部署专项整治", "向各县（市、区）发文", "为期三个月"] },
  { id: "notice-class", profileId: "notice", task: "××区教育局拟就进一步做好中小学课后服务工作向全区各中小学校发文，明确课时安排与经费保障", keywords: ["进一步做好", "明确课时与经费"] },
  { id: "request-classroom", profileId: "request", task: "××区教育局拟向市教育局申请专项经费，用于建设中小学智慧教室", keywords: ["申请专项经费", "向市教育局"] },
  { id: "request-elderly", profileId: "request", task: "××街道办事处拟向区人民政府申请在辖区增设一处社区养老服务站", keywords: ["增设服务站", "向区人民政府"] },
  { id: "report-environment", profileId: "report", task: "××市生态环境局拟就中央生态环境保护督察反馈问题整改情况向省生态环境厅报送材料", keywords: ["整改情况", "报送省厅"] },
  { id: "report-farmland", profileId: "report", task: "××县农业农村局拟就高标准农田建设情况向市农业农村局汇报", keywords: ["建设情况", "向市局汇报"] },
  { id: "bulletin-hero", profileId: "bulletin", task: "××市人民政府拟对勇救落水群众的市民进行表彰，向各县区、市直各单位发文", keywords: ["表彰先进", "向各县区发文"] },
  { id: "bulletin-accident", profileId: "bulletin", task: "××市应急管理局拟就一起安全生产事故的处理情况向全市各生产经营单位发文", keywords: ["事故处理情况", "引以为戒"] },
  { id: "announcement-road", profileId: "announcement", task: "××市公安局交通警察支队拟就城区道路施工期间的交通管制向社会公布", keywords: ["交通管制", "向社会公布"] },
  { id: "announcement-firework", profileId: "announcement", task: "××市人民政府拟就市区禁止燃放烟花爆竹的有关规定向社会公布", keywords: ["禁止燃放", "有关规定"] },
  { id: "letter-garbage", profileId: "public-letter", task: "××街道拟就生活垃圾分类向辖区居民发出一封信，说明分类要求与投放时间", keywords: ["致居民的一封信", "分类投放"] },
  { id: "letter-festival", profileId: "public-letter", task: "××市文明办拟就文明节俭过节向全体市民发出公开信", keywords: ["致全体市民", "文明过节"] },
  { id: "initiative-food", profileId: "initiative", task: "××市市场监管局拟就制止餐饮浪费向全市餐饮单位和消费者发出倡议", keywords: ["制止餐饮浪费", "发出倡议"] },
  { id: "initiative-reading", profileId: "initiative", task: "××区委宣传部拟就全民阅读向全区干部群众发出倡议", keywords: ["全民阅读", "面向干部群众"] },
  { id: "speech-rural", profileId: "speech", task: "××县县长拟在全县乡村振兴现场推进会上作发言，总结成效并部署下一阶段工作", keywords: ["现场推进会", "总结并部署"] },
  { id: "speech-business", profileId: "speech", task: "××市市场监管局局长拟在全市优化营商环境大会上讲话", keywords: ["大会讲话", "优化营商环境"] },
  { id: "proposal-community", profileId: "proposal", task: "××社区居民拟就老旧小区加装电梯一事向社区居委会提出建议", keywords: ["提出建议", "向社区居委会"] },
  { id: "proposal-campus", profileId: "proposal", task: "××大学学生代表拟就校园共享单车管理向学校后勤部门提出建议", keywords: ["学生代表建议", "校园管理"] },
  { id: "comment-village-ba", profileId: "short-comment", task: "××日报拟就「村BA」走红现象刊发一则短评", keywords: ["短评", "现象评论"] },
  { id: "comment-ai-face", profileId: "short-comment", task: "××新闻网拟就「AI 换脸」乱象刊发一则短评", keywords: ["短评", "乱象评析"] },
  { id: "editor-note-governance", profileId: "editor-note", task: "××市委组织部拟推介一批基层治理创新经验，需要在专栏文章前加一段编者按", keywords: ["专栏推介", "基层治理经验"] },
  { id: "editor-note-reform", profileId: "editor-note", task: "××省发改委拟推介某县「放管服」改革做法，需要在调研稿件前加一段编者按", keywords: ["推介改革做法", "稿件前加按"] },
  { id: "briefing-employment", profileId: "briefing", task: "××市人社局拟就就业帮扶工作进展编发一期简报，供领导参考", keywords: ["供领导参考", "工作进展"] },
  { id: "briefing-project", profileId: "briefing", task: "××县发改局拟就重点项目建设推进情况编发一期简报", keywords: ["重点项目", "推进情况"] },
  { id: "research-elderly", profileId: "research", task: "××市民政局拟就农村养老服务体系建设开展调研并形成调研报告", keywords: ["专题调研", "形成报告"] },
  { id: "research-gig", profileId: "research", task: "××市总工会拟就新就业形态劳动者权益保障情况形成调研报告", keywords: ["权益保障", "调研报告"] },
  { id: "recommend-cadre", profileId: "recommend", task: "××县委组织部拟就一名驻村第一书记的先进事迹形成推荐材料", keywords: ["先进事迹", "推荐材料"] },
  { id: "recommend-team", profileId: "recommend", task: "××市科技局拟就一个科研团队的攻关事迹形成推荐材料，报送省科技厅", keywords: ["攻关事迹", "报送省厅"] },
  { id: "minutes-executive", profileId: "minutes", task: "××市人民政府办公室拟就市政府常务会议形成会议纪要", keywords: ["常务会议", "形成纪要"] },
  { id: "minutes-safety", profileId: "minutes", task: "××区安全生产委员会拟就全区安全生产专题会议形成会议纪要", keywords: ["专题会议", "议定事项"] },
];

export const documentScenarioById = new Map(
  DOCUMENT_SCENARIOS.map((scenario) => [scenario.id, scenario]),
);

/* ------------------------------------------------------------------ *
 * 三、生成：按 seed 确定性抽题（同一 seed 同一局，便于重放与测试）
 * ------------------------------------------------------------------ */

function hashString(text: string): number {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function documentRng(seed: string): Rng {
  let state = hashString(seed) >>> 0;
  const random = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
  return {
    level: 1,
    random,
    integer(min: number, max: number) {
      return min + Math.floor(random() * (max - min + 1));
    },
    pick<T>(values: readonly T[]): T {
      return values[Math.floor(random() * values.length)];
    },
  };
}

function shuffled<T>(items: readonly T[], rng: Rng): T[] {
  const list = [...items];
  for (let index = list.length - 1; index > 0; index -= 1) {
    const target = Math.floor(rng.random() * (index + 1));
    [list[index], list[target]] = [list[target], list[index]];
  }
  return list;
}

function sample<T>(items: readonly T[], count: number, rng: Rng): T[] {
  return shuffled(items, rng).slice(0, count);
}

const LETTERS = ["A", "B", "C", "D", "E", "F"];

function buildExplanation(
  seeds: Array<{ text: string; ok: boolean; why: string }>,
  answerKeys: number[],
) {
  const lines = seeds.map((seed, index) => {
    const mark = seed.ok ? "✔" : "✘";
    return `${LETTERS[index]} ${mark} ${seed.text}\n　　${seed.why}`;
  });
  return `正确答案：${answerKeys.map((key) => LETTERS[key]).join("、")}\n${lines.join("\n")}`;
}

/**
 * 生成一局题（不含 id，由接口按 roundId 编号）。
 * excludeScenarioIds：最近几局已用的场景，保证「跨局不撞题」。
 */
export function buildDocumentQuestions(input: {
  seed: string;
  count?: number;
  excludeScenarioIds?: readonly string[];
}): DocumentDraftQuestion[] {
  const count = Math.min(Math.max(input.count ?? DOCUMENT_ROUND_SIZE, 1), DOCUMENT_SCENARIOS.length);
  const rng = documentRng(input.seed);
  const excluded = new Set(input.excludeScenarioIds ?? []);
  const available = DOCUMENT_SCENARIOS.filter((scenario) => !excluded.has(scenario.id));
  // 剩余场景不足一局时放宽排除（宁可撞题，也不能凑不满一局）
  const pool = available.length >= count ? available : DOCUMENT_SCENARIOS.slice();
  const picked: DocumentScenario[] = [];
  const usedProfiles = new Set<string>();
  for (const scenario of shuffled(pool, rng)) {
    if (picked.length >= count) break;
    // 一局内文种不重复，直到所有文种都用过一遍为止
    if (usedProfiles.has(scenario.profileId) && usedProfiles.size < count) continue;
    picked.push(scenario);
    usedProfiles.add(scenario.profileId);
  }
  return picked.map((scenario, index) => {
    const profile = documentProfileById.get(scenario.profileId) as DocumentProfile;
    // 格式与内容交替，避免连着几题都考同一维度
    const kind: DocumentKind = index % 2 === 0 ? "format" : "content";
    const pool = kind === "format" ? profile.format : profile.content;
    const goodSeeds = pool.filter((seed) => seed.ok);
    const badSeeds = pool.filter((seed) => !seed.ok);
    const correctCount =
      DOCUMENT_MIN_CORRECT +
      Math.floor(rng.random() * (DOCUMENT_MAX_CORRECT - DOCUMENT_MIN_CORRECT + 1));
    const correctCount2 = Math.min(correctCount, goodSeeds.length);
    const wrongCount2 = Math.min(DOCUMENT_OPTIONS - correctCount2, badSeeds.length);
    const chosen = [
      ...sample(goodSeeds, correctCount2, rng),
      ...sample(badSeeds, wrongCount2, rng),
    ];
    const ordered = shuffled(chosen, rng);
    const options = ordered.map((seed) => seed.text);
    const answerKeys = ordered
      .map((seed, optionIndex) => (seed.ok ? optionIndex : -1))
      .filter((optionIndex) => optionIndex >= 0);
    const dimension = kind === "format" ? "格式" : "正文内容";
    const stem = `${scenario.task}。\n判断：这份《${profile.name}》在${dimension}上，应当包含下列哪些要素？（多选，全对才得分）`;
    return {
      scenarioId: scenario.id,
      profileId: profile.id,
      docName: profile.name,
      kind,
      stem,
      keywords: scenario.keywords,
      options,
      answerKeys,
      explanation: buildExplanation(ordered, answerKeys),
    };
  });
}

/* ------------------------------------------------------------------ *
 * 四、判分：全对才得分
 * ------------------------------------------------------------------ */

/** 多选判定：选项集合完全相同才算对（漏选、错选都不算） */
export function isDocumentChoiceCorrect(
  answerKeys: readonly number[],
  selectedKeys: readonly number[],
): boolean {
  const answer = [...new Set(answerKeys)].sort((a, b) => a - b);
  const selected = [...new Set(selectedKeys)].sort((a, b) => a - b);
  return (
    answer.length === selected.length &&
    answer.every((key, index) => key === selected[index])
  );
}

/** 作答合法性：下标都在选项范围内、至少选一项 */
export function documentAnswerIssue(
  questions: ReadonlyArray<Pick<DocumentQuestion, "id" | "options">>,
  answers: readonly DocumentAnswer[],
): string | null {
  const byId = new Map(questions.map((question) => [question.id, question]));
  const seen = new Set<string>();
  for (const answer of answers) {
    const question = byId.get(answer.questionId);
    if (!question) return "提交了不属于本局的题目";
    if (seen.has(answer.questionId)) return "同一道题重复作答";
    seen.add(answer.questionId);
    if (!Array.isArray(answer.keys) || answer.keys.length === 0) return "还有题目未作答";
    for (const key of answer.keys) {
      if (!Number.isInteger(key) || key < 0 || key >= question.options.length)
        return "选项下标越界";
    }
  }
  const missing = questions.filter((question) => !seen.has(question.id));
  if (missing.length > 0) return `还有 ${missing.length} 道题未作答`;
  return null;
}

/** 判分：以服务端存下的题面为准，返回逐题结果（全对才 correct） */
export function gradeDocumentQuestions(
  questions: ReadonlyArray<Pick<DocumentQuestion, "id" | "answerKeys" | "explanation">>,
  answers: readonly DocumentAnswer[],
): DocumentResult {
  const given = new Map(answers.map((answer) => [answer.questionId, answer.keys]));
  const marks: DocumentMark[] = questions.map((question) => {
    const selected = given.get(question.id) ?? [];
    return {
      questionId: question.id,
      correct: isDocumentChoiceCorrect(question.answerKeys, selected),
      answerKeys: [...question.answerKeys],
      selectedKeys: [...selected],
      explanation: question.explanation,
    };
  });
  return {
    correct: marks.filter((mark) => mark.correct).length,
    total: marks.length,
    marks,
  };
}

/** 局末评语（全对才得分，按答对题数给一句反馈） */
export function documentRoundComment(correct: number, total: number): string {
  if (total <= 0) return "本局没有题目";
  const rate = correct / total;
  if (rate === 1) return "八题全对：格式与内容的边界已经清楚了，去写一篇完整公文试试。";
  if (rate >= 0.75) return "只差一两处：多半是相邻文种的写法混了，回看错题的逐项解析。";
  if (rate >= 0.5) return "一半上下：先把「讲话稿不落款、通告不写主送、报告不夹请示」这三条钉死。";
  return "先别急着多刷：回到 Day 19 的格式四类和 Day 30 的通用五要素，把骨架搭起来。";
}
