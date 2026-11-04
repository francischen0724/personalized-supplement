# 阶段 3 API 契约

状态：以下纯后端接口已实现。运行 `python -m uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8000` 后可在 `/docs` 查看请求/返回 Schema。服务为本地 Demo，没有账号和鉴权。

所有状态由 Controller 返回。请求不得包含 `status=READY_FOR_DEMO` 或 `confirmed=true` 来绕过确认接口。结构化答案的提交本身是显式确认操作。

| 路由 | 职责 |
|---|---|
| GET /health | 服务健康、阶段、demo_only 与 llm_enabled |
| GET /api/config | 字段、题库、模拟商品与配置指纹 |
| POST /api/sessions | 创建会话，初始 COLLECTING、空画像及首题；HTTP 201 |
| GET /api/sessions/{id} | 只读画像、状态、待确认提取和 next_action |
| PATCH /api/sessions/{id}/profile | 批量提交明确的字段值，kind 区分初始确认/纠错/生活变化 |
| POST /api/sessions/{id}/profile/confirm | 确认当前 proposal_id，可修改其中的字段；原子更新画像 |
| POST /api/sessions/{id}/extract-profile | 自由描述经 Provider 提取、验证后成为候选；失败回退 |
| POST /api/sessions/{id}/profile/reject | 拒绝当前候选，保留画像 |
| POST /api/sessions/{id}/extract-profile/discard | 明确放弃处理中或失败的自由描述 |
| POST /api/sessions/{id}/answers | 当前 question_instance_id / question_id + action/value → 校验并重评估 |
| POST /api/sessions/{id}/stop | 显式结束，缺必要信息则 INCOMPLETE |
| POST /api/sessions/{id}/resume | 从 INCOMPLETE 回到收集，重新检查条件 |
| POST /api/sessions/{id}/recommendations | 校验 READY、当前版本与无待确认更新，再计算组合 |
| POST /api/sessions/{id}/optimize | 修改约束；同样验证状态和版本；不改变画像版本 |
| GET /api/sessions/{id}/runs | 只读历次结果及是否过期 |
| GET /api/sessions/{id}/audit | 只读原始证据、逐字段变更和事件 |

`/extract-profile` 使用进程环境配置的 Mock 或 OpenAI Provider。内部 `ingest_proposal` 保留用于阶段 2 离线契约回放，不作为公开路由。`/profile/confirm` 在没有待确认候选时返回 409。完整配置与边界见 [语言层说明](LANGUAGE_LAYER.md)。

## 请求约定

除创建会话外，所有写请求携带 `request_id` 和 `base_profile_version`。版本不符返回 409，不合并未知更新，不静默覆盖。无当前就绪条件时生成/优化返回 409，消息说明当前状态；GET 会话可读取完整状态。字段/选项不合法返回 422。创建会话可选传 `request_id`，不传则每次创建新会话。

同一会话中，相同 request_id 和相同请求内容重试，会返回首次响应而不重复写入；同一 ID 用于不同内容返回 `REQUEST_ID_REUSED`。首次响应可能早于当前会话状态，重试后需要最新状态时调用 GET。旧问题即使使用新的请求 ID 也不能重新提交，返回 `STALE_QUESTION_INSTANCE`。

答案动作使用 `answer / unknown / decline`。`answer` 必须带匹配字段类型的非 null value；另两种省略 value 或传 null。列表的空数组只由显式选择“没有”产生。安全问题的未知或拒绝不被保存成空数组。数字字符串、布尔值代替年龄、未知选项和额外属性均不做宽松转换。

用户可批量确认一次提取或一批结构化字段，产生一次版本更新。确认事务保存证据引用、画像变更、状态和结果失效事件。任何字段或跨字段约束失败则整笔事务回滚。例如首要目标必须属于已选目标，修改目标集合时应一并修改不再适用的首要目标。模型调用在事务外执行，并在返回时再次检查版本。

`PATCH /profile` 提交的是用户明确确认的最终值，不接受画像元数据（status、confirmed、source、evidence_ids）。服务器生成来源、时间、证据和版本。若已有待确认候选，该显式编辑会拒绝整份旧候选并记录原因，只应用本次提交的字段。

下一题在成功更新后返回，不用 GET 的刷新次数累计追问。同一问题实例的重复提交应去重，不能反复增加澄清计数或画像版本。

金额以整数分传输：¥200 为 `monthly_budget_cents=20000`；null 表示不限，0 表示零预算。最多商品数与每日份数限制作用于**新增模拟组合**。最多 4 个商品，可以设置 0。

