"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

/**
 * UI copy owned by the frontend. Questions, report advice, product names and
 * AI replies come from the backend in Chinese and are not translated here.
 * The Chinese strings are the canonical copy that tests and scripts rely on.
 */
export type Locale = "zh" | "en";

const zh = {
  langLabel: "语言",
  demoBadge: "消费者体验 Demo",
  aboutDemo: "关于演示",
  backendNote: "题目、报告建议、商品名和 AI 回复目前只有中文。",
  // Home
  homeTitle1: "从你的日常，",
  homeTitle2: "开始了解营养。",
  homeLead: "回答一些关于饮食、作息和目标的问题，ABL 会为你装配一份每日营养包，并告诉你每一样为什么在里面。",
  packTitle: "你的每日营养包",
  packEmpty: "还没有内容，答完问题后为你装配。",
  slotBasic: "基础营养",
  slotGoal: "按目标补充",
  slotDiet: "按饮食补充",
  slotNone: "也可能不需要",
  startGuided: "和 Advisor 聊聊",
  startStandard: "一题一题填问卷",
  continueLast: "继续上次评估",
  homeFine: "大约 5 分钟，答案随时可以修改。商品和价格为演示数据，不构成服用建议。",
  // Workspace bar
  home: "首页",
  titleChat: "引导对话",
  titleQuiz: "标准问卷",
  titleReport: "营养报告",
  titleCheckout: "确认营养包",
  titleEdit: "修改信息",
  switchToQuiz: "使用标准测评",
  switchToChat: "切换到引导对话",
  report: "个人营养报告",
  myInfo: "我的信息",
  more: "更多操作",
  closeInfo: "关闭我的信息",
  editInfo: "修改我的信息",
  noAnswers: "还没有记录的回答。",
  // Pack progress
  packCollecting: "正在收集装配需要的信息",
  primaryCount: "首要信息 {a} / {b}",
  moreCount: "继续完善 · 已答 {a} / {b} 项",
  intakeReady: "首要信息已经齐了，可以先生成你的初版营养包。",
  intakeMore: "初版营养包已经生成，可以随时查看。",
  freePlaceholder: "问问方案，或者说说预算、正在吃的补剂…",
  askingNow: "这一轮想了解：",
  addProducts: "添加商品",
  addProductsHint: "从演示商品里自己加几样，价格为模拟数据。",
  addToCart: "加入",
  addBlockedTaken: "你已在吃这款，不用重复加",
  addBlockedOverlapTaken: "和你在吃的{name}成分重复",
  cartProductUnavailable: "无法核对商品成分，请刷新报告。",
  addBlockedOverlapPack: "和营养包里的{name}成分重复",
  addedByYou: "你自己加入的",
  removeItem: "移除",
  quantity: "数量",
  quantityLess: "减少",
  roundChecklist: "这一轮想了解的",
  notedCount: "已记下 {n} 项",
  stillMissing: "这一轮还差",
  backToQuestions: "回到刚才的问题：",
  addToAnswer: "点一下补充到输入框",
  declineQuestion: "不想回答，跳过这题",
  formCheckpointTitle: "关键信息已经齐了",
  formCheckpointText: "可以先生成初版营养包；想让方案更贴合你，也可以挑一个方向补充几题。",
  formCheckpointHasPack: "营养包已经生成。想让方案更贴合你，可以挑一个方向补充几题。",
  formTopicsLead: "想补充哪个方向？",
  formTopicLeft: "还有 {n} 题",
  formEverything: "继续答完整问卷（还有 {n} 题）",
  toConfirm: "待确认",
  quantityMore: "增加",
  budgetSlider: "每月预算",
  budgetUnlimited: "不限",
  budgetCurrent: "当前营养包约 {m} / 月",
  budgetOver: "超出预算，重新配置会去掉一部分商品。",
  budgetApply: "按这个预算重新配置",
  precisionEstimated: "估算",
  precisionBasic: "初版",
  precisionRefined: "更准",
  refineMore: "补充 {n} 项",
  scoreBasic: "初版 · 补充信息后更准",
  scoreRefined: "已根据补充信息更新",
  radarLabel: "五项生活习惯演示分",
  howToAnswer: "不知道怎么答？看看选项",
  hideOptions: "收起选项",
  undo: "撤销",
  updated: "已更新：",
  newAssessment: "是另一位用户，开始新的评估",
  useAllNew: "就是我，改成这次说的",
  keepAllOld: "就是我，保留原来的信息",
  replyStyle: "回复",
  rebuildPack: "更新我的营养包",
  intakeRebuild: "信息有更新，可以更新你的营养包。",
  noted: "好的，记下了。",
  notedNone: "好的，这几项都记为没有。",
  changeTopic: "换个方向",
  topicDone: "这个方向聊完了，谢谢！还可以再选一个：",
  generatePack: "生成我的营养包",
  noneOfThese: "以上都没有",
  alsoMention: "也可以顺便说说：",
  retryTag: "再确认",
  intakePlaceholder: "可以一句话回答上面几项…",
  openingPlaceholder: "比如：我28岁女生，165cm，想改善睡眠，平时吃得比较清淡…",
  openingGreeting: "你好，我是 ABL Advisor。先用一两句话介绍一下自己吧，比如年龄、平时怎么吃、最想改善什么。说得越多，后面要问的就越少。",
  showHint: "看看可以怎么回答",
  hideHint: "收起回答提示",
  conflictIntro: "这次说的和之前记录的不一样，请逐项选择以哪个为准：",
  conflictNew: "用新的：",
  conflictOld: "保留：",
  conflictConfirm: "确认",
  stagesLabel: "测评阶段",
  progressLabel: "问卷完成进度",
  doneCount: "已完成 {a} / {b} 项",
  packReady: "信息已收集完整，可以装配了。",
  openPack: "查看你的营养包",
  barPack: "营养包",
  barPackCount: "营养包，{n} 件商品",
  partsDone: "/ {total} 部分已完成",
  stageAnswered: "已答 {a} / {b} 题",
  stageCurrent: "正在了解",
  packProgressNote: "答完全部问题后，营养包里会出现为你选的商品和理由。也可能结论是暂时不需要添加。",
  // Report
  reportTitle: "你的个人营养报告",
  reportLead: "先从日常的小改变开始。下面是根据你 {n} 个回答整理的生活节奏，以及为你装配的模拟营养包。",
  chatAdvisor: "和 Advisor 聊聊",
  saveReport: "保存本次报告",
  rhythmTitle: "你的生活节奏",
  rhythmNote: "{n} 项等权的演示分，不是健康诊断",
  scoreLabel: "生活习惯演示分",
  notFilled: "尚未填写",
  bmiNote: "体重（kg）÷ 身高（m）的平方，只呈现数值，不作个人健康判断。",
  bmiMissing: "尚未记录身高或体重，暂不计算。",
  howScored: "这些分数如何计算？",
  scoreMethod: "使用 ABL 自定义演示映射，与 Lemonbox 的内部算法无关。分数不参与补剂选择；不包含体质评分、缺乏诊断或疾病概率。",
  fillMore: "补充问卷信息",
  goalsTitle: "这次关注",
  primary: "首要",
  noGoals: "尚未选择目标。",
  goalsNote: "目标用来组织这份报告，不代表每个目标都需要添加补剂。",
  goalAnswers: "回顾目标相关的回答（{n}）",
  tasksTitle: "今天可以做的小事",
  concernsTitle: "值得留意",
  concernsEmpty: "当前回答未触发额外提示；这不代表已排除健康问题。",
  remindersTitle: "特殊提醒",
  remindersEmpty: "当前已记录的信息没有触发额外提醒。实际用药或补剂变化时，请更新资料。",
  dietTitle: "饮食建议",
  routineTitle: "运动与作息",
  basis: "依据：{s}",
  profileDetails: "查看本次个人资料",
  editProfile: "修改资料",
  libraryTitle: "认识不同的补剂类型",
  libraryCount: "{n} 种参考类型",
  libraryLead: "以下是研究中记录的品类展示，不是为你推荐的购物清单。真实商品、价格、用量和适用规则待公司资料审核后接入。",
  libraryAll: "全部",
  referenceOnly: "参考资料，未加入方案",
  reportEndnote: "本报告用于产品体验演示。商品与配置规则为模拟资料，生活习惯分未经临床验证；不构成诊断、治疗或实际服用建议。",
  // Pack cart
  cartCount: "{n} 种商品，{d} 天的量",
  demoData: "模拟数据",
  perDay: "每日 {u} {unit}",
  skip: "本次不购买",
  putBack: "放回营养包",
  skipNote: "“本次不购买”只影响这次的订单，推荐方案本身不变，随时可以放回来。",
  cycle: "订购周期",
  days: "{d} 天",
  subtotal: "商品小计",
  shipping: "配送",
  shippingDemo: "演示中不计算",
  total: "合计",
  checkout: "去结算（演示）",
  cartEmpty: "营养包是空的，放回一件再结算",
  planDetails: "成分、数量依据与导出",
  budget: "按预算重新配置",
  tuneTitle: "定制你的营养包",
  nextTitle: "接下来想做什么？",
  nextScore: "解释我的评分",
  nextScorePrompt: "我的生活习惯演示分是怎么算的？哪一项最低，怎么提高？",
  nextWhy: "为什么推荐这些",
  nextWhyPrompt: "为什么给我推荐这几样？依据是什么？",
  nextBudget: "按预算调整",
  nextBudgetPrompt: "我想按预算调整营养包，可以怎么做？",
  nextDaily: "每日用量（演示）",
  nextDailyPrompt: "营养包里这几样每天各吃多少？（演示用量）",
  tuneLead: "补上你已经在吃的补剂，右边的营养包会随之更新。",
  labelCta: "拍标签",
  labelCtaHint: "拍下在吃的补剂，重复的会去掉",
  wearableCta: "接设备",
  wearableCtaHint: "连接手表或指环，看看你的生活画像",
  labelRemoved: "你已在吃，已去掉",
  labelSaving: "比之前少 {price} / 30 天",
  labelSwapped: "新换上：{names}",
  noPackYet: "方案尚未生成",
  reviewHold: "暂缓自动配置",
  noPackText: "补齐必要资料并完成范围检查后，再生成模拟组合。",
  reviewText: "当前情况超出本 Demo 自动配置支持范围。报告仍可查看；实际补充方案需要专业人士确认。",
  generate: "生成模拟组合",
  continueAssessment: "继续完成评估",
  emptyPlanTitle: "这一次，可以不添加。",
  emptyPlanText: "根据当前演示规则，没有需要加入的新增模拟补充剂。",
  cartBar: "{n} 件 · {price} / {d} 天",
  viewPack: "查看营养包",
  closePack: "关闭营养包",
  // Checkout
  checkoutTitle: "确认你的营养包",
  checkoutLead: "这是产品演示，不会生成订单，也不会收取任何费用。",
  checkoutUnits: "每日 {u} {unit}，共 {t} {unit}",
  realNextTitle: "如果这是真实下单",
  realNext: "这里会填写收货地址并付款，营养包按天分装后寄出。演示版不收集地址和支付信息。",
  finishDemo: "完成演示",
  backToPack: "返回修改营养包",
  checkoutNothing: "营养包里没有要购买的商品。",
};

