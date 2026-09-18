# 状态机契约

本文件定义已实现的阶段 3 Controller 行为；运行时入口位于 `backend/app/services/controller.py`。

## 状态与动作分开

| 状态 | 允许的下一步动作 | 含义 |
|---|---|---|
| COLLECTING | CONFIRM / ASK / CLARIFY | 正在确认或收集信息 |
| READY_FOR_DEMO | GENERATE | 符合当前 Demo 的生成条件 |
| REVIEW_REQUIRED | STOP | 明确报告的情况超出 Demo 覆盖 |
| INCOMPLETE | STOP | 本次结束时必要信息仍不足 |

不是线性流水线。生成结果后状态仍为 READY_FOR_DEMO；是否存在当前结果由 recommendation run 与画像版本关系表示。

```mermaid
stateDiagram-v2
  [*] --> COLLECTING
  COLLECTING --> READY_FOR_DEMO: 安全已确认、必需规则可判定、无有效冲突
  COLLECTING --> REVIEW_REQUIRED: 已确认的范围外信息
  COLLECTING --> INCOMPLETE: 用户结束或必要字段无法澄清
  READY_FOR_DEMO --> COLLECTING: 接受画像或目标更新，先使旧结果过期
  READY_FOR_DEMO --> READY_FOR_DEMO: 只修改组合约束并通过版本检查
  REVIEW_REQUIRED --> COLLECTING: 用户明确纠正相关事实后重新评估
  INCOMPLETE --> COLLECTING: 用户明确继续评估
```

## 每次更新后的判断顺序

1. 拒绝过期的 `base_profile_version`；不应用该更新。
2. 用户明确停止且尚不具备条件 → INCOMPLETE；已有确认的范围外事实则保持 REVIEW_REQUIRED。待确认候选原样保留，继续评估后仍需确认。
3. 未停止且有尚未确认的提取候选 → CONFIRM。所有生成/优化入口阻止使用未解决的当前提取候选。
   存在进行中的语言输入或失败待处理输入时，同样保持 COLLECTING / CONFIRM，reason_code 分别为 LANGUAGE_INPUT_PROCESSING / STRUCTURED_INPUT_REQUIRED。
4. 从已确认事实识别范围外情况 → REVIEW_REQUIRED，可提前停止无关采集。
5. 安全字段未知或未确认 → COLLECTING，选择安全问题。
6. 目标集合或首要目标缺失 → COLLECTING，确认目标。
7. 必需目标规则存在有效冲突、含糊或未知依赖 → COLLECTING。
8. 否则 → READY_FOR_DEMO。未解决的可选规则不阻止就绪。

范围外状态是一项明确的产品限制；不表述为“此补剂对你有禁忌”。未知用药状态不是范围外阳性，也不能变成无用药。

## 确认与来源

- 结构化答案经服务器校验后视为用户明确确认。
- 自由文本先返回 ProposedUpdate，再由用户确认；Provider 不能返回 confirmed=true。
- “没有”对列表型安全信息是显式空列表。没提到该字段时保持 UNKNOWN。
- “不知道”和“不愿回答”是交互动作，不是医学状态枚举。首次不知道可以澄清；拒绝必要字段或达到两次澄清上限且仍未知则 INCOMPLETE。
- 孕期/哺乳情况由用户自行选择“不适用”或“均无”，不从性别或称谓推断。
- 两次明确陈述不同要区分纠错与生活变化。用户确认后接受新值，保留两条证据。
- 已确认的范围外事实可以被用户纠正；不能通过直接修改状态来绕开。
- `resume` 只接受 INCOMPLETE，会重置本次拒答/澄清次数并重新判断；不会填补字段或清除待确认候选。已就绪时调用 `stop` 不改变已知事实或就绪状态。
- 语言输入开始时即阻止生成并使旧方案不再是当前结果。失败保留原画像，但不能绕过未解析输入；需要明确提交结构化替代值或放弃该段描述。
- 新旧字段差异保留在待确认候选中，不自动覆盖旧事实。确认时逐项选择保留旧值、采用候选或编辑；内部含糊/矛盾状态经确认后仍是未解决信息。

## 必须始终成立

READY_FOR_DEMO 必须满足必要安全字段已确认、没有已确认的范围外标记、全部必需规则 resolved、无影响结果的未确认更新或冲突。

前端不能提交目标状态，RecommendationService 不能自行设状态。生成与优化由 Controller 验证 guard，即使直接调用 API 也不能绕过。达到最大问题数/澄清次数只能结束交互，不能自动放行生成。

一次接受的画像更新使版本增加 1；只改变预算不增加画像版本。任何异步模型返回都带原始版本号，晚到的旧提取结果直接拒绝，要求重新提取或重新确认。