`optimize.constraints` 是完整替换，不是局部合并。省略的属性恢复默认值：预算不限、最多 4 个商品、份数不限。需要保留其他限制时，应将完整约束对象一起提交。优化不会增加画像版本，但会创建新运行记录，使前一运行不再是当前方案。

停止不清除待确认候选；恢复会重新检查，并继续要求确认。配置变化后旧会话标记 `configuration_changed=true`，新写操作返回 `CONFIGURATION_CHANGED`，应新建评估。历史运行保留原配置快照。

## 请求示例

自由描述：`POST /api/sessions/{id}/extract-profile`：

```json
{
  "request_id": "extract-1",
  "base_profile_version": 0,
  "text": "我吃纯素，想了解饮食限制相关的营养配置。"
}
```

这是可直接匹配的 Mock 样例。可选 `question_instance_id` 只用于显式回答当前题目。返回 `{accepted, reason_code, message, fallback_mode, call, session}`。accepted=true 表示生成待确认候选，画像仍未改变。

确认候选：`POST /profile/confirm`，ID 与版本取自当前响应：

```json
{
  "request_id": "confirm-1",
  "base_profile_version": 0,
  "proposal_id": "替换为 session.pending_proposal.id",
  "kind": "initial",
  "edits": {},
  "resolutions": {}
}
```

若 `pending_proposal.conflicts` 有字段差异，必须对每一项提交 `resolutions` 或 `edits`。例如 `"resolutions":{"fish_frequency":"use_proposed"}` 采用新陈述，`keep_existing` 保留旧值，或 `"edits":{"fish_frequency":"one_to_two"}` 直接确认编辑值。同一字段不能同时提供两种处理。缺少处理返回 409。所有差异均保留旧值且无其他更新时，画像版本不变。

拒绝整份候选：`POST /profile/reject`，body 含 request_id、base_profile_version、proposal_id。

提取失败通常返回 HTTP 200、accepted=false、fallback_mode=structured_input。失败不会修改画像，但 `session.input_review` 会要求显式处理输入，并阻止生成/优化。可在 `PATCH /profile` 提交最终字段时加 `resolve_input_id`（当前 call_id），或调用 `POST /extract-profile/discard`：

```json
{
  "request_id": "discard-1",
  "base_profile_version": 0,
  "call_id": "替换为 session.input_review.call_id"
}
```

进行中重试原提取请求返回 409；提取完成后同 request_id 返回缓存结果。进程中断留下的请求可在期限后用原请求重试，将其收敛为超时回退。确认、放弃和结构化更新始终使用当前画像版本。

### 原有结构化入口

创建：`POST /api/sessions`，body 为 `{}` 或 `{"request_id":"create-demo-1"}`。获取返回的 `assessment.session_id`、`assessment.profile.version` 和 `active_question` 后，提交当前问题：

```json
{
  "request_id": "answer-age-1",
  "base_profile_version": 0,
  "question_instance_id": "用返回的 active_question.instance_id 替换",
  "question_id": "用返回的 active_question.question_id 替换",
  "action": "answer",
  "value": 26
}
```

每次使用返回的新画像版本。也可通过 `PATCH /profile` 明确批量提交字段；以下请求表示用户确认没有用药，并将年龄纠正为 27：

```json
{
  "request_id": "edit-profile-1",
  "base_profile_version": 1,
  "kind": "correction",
  "updates": {"age": 27, "medications": []}
}
```

`kind` 为 `initial / correction / life_change`。未知信息通过当前问题的 `unknown / decline` 动作表达，不能以空列表代替。完成必要问题后，用返回的实际版本调用 `/recommendations`：

```json
{"request_id": "generate-1", "base_profile_version": 13}
```

重优化示例（版本 13 仅为示例，以当前响应为准）：

```json
{
  "request_id": "budget-1",
  "base_profile_version": 13,
  "constraints": {
    "monthly_budget_cents": 20000,
    "max_products": 4,
    "max_daily_demo_units": null
  }
}
```

`stop / resume` 使用与生成相同的两字段命令。完整自动示例见 `backend/app/http_demo.py`；`--language` 包含语言入口、确认、冲突与失败回退。

## 错误

应用错误为 `{"detail":{"code":"STALE_PROFILE_VERSION","message":"画像已更新，请刷新后再提交。"}}`。FastAPI/Pydantic 的请求结构错误遵循其标准 422 `detail` 列表格式。

