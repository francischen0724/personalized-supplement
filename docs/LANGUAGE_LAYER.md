# 阶段 3：语言理解层

2026-11-04 当前单位处理（`advisor-intent-v1.6`）：身高数字的存储单位仍是 cm、精度仍是 0.1cm。语言解析允许明确的等价单位换算，例如 `6'1`、`6’1`、`6′1″`、`6 feet 1 inch`、`6英尺1英寸` → 185.4，`1.85米` → 185；保留原文 quote。换算由语言解析执行，再走原服务端类型、范围、精度和事务校验，不新增通用解析器或放宽验证。裸数字可沿用题目单位；`6.1` 或未说明单位的“六尺左右”继续澄清，不能猜成英尺英寸。询问换算、假设场景不是个人身高提交。数值保存后回复实际保存值，便于用户检查。

`advisor-answer-v1.3` 同步说明聊天可记录明确资料，避免把只读回答层的限制误说成整个聊天不能保存。修改普通信息后，前端重新展示当前未答题与选项，刷新及继续作答保留这个顺序。真实评估命令为 `python -m qa.evaluate_height --provider openai --model gpt-6-luna --report <新的报告路径>`；它使用独立 SQLite 虚构会话，不属于离线 pytest。13 条样例通过不能解释为一般语义准确率；证据见 [交付说明](STANDARD_QUESTIONNAIRE_REPORT.md)。下方 v1.5 接受策略继续有效。

2026-11-17 分组引导更新（用户确认"普通信息直接更新，并允许撤销"）：在分组引导（`wellness_batch`）中，用户重新说出的普通信息（年龄 18 岁及以上、身高、体重、饮食、作息、运动、目标等）不论有没有"其实 / 改成"都直接更新，回复写明改了什么，并提供一次性撤销（`POST /advisor/undo`，只对最新一条回复有效）。仍需选择的情况：用药、过敏、健康状况、孕期 / 备孕等安全信息（含派生字段）的变化；涉及未满 18 岁的年龄；一句话里年龄、性别、身高、体重中 3 项以上同时变化（像是另一位用户，同时提供"开始新的评估"）。两道题之间的矛盾仍不保存。孕期 / 哺乳期跟随同一条消息里说的性别：男性且未回答时记为"不适用"，从男性改成其他时"不适用"回到未知并重新询问（可随性别修改一起撤销）。目标采用严格判定：只有用户表达想改善 / 关注的方向才记为目标。详见 `docs/GROUPED_INTAKE.md`。

2026-11-04 当前策略（`advisor-intent-v1.5`）：AI 使用连续对话，标准问卷使用四阶段单题页面，两者共用题库与分支。明确的普通纠正，例如“我其实28岁了”“刚才饮食选错了，我什么都吃”，由 `EDIT_ANSWER` 指向已保存且仍适用的题目；服务器校验目标、值、原文引用、画像版本和问卷修订后，调用原有回答事务直接保存，追加前后值及证据，回复变更并回到未答题。相同值不重复写入，修改目标后重新计算适用追问。

隐含冲突、核心或派生安全字段变化、前后任一年龄小于18岁的纠正仍需选择；预算修改仍需确认。目标或答案含糊时继续澄清，不宣称已经保存。此授权只适用于 conversation 问卷路径，默认 review 和 `/extract-profile` 的提案确认规则不变。结构与引用校验不能保证模型语义准确，真实质量仍需单独评估。

失败恢复：聊天输入框保持可用；重新说明时先显式放弃旧失败输入，再以最新版本处理新输入。放弃失败则不继续提交；新输入失败仍不改画像。重试同一句话更新原气泡，不重复追加；不同说法作为真实新消息保留，服务端调用和审计记录不去重删除。AI 界面仅保留统一“我的信息”，标准问卷的上一题继续保留。验收见 [交付说明](STANDARD_QUESTIONNAIRE_REPORT.md)。下方 v1.3 及更早日期条目是历史记录。

2026-11-04 当前增量：两种评估入口共用四阶段标准问卷。`/advisor` 可携带 `wellness_question_id` 和 `base_wellness_revision`，`advisor-intent-v1.3` 仅解析服务端提供的当前适用题，返回 `wellness_answer`（question_id/status/value/quote）；该模式不允许同时输出核心画像字段。服务器验证题目、修订号、类型、范围、选项、互斥及原文引用后，调用标准问卷共用的事务写入。明确新回答直接接受，含糊回答保持未答，已知答案冲突保存为待选择候选；确认走原 `/wellness/answers`，保留原答走 `/advisor/dismiss`。修改纯报告字段不使已有有效补剂组合失效，核心变化沿用原失效规则。