type Key = keyof typeof zh;

const en: Record<Key, string> = {
  langLabel: "Language",
  demoBadge: "Consumer demo",
  aboutDemo: "About this demo",
  backendNote: "Questions, report advice, product names and AI replies are in Chinese for now.",
  homeTitle1: "Start with your everyday,",
  homeTitle2: "then understand nutrition.",
  homeLead: "Answer a few questions about what you eat, how you sleep and what you'd like to change. ABL assembles a daily pack and tells you why each item is in it.",
  packTitle: "Your daily pack",
  packEmpty: "Empty for now. It fills in once you've answered.",
  slotBasic: "Foundation",
  slotGoal: "For your goals",
  slotDiet: "For your diet",
  slotNone: "Or nothing extra",
  startGuided: "Talk with Advisor",
  startStandard: "Answer one by one",
  continueLast: "Continue where you left off",
  homeFine: "About 5 minutes, and you can change any answer. Products and prices are demo data, not dosing advice.",
  home: "Home",
  titleChat: "Advisor chat",
  titleQuiz: "Questionnaire",
  titleReport: "Your report",
  titleCheckout: "Review your pack",
  titleEdit: "Edit details",
  switchToQuiz: "Use the questionnaire",
  switchToChat: "Switch to Advisor chat",
  report: "Your report",
  myInfo: "My info",
  more: "More",
  closeInfo: "Close my info",
  editInfo: "Edit my info",
  noAnswers: "No answers yet.",
  packCollecting: "Collecting what's needed to build it",
  primaryCount: "Key info {a} / {b}",
  moreCount: "Refining · {a} of {b} answered",
  intakeReady: "That's all the key information. You can build your first pack now.",
  intakeMore: "Your first pack is ready. Open it any time.",
  freePlaceholder: "Ask about your plan, or tell me your budget or current supplements…",
  askingNow: "This round:",
  addProducts: "Add products",
  addProductsHint: "Add a few demo products yourself. Prices are demo data.",
  addToCart: "Add",
  addBlockedTaken: "You already take this",
  addBlockedOverlapTaken: "Same ingredient as {name}, which you take",
  cartProductUnavailable: "Refresh the report to check this product’s ingredients.",
  addBlockedOverlapPack: "Same ingredient as {name} in your pack",
  addedByYou: "Added by you",
  removeItem: "Remove",
  quantity: "Quantity",
  quantityLess: "Fewer",
  roundChecklist: "What this round asks",
  notedCount: "{n} things noted",
  stillMissing: "Still to answer",
  backToQuestions: "Back to where we were: ",
  addToAnswer: "Add to your message",
  declineQuestion: "Rather not say, skip",
  formCheckpointTitle: "The key details are in",
  formCheckpointText: "You can build your first pack now, or add a few answers on one topic to fit it better.",
  formCheckpointHasPack: "Your pack is ready. Add a few answers on one topic to fit it better.",
  formTopicsLead: "Which topic would you like to add?",
  formTopicLeft: "{n} left",
  formEverything: "Keep going with the full questionnaire ({n} left)",
  toConfirm: "to confirm",
  quantityMore: "More",
  budgetSlider: "Monthly budget",
  budgetUnlimited: "No limit",
  budgetCurrent: "Current pack about {m} / month",
  budgetOver: "Over budget: re-planning will drop some items.",
  budgetApply: "Re-plan for this budget",
  precisionEstimated: "Estimated",
  precisionBasic: "First pass",
  precisionRefined: "Refined",
  refineMore: "Add {n} more",
  scoreBasic: "First pass · more detail makes it sharper",
  scoreRefined: "Updated with your extra details",
  radarLabel: "Five habit demo scores",
  howToAnswer: "Not sure how to answer? See the options",
  hideOptions: "Hide options",
  undo: "Undo",
  updated: "Updated: ",
  newAssessment: "Someone else: start a new assessment",
  useAllNew: "It's me: use what I just said",
  keepAllOld: "It's me: keep what was saved",
  replyStyle: "Replies",
  rebuildPack: "Update my pack",
  intakeRebuild: "Your details changed. You can update your pack.",
  noted: "Got it, noted.",
  notedNone: "Got it, none of these.",
  changeTopic: "Pick another topic",
  topicDone: "That topic is done, thanks! Pick another one:",
  generatePack: "Build my pack",
  noneOfThese: "None of these",
  alsoMention: "You can also mention: ",
  retryTag: "Again",
  intakePlaceholder: "Answer the items above in one go…",
  openingPlaceholder: "For example: I'm 28, female, 165 cm, I'd like to sleep better…",
  openingGreeting: "Hi, I'm ABL Advisor. Tell me a little about yourself: your age, how you usually eat, and what you'd most like to improve. The more you share, the fewer questions I'll ask.",
  showHint: "See how you could answer",
  hideHint: "Hide answer hints",
  conflictIntro: "This differs from what you told me before. Pick which to keep for each item:",
  conflictNew: "Use new: ",
  conflictOld: "Keep: ",
  conflictConfirm: "Confirm",
  stagesLabel: "Stages",
  progressLabel: "Questionnaire progress",
  doneCount: "{a} of {b} answered",
  packReady: "Everything's collected. Ready to assemble.",
  openPack: "See your daily pack",
  barPack: "Pack",
  barPackCount: "Daily pack, {n} items",
  partsDone: "/ {total} parts done",
  stageAnswered: "{a} of {b} answered",
  stageCurrent: "In progress",
  packProgressNote: "Once every question is answered, the pack shows what was chosen for you and why. It may also conclude you need nothing extra.",
  reportTitle: "Your nutrition report",
  reportLead: "Start with small everyday changes. Here's your routine, based on {n} answers, and the demo pack assembled for you.",
  chatAdvisor: "Ask Advisor",
  saveReport: "Save report",
  rhythmTitle: "Your routine",
  rhythmNote: "A demo score with {n} equal parts. Not a health assessment.",
  scoreLabel: "Lifestyle demo score",
  notFilled: "Not answered",
  bmiNote: "Weight (kg) ÷ height (m)², shown as a number only, not a health judgment.",
  bmiMissing: "Height or weight not recorded yet.",
  howScored: "How these scores work",
  scoreMethod: "ABL's own demo mapping, unrelated to any merchant's algorithm. Scores don't affect supplement selection and aren't a deficiency or disease assessment.",
  fillMore: "Answer more questions",
  goalsTitle: "This time you're focusing on",
  primary: "Main",
  noGoals: "No goals chosen yet.",
  goalsNote: "Goals organize this report. They don't mean each goal needs a supplement.",
  goalAnswers: "Answers about your goals ({n})",
  tasksTitle: "Small things to try today",
  concernsTitle: "Worth noticing",
  concernsEmpty: "Nothing extra came up. That doesn't rule out health issues.",
  remindersTitle: "Reminders",
  remindersEmpty: "No extra reminders. Update your details if your medication or supplements change.",
  dietTitle: "At the table",
  routineTitle: "Movement and sleep",
  basis: "Based on: {s}",
  profileDetails: "View the details you gave",
  editProfile: "Edit details",
  libraryTitle: "Supplement types",
  libraryCount: "{n} types",
  libraryLead: "Categories recorded in our research, not a shopping list for you. Real products, prices and rules come after company review.",
  libraryAll: "All",
  referenceOnly: "Reference only",
  reportEndnote: "This report is a product demo. Products and rules are simulated and the lifestyle score isn't clinically validated. It isn't a diagnosis, treatment or dosing advice.",
  cartCount: "{n} items, {d}-day supply",
  demoData: "Demo data",
  perDay: "{u} {unit} a day",
  skip: "Skip this time",
  putBack: "Put back",
  skipNote: "Skipping only changes this order. Your recommendation stays the same, and you can put items back any time.",
  cycle: "Supply",
  days: "{d} days",
  subtotal: "Subtotal",
  shipping: "Shipping",
  shippingDemo: "Not calculated in the demo",
  total: "Total",
  checkout: "Check out (demo)",
  cartEmpty: "Your pack is empty. Put an item back to check out.",
  planDetails: "Ingredients, quantities and export",
  budget: "Adjust to a budget",
  tuneTitle: "Tune your pack",
  nextTitle: "What would you like to do next?",
  nextScore: "Explain my score",
  nextScorePrompt: "How is my lifestyle demo score worked out? Which part is lowest, and how can I raise it?",
  nextWhy: "Why these products",
  nextWhyPrompt: "Why did you pick these products for me? What is it based on?",
  nextBudget: "Fit a budget",
  nextBudgetPrompt: "I'd like to fit my pack to a budget. How can I do that?",
  nextDaily: "Daily amounts (demo)",
  nextDailyPrompt: "How much of each item is in my daily pack? (demo amounts)",
  tuneLead: "Add what you already take. The pack on the right updates to match.",
  labelCta: "Scan a label",
  labelCtaHint: "Scan what you already take and we'll drop repeats",
  wearableCta: "Connect a device",
  wearableCtaHint: "Connect a watch or ring to see your lifestyle portrait",
  labelRemoved: "You already take this, so it's removed",
  labelSaving: "{price} less per 30 days",
  labelSwapped: "Added instead: {names}",
  noPackYet: "No plan yet",
  reviewHold: "Automatic plan paused",
  noPackText: "Finish the required questions and checks, then generate a demo pack.",
  reviewText: "Your situation is outside what this demo configures automatically. You can still read the report; a real plan needs a professional.",
  generate: "Generate demo pack",
  continueAssessment: "Finish the assessment",
  emptyPlanTitle: "Nothing to add this time.",
  emptyPlanText: "Under the current demo rules, no new supplement is needed.",
  cartBar: "{n} items · {price} / {d} days",
  viewPack: "View pack",
  closePack: "Close pack",
  checkoutTitle: "Review your pack",
  checkoutLead: "This is a product demo. No order is placed and nothing is charged.",
  checkoutUnits: "{u} {unit} a day, {t} in total",
  realNextTitle: "In the real product",
  realNext: "You'd add a delivery address and pay here, and the pack would ship in daily sachets. The demo doesn't collect addresses or payment details.",
  finishDemo: "Finish the demo",
  backToPack: "Back to my pack",
  checkoutNothing: "There's nothing to buy in your pack.",
};