| HTTP | 常见原因代码 | 处理 |
|---|---|---|
| 404 | SESSION_NOT_FOUND | 检查会话 ID |
| 409 | STALE_PROFILE_VERSION / STALE_QUESTION_INSTANCE | GET 当前会话后重新操作 |
| 409 | ASSESSMENT_NOT_READY | 根据 next_action 继续确认/采集或结束 |
| 409 | REQUEST_ID_REUSED | 为不同意图使用新的请求 ID |
| 409 | CONFIGURATION_CHANGED | 新建评估，保留旧记录 |
| 409 | PROPOSAL_NOT_CURRENT / STALE_PROPOSAL | 重新获取当前候选与画像版本 |
| 409 | NOT_INCOMPLETE | 当前状态无需恢复 |
| 409 | CONFLICT_RESOLUTION_REQUIRED | 明确处理所有与旧事实不同的字段 |
| 409 | EXTRACTION_IN_PROGRESS | 相同提取仍在进行；等待或明确放弃 |
| 409 | INPUT_REVIEW_REQUIRED | 先处理当前候选或未解析的描述 |
| 409 | INPUT_NOT_CURRENT | 刷新当前输入 ID |
| 409 | ASSESSMENT_STOPPED | 先继续评估 |
| 422 | INVALID_PROFILE_DATA 或请求结构错误 | 修改字段、值或请求结构 |

## 前端可依赖的返回内容

会话接口返回 `SessionView`：`assessment`、`constraints`、`active_question`、`pending_proposal`、`input_review`、`current_run_id`、`configuration_changed` 及可选 `advisor_reply`。`AssessmentSnapshot` 位于 `assessment`，包含 session_id、profile/version、status、next_action、未解决安全字段和范围外原因。问题实例带标准文本、字段选项和澄清次数；前端不重算选题或 READY。

CONFIRM 对应候选确认、语言处理中或失败回退三种情况，由 next_action.reason_code 和 pending_proposal/input_review 区分。处理中的状态为 `LANGUAGE_INPUT_PROCESSING`；失败待处理为 `STRUCTURED_INPUT_REQUIRED`。界面应展示对应操作，不能把所有 CONFIRM 都呈现为接受候选按钮。

生成/优化返回 `{session, run}`。`RecommendationRun` 包含已选商品 IDs、候选分数与规则/证据来源、未选原因、提示、解释模板、费用/份数、画像与配置快照，以及完整 `rule_results`。消费者界面默认展示可读说明；规则 IDs、分数和版本放在开发调试视图。

`GET /runs` 返回按创建顺序排列的 `{run, is_current, stale_reasons}` 列表，原因可包括画像变化、约束变化、待确认状态、配置变化和被新运行替代。不得仅凭历史 run 本身判断它仍有效。`audit` 返回 `evidence / changes / events / llm_calls`，为开发审计接口。

## M3 每日方案与演示导出

另见文末 Advisor 增量；M3 生成、数量与导出语义不变。

新 RecommendationRun 增加 daily_plan，包含 30 天固定每日组合、每行 SKU/价格/数量策略快照、每单位成分、明确覆盖的候选及规则/证据引用、每行周期成本和每日成分合计。合计只覆盖新增方案，不包含饮食或已有补剂。旧运行 daily_plan=null，保持可读，不回填数量。

`GET /api/sessions/{session_id}/runs/{run_id}/plan?format=json|csv` 为只读下载。JSON 返回 PlanExport（purpose + run_view），包含本次历史状态与完整冻结运行；CSV 每行包含演示用途、run/profile/配置版本、是否当前、失效原因及 SKU 数量/成分/依据引用。空方案仍输出元数据。不是生产或下单接口。完整 JSON 含已确认画像，下载提示需可见。

历史方案允许导出，但必须携带失效状态；状态是导出时的快照，不保证文件在今后仍然有效。旧版无每日明细返回 409 LEGACY_PLAN_UNAVAILABLE，其他会话/不存在的 run 返回 404 RUN_NOT_FOUND。下载不改变状态、事件或问答计数。前端名称与明细取自运行快照，不使用最新目录改写历史。

配置接口中的 products 为 v2 SKU 契约：sku_version、ingredients、label_serving_units、source、quantity_policy、price 等。旧 monthly_cost_cents / daily_demo_units / candidate_id / ingredient_tags 不再是目录输入，服务内部的同名只读兼容属性由新模型计算；运行上的总费用和总单位数字段保持兼容。

## Advisor 增量（2026-11-03）