`advisor-answer-v1.2` 获得当前题文本、选项、单位与阶段以解释题意；仍为只读流式输出。模型不预测后续题目；每次回答后，后端按共享适用条件重算题目列表。第一版仅记录当前题答案，提前说出的其他内容不当作后续题已答，页面明确说明这个边界。未携带 wellness 上下文的报告后聊天、资料更新、预算确认和原 `/extract-profile` 继续保留。没有 RAG、新推荐规则或 SQL 迁移。后续日期更早的条目是历史记录。

2026-11-03 最新交互覆盖：引导入口发送 `/advisor` 的 `interaction_mode=conversation`。模型仍只输出未确认候选；服务器接受校验通过的明确新陈述，有歧义则继续追问，已知事实冲突及预算仍需选择确认。原 `/extract-profile` 与默认 review 行为保留。`advisor-answer-v1.1` 同步说明该交互与药名录入能力，仍只读且不做营养决策。详见 [Persona 式引导](PERSONA_INTAKE.md)。以下“资料全部先确认”是早期版本边界。

2026-11-03 当前增量：`advisor-intent-v1.2` 只做受约束路由与候选；`advisor-answer-v1` 增加独立、只读的自然回答。问题先识别意图，再通过 Responses 真正流式输出；资料与预算修改继续确认。回答上下文仅包含已确认资料、当前有效方案的精简内容及有长度上限的近期真实问答，历史不能自行进入画像。模型仍为 `gpt-6-luna`，无 RAG、无新增专业规则。输入披露、恢复边界、真实 token 用量和验证证据见 [当前交互](GUIDED_ONBOARDING.md)；下列版本记录为历史。

2026-11-03 后续调整：默认真实模型为 `gpt-6-luna`，额外推理关闭。Advisor prompt v1.1 增加极端口语与“没有孩子”的澄清边界。真实对照、原 12 样本复测、价格及延迟详见 [Chatbox 与模型调整](ADVISOR_CHATBOX_AND_MODEL.md)；下面历史 mini 结果保留。

2026-11-03 新增受限 `/advisor`，原 `/extract-profile` 保留。一次结构化调用识别个人资料、方案解释或预算；资料仍走原 Proposal / 冲突确认，预算另经显式确认调用原优化器。`advisor-intent-v1.0` 基于原提取规范，上下文可额外包含当前有效的上一条服务端回复用于预算澄清。新入口的预留、失效绑定、恢复和真实调用证据见 [自由描述闭环](ADVISOR_CONVERSATION.md)。以下原入口及历史质量记录继续有效。

M3（2026-10-30）保持本层职责和 prompt v1.2。额外显式调用一次真实 OpenAI，虚构 MOCK_04 严格匹配，并通过确认→每日方案→预算→画像修改→重放验证；详见 M3_VALIDATION.md。默认仍为 Mock，下面历史多样例差异未被单例集成结果替代。

实现位于 `backend/app/language/`，公开入口为 `POST /api/sessions/{id}/extract-profile`。语言层只产生候选，不能写已确认事实、切换 READY 或推荐商品。

## 输入与契约

```mermaid
flowchart LR
  T[用户自由描述] --> R[预留请求 ID / 暂停生成]
  R --> P[Mock 或 OpenAI；数据库事务外调用]
  P --> V[字段、类型、范围、原文引用验证]
  V -->|有效| C[待确认候选 / 新旧事实差异]
  C --> H[用户确认、编辑、保留旧值或拒绝]
  H --> S[原有 Profile Service / Controller]
  V -->|失败、过期、未知输入| F[保留画像 / 结构化输入或明确放弃]
  F --> S
```

Provider 返回 `Extraction.fields[]`，每项只有 `field_id / status / value / quote`。所有属性必填；未提及的字段省略。`quote` 必须是本次用户文本的原文子串。字段状态为 known / unknown / ambiguous / conflicted；后三者必须 value=null。

服务器拒绝额外属性、重复 JSON 键、重复字段、未注册字段、错误类型、非法选项、越界值、无效引用和内部不一致的目标。任一项错误使整份输出回退，不部分提交。服务器生成 evidence ID、timestamp、来源、版本以及 confirmed=false。