const dictionaries: Record<Locale, Record<Key, string>> = { zh, en };
const unitNames = {
  zh: { capsule: "粒", tablet: "片", sachet: "袋" },
  en: { capsule: "capsule", tablet: "tablet", sachet: "sachet" },
};

/** A value may differ by language (a unit name, for example). */
export type Vars = Record<string, string | number | ((locale: Locale) => string | number)>;
export type Translate = (key: Key, vars?: Vars) => string;
/** Visible copy that keeps the same box in both languages (see `s` below). */
export type StableTranslate = (key: Key, vars?: Vars) => ReactNode;
type LocaleValue = { locale: Locale; setLocale: (locale: Locale) => void; t: Translate; s: StableTranslate; unit: (form: "capsule" | "tablet" | "sachet", count: number) => string };

const langTag: Record<Locale, string> = { zh: "zh-CN", en: "en" };

function format(locale: Locale, key: Key, vars?: Vars) {
  const text = dictionaries[locale][key] ?? zh[key];
  return vars ? text.replace(/\{(\w+)\}/g, (_, name: string) => {
    const value = vars[name];
    return String(typeof value === "function" ? value(locale) : value ?? "");
  }) : text;
}

/** Unit name for a daily amount, in a given language. */
export function unitIn(locale: Locale, form: "capsule" | "tablet" | "sachet", count: number) {
  return locale === "en" && count !== 1 ? `${unitNames.en[form]}s` : unitNames[locale][form];
}