| 路径（均为 POST /api/sessions/{id} 下） | 请求 | 返回 |
| --- | --- | --- |
| /advisor | request_id、base_profile_version、text、可选 question_instance_id、interaction_mode（review/conversation，默认review） | SessionView；接受明确陈述、候选/冲突、解释、预算确认、澄清或原 input_review 回退 |
| /advisor/confirm | request_id、base_profile_version、reply_id | GenerationResponse；确认预算并执行原生成服务 |
| /advisor/dismiss | request_id、base_profile_version、reply_id | SessionView；清除回复，保留预算 |
| /advisor/stream | request_id、base_profile_version、reply_id | text/event-stream；只读自然回答的 start / delta / done 事件 |
| /advisor/stream/cancel | request_id、base_profile_version、reply_id | SessionView；停止当前回答，不修改画像或方案 |

`advisor_reply` 包含 id、kind（profile / explanation / budget / clarification）、message、context_fingerprint、run_id 和 proposed_constraints。预算提案保存完整限制，只有 monthly_budget_cents 来自当前语言输入，其余继承现有限制。只支持 CNY / 30 天，月预算会在确认卡明确换成 30 天演示周期。USD 或币种 / 金额 / 周期不明时澄清，不变更约束。

画像候选使用原 `/profile/confirm`、冲突选择及拒绝接口，不能用预算确认路由代替。解析失败沿用 `/extract-profile/discard` 或明确 resolve_input_id 的手动更新；重试该输入时调用 `/advisor`。

`interaction_mode=conversation` 是引导前端使用的服务端接受策略：通过整份输出和原文校验的新明确事实直接记录，含糊信息保留未明确状态；已有明确事实的冲突留下 PendingProposal 等待原确认 API。默认 review 与 `/extract-profile` 不变。输入事件保存模式，失败重试沿用该模式；同一幂等键不允许换模式。新增审计事件 `conversation_input_applied` 保存 accepted_fields、unresolved_fields、conflicting_fields、quotes 和 policy。字段来源仍是 free_text，不伪造额外用户审阅事件。详见 [策略边界](PERSONA_INTAKE.md)。

回复绑定画像版本、约束、运行、候选和输入；绑定不匹配的旧回复不出现在 SessionView，不能继续确认。预算确认过期返回 409 `ADVISOR_PROPOSAL_STALE`。重复 request_id 取已缓存响应，进行中返回 `EXTRACTION_IN_PROGRESS`；前端随后 GET 最新状态。每次调用及确认进入原审计记录，不由客户端传入 intent 或模型结果执行写操作。

解释读取当前有效运行中的冻结文本，不新增画像事实或运行。处理期间暂时关闭生成入口，失败输入仍需明确处理。GET 不推进状态或重放模型调用。新的可选 Session 字段不需要 SQL 迁移；旧代码严格模型的回退限制见 [交付说明](ADVISOR_CONVERSATION.md)。

### 只读自然回答与流式恢复

`advisor_reply.can_stream` 缺省为 false。只有解释和一般问答的回复可进入 `/advisor/stream`；预算、画像提案不能进入。服务端按 reply_id 查找真实用户输入，客户端不能传入自造的历史或方案上下文。网络调用在事务外执行，回答绑定配置、画像、约束和 Run；发生变化即中断，不能覆盖新的回复。

SSE 每个事件是一条 `data: {JSON}\n\n`：`start` 包含 AdvisorTurn，`delta` 包含 text，`done` 包含最终 AdvisorTurn（重放另有 replay=true）。客户端必须收到 done 并检查 turn.status，不能把 HTTP 200 或连接结束当成回答完成。错误发生在流开始前时沿用普通 JSON 错误；开始后返回 interrupted 记录，不透出 Provider 错误正文。

SessionView 新增缺省空数组 `advisor_turns`，最多保留6条近期问答；每条包含真实 user_text / assistant_text、request/reply ID、profile_version、run_id、context_fingerprint、created_at、expires_at、status（streaming / completed / interrupted）及 reason_code。完整开始/结束事件与模型使用量追加在审计记录。停止时已显示的部分文字不保证全部留存；中断记录不参与后续模型上下文。

同一 request_id 只预留一次：处理中返回409 ANSWER_IN_PROGRESS，已结束则只重放 done，不再次调用模型；过期的进行中请求转为中断。主动重新生成必须使用新 request_id。取消接口同样校验版本和幂等键。刷新后的进行中记录可轮询读取或显式停止，GET 本身不修改状态。自然语言问答的最多4轮历史和长度边界见 [交互说明](GUIDED_ONBOARDING.md)。