模型仍可能提供“结构合法但理解错误”的候选；原文子串也不能证明语义正确。因此候选必须由用户核对，不使用模型自报置信度放行。多个目标未明确优先时，不应猜测首要目标；含糊频率不换算成确定频率；安全信息没有提及就不提取。

`question_instance_id` 可选。仅当请求显式携带当前问题实例 ID 时，模型才获得该问题的文本与选项，用于解释“没有”等短答。ID 过期返回 409；普通自由描述不自动绑定当前题。

## 两个 Provider

Mock 对六条夹具做去掉首尾空白后的精确匹配；未匹配返回 `MOCK_UNMATCHED`。不运行关键词推断。调用记录中的版本和哈希对应夹具内容，model/tokens 为 null。

OpenAI 使用官方 Python SDK、Responses API 和 strict JSON Schema，`store=false`，没有工具调用。默认 `gpt-6-luna` 使用 `reasoning.effort=none`，可通过 LLM_MODEL 覆盖；旧 mini 不传 reasoning 参数。实现依据 [Structured Outputs 文档](https://developers.openai.com/api/docs/guides/structured-outputs) 和 [Luna 模型说明](https://developers.openai.com/api/docs/models/gpt-6-luna)。

| 环境变量 | 默认 / 说明 |
|---|---|
| LLM_PROVIDER | mock；可选 openai |
| LLM_MODEL | gpt-6-luna |
| OPENAI_API_KEY | 真实模式需要；LLM_API_KEY 为兼容别名 |
| LLM_TIMEOUT_SECONDS | 20；允许 1–60 秒 |
| LLM_MAX_OUTPUT_TOKENS | 2500；允许 256–8000 |

读取进程环境，不自动加载 `.env`。OpenAI 目标地址固定为 `https://api.openai.com/v1`，不支持任意兼容地址。默认 Mock；配置真实模式但缺少密钥时明确回退，不偷偷使用 Mock。

真实模式会把本次描述、当前已确认的字段值和显式关联的问题发送到 OpenAI。原始证据历史和会话 ID 不进入模型提示词。原文保存在本地输入事件/证据中；密钥、远端错误响应体、推理过程不保存。`store=false` 是响应存储参数，不应解释为完整的数据保留承诺。

## 确认与冲突

`PendingProposal` 包含候选字段、原文引用和 `conflicts`；冲突显示之前已确认的值与本次候选值。比较由服务器完成，不依赖模型判断。列表顺序不视为事实变化。

普通新字段确认后成为已确认值；含糊/未知/矛盾字段继续保持未解决状态。新描述与已知事实不同的字段必须在确认时逐一指定：

- `resolutions[field] = use_proposed`：采用本次候选。
- `resolutions[field] = keep_existing`：保留原事实。
- `edits[field] = ...`：用户直接填入最终值；与同字段 resolution 不能同时使用。

没有处理全部差异返回 409 `CONFLICT_RESOLUTION_REQUIRED`。确认中的 `kind` 区分 initial / correction / life_change。所有接受的字段合并为一次版本更新；全部保留旧值不更新画像版本。拒绝整份候选通过 `/profile/reject`，保留旧画像及审计证据。

新旧说法的冲突先保留在候选层，原画像不被自动改成 conflicted。用户若确认了文本内部的 unresolved/conflicted 状态，它才进入同一画像模型，再由 Controller 决定澄清。旧版持久化候选在读取和确认时重新计算差异，不能缺少 conflict 元数据就绕过处理。

## 失败回退与并发

开始提取时写入 `input_review.status=processing`，使旧方案不再是当前方案，并阻止生成/优化。合法提取结束后由待确认候选继续阻止生成。失败时 `input_review.status=fallback`，画像与画像证据不改变，原始输入事件及调用结果仍可审计。

处理失败输入有两条路径：

1. `PATCH /profile` 提交用户明确填写的字段，并携带 `resolve_input_id=call_id`，明确表示这批结构化输入已处理该描述。遗漏该 ID 的普通编辑不会清除回退要求。
2. `POST /extract-profile/discard` 携带 call_id，明确放弃整段输入，再继续或重新提取。

放弃正在处理的输入只取消其结果应用；已发出的网络请求可能仍完成，晚到结果将丢弃。停止/恢复不会清除候选或未解析输入。

网络调用在 SQLite 事务外执行。请求返回后再检查画像版本、配置、输入 ID 和期限；过期返回 `STALE_EXTRACTION`，不覆盖期间的用户修改。另一会话或手动编辑不需要等待模型占用数据库事务。

相同 request_id 的请求在数据库预留，避免并发重复调用；进行中重试返回 409 `EXTRACTION_IN_PROGRESS`。最终响应缓存供幂等重试。若进程在调用期间退出，可在“超时设置 + 15 秒”后用原请求重试，将遗留请求收敛为超时回退，不再次调用模型；也可以明确放弃该输入。GET 不推进计数或状态。

SDK 自动重试关闭。超时、连接错误、认证错误、限流、拒答、未完成响应、空提取和非法 JSON 均进入结构化回退。可恢复的提取失败以 HTTP 200 / accepted=false 返回；版本过期的初始提交等调用前错误返回 409。

## 记录与验收

阶段 3 最终工程验收：129 项自动测试通过，12 个原有决策案例 / 19 个检查点通过，六条 Mock 夹具全部通过，原有结构化 HTTP 演示与新增语言 HTTP 演示均通过。真实接口的严格提取比较单独记录如下，不混入自动测试的通过数量。

`audit.llm_calls` 和后续 RecommendationRun 的 manifest 包含 provider、requested_model、实际返回模型、prompt/夹具版本及哈希、输入哈希、response ID、延迟、token 用量、结果原因和原始画像版本。未返回的用量为 null，不伪造为零。

运行命令（在 backend 目录）：

```powershell
.\.venv\Scripts\python.exe -m app.language_demo --provider mock
.\.venv\Scripts\python.exe -m app.http_demo --language
.\.venv\Scripts\python.exe -m pytest --basetemp=artifacts/pytest-tmp
```

真实接口评估显式运行 `app.language_demo --provider openai`。使用项目内的六条虚构文本，不发送个人真实健康记录。自动测试使用注入的假传输验证真实 SDK 请求构造与错误路径，不消耗 API 用量。

本次真实评估使用 `profile-extraction-v1.1`：6 次调用均返回可验证的候选，确认前画像均未改变。严格字段集合/状态比较为 5/6；已知值与夹具一致。MOCK_01 额外产生 `primary_goal=ambiguous`，而固定预期要求省略该字段。这不产生虚构已知目标，但会使后续交互从首次询问变成澄清，保留为已知提取差异。

`artifacts/language-openai-report.json` 保留该差异且 `passed=false`；未自动确认不一致的样例。更早提示词的基线保存在 `artifacts/language-openai-v1-baseline.json`。不将少量夹具的表现表述为一般语言准确率，不删除失败记录以获得全绿。

以上为 Stage 3 的原始验收记录，保留当时的结果。中文前端及 Stage 5 交付验证现已完成。

## Stage 5 补充验证

固定模型 `gpt-4.1-mini-2025-04-14`，扩大到 `qa/personas.json` 的 12 条虚构输入。v1.1 首轮严格匹配 11/12，但从吃鱼描述额外推断了整体饮食模式。v1.2 增加两条明确约束：只有用户直接描述饮食模式才提取 `diet_type`，不能从单一食物推断。

v1.2 复测严格匹配 10/12，未出现额外 known 字段，未确认画像隔离 12/12。保留的差异是含糊睡眠输出 unknown 而非 ambiguous，以及纯素单目标描述遗漏 primary_goal；后端继续询问，不自动填补。两个版本的失败报告均保留，不能宣称模型质量全部通过。

此外真实浏览器完成两次模型调用、确认、澄清、推荐、预算调整、冲突处理和重新生成。11 类隔离 SDK/HTTP/进程故障检查及四条浏览器恢复路径通过。工具入口、证据路径与测试边界详见 `STAGE5_VALIDATION.md` 和 `DEMO_GUIDE.md`。

## 语音转写（2026-11-18）

语音输入只把录音转成文字放进输入框，用户确认或修改后按普通文字发送，语言层的所有规则不变。转写服务跟随 `LLM_PROVIDER`：mock 返回固定示例文字，openai 调用 `gpt-transcribe`（`app/language/transcription.py`）。失败时提示重说或打字，不切换服务；测试不联网。详见 `docs/GROUPED_INTAKE.md`。