function build(locale: Locale, setLocale: (locale: Locale) => void): LocaleValue {
  const other: Locale = locale === "zh" ? "en" : "zh";
  return {
    locale, setLocale,
    // Plain string: attributes (aria-label, placeholder) and code.
    t: (key, vars) => format(locale, key, vars),
    // Rendered copy: the other language sits invisibly in the same grid cell,
    // so every label and paragraph is sized for the longer of the two and
    // switching languages never moves or stretches the layout.
    s: (key, vars) => {
      const shown = format(locale, key, vars);
      const hidden = format(other, key, vars);
      if (shown === hidden) return shown;
      return <bdi className="i18n"><bdi>{shown}</bdi><bdi className="i18n-off" lang={langTag[other]} aria-hidden="true">{hidden}</bdi></bdi>;
    },
    unit: (form, count) => unitIn(locale, form, count),
  };
}

// Without a provider (unit tests, isolated components) the copy stays Chinese.
const LocaleContext = createContext<LocaleValue>(build("zh", () => undefined));

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>("zh");
  useEffect(() => {
    try { const saved = localStorage.getItem("abl-locale"); if (saved === "en" || saved === "zh") setLocaleState(saved); } catch { /* Preference is optional. */ }
  }, []);
  useEffect(() => { document.documentElement.lang = locale === "en" ? "en" : "zh-CN"; }, [locale]);
  function setLocale(next: Locale) {
    setLocaleState(next);
    try { localStorage.setItem("abl-locale", next); } catch { /* Preference is optional. */ }
  }
  return <LocaleContext.Provider value={build(locale, setLocale)}>{children}</LocaleContext.Provider>;
}

export function useLocale() { return useContext(LocaleContext); }

/**
 * Two equal-width buttons. Entering English shows a short note, floating
 * under the switch so it never pushes the page, that backend content
 * (questions, advice, product names, AI replies) is still Chinese.
 */
export function LanguageSwitch({ className = "" }: { className?: string }) {
  const { locale, setLocale, t } = useLocale();
  const [note, setNote] = useState(false);
  useEffect(() => {
    if (locale !== "en") { setNote(false); return; }
    setNote(true);
    const timer = window.setTimeout(() => setNote(false), 6000);
    return () => window.clearTimeout(timer);
  }, [locale]);
  return <div className={`lang-switch ${className}`} role="group" aria-label={t("langLabel")}>
    <button type="button" lang="zh-CN" aria-pressed={locale === "zh"} onClick={() => setLocale("zh")}>中文</button>
    <button type="button" lang="en" aria-pressed={locale === "en"} onClick={() => setLocale("en")}>EN</button>
    {note && <p className="lang-note" role="status" lang="en" onClick={() => setNote(false)}>{t("backendNote")}</p>}
  </div>;
}
