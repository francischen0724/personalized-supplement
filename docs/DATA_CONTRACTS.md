# 数据契约与配置维护

## 唯一来源

运行配置位于 `backend/app/data/*.json`。Pydantic 模型位于 `backend/app/domain/`；校验命令同时检查 JSON 结构与跨文件引用。

| 文件 | 内容 |
|---|---|
| fields.json | 字段类型、范围、选项标签、安全属性和采集用途 |
| questions.json | 每个字段的一道标准问题、澄清模板、适用条件 |
| rules.json | 候选/提示定义、适用条件、触发条件和演示分数 |
| safety.json | 必须确认的字段与范围外规则 |
| products.json | 模拟价格、份数、成分标签、适用饮食和候选映射 |
| optimizer.json | 约束默认值、目标、硬过滤与平局顺序 |
| scenarios.json | 12 个固定案例，分步画像和预期结果 |
| mock_extractions.json | 6 条已知文本与未确认提取结果规格 |

选择题选项直接来自 FieldSpec；QuestionSpec 不再复制 options。首要目标的 UI 选项需缩小为用户已选目标，服务器仍校验子集关系。安全标记只维护于 FieldSpec，SafetyPolicy 的 mandatory_fields 是明确顺序，校验两者集合一致。

## 用户信息

`ProfileValue` 包含 value、status、source、confirmed、evidence_ids 和 updated_at。

| status | value | 用途 |
|---|---|---|
| unknown | null | 没有得到可用信息；可保留“不知道”的证据 |
| known | 与字段类型匹配的值 | 表达已明确；仍需检查 confirmed |
| ambiguous | null | 原话含糊，原文留在证据中 |
| conflicted | null | 多条有效证据存在冲突，等待确认 |

不在 value 放“maybe_moderate”之类假确定值。范围型信息（如吃鱼频率）使用明确的分档，不伪造点估计。安全字段不能标记 source=derived。字段缺失时 `ProfileState.get()` 返回 UNKNOWN，不返回 false/0/[]。

ProfileEvidence 保存原话、字段关联和带时区时间戳。ProfileChange 保存 before/after 与 from/to version，多个字段可以共享同一次版本更新。确认后的当前画像不替代历史证据。

所有模型禁止额外字段。数字拒绝用字符串或 bool 偷换；列表拒绝重复值。`confirmed` 是用户确认状态，不等于医学真实性或模型概率。

## 有限规则表达式

```json
{
  "kind": "all",
  "clauses": [
    {"kind": "predicate", "field": "selected_goals", "operator": "contains_any", "value": ["basic_nutrition"]},
    {"kind": "predicate", "field": "diet_type", "operator": "eq", "value": "vegan"}
  ]
}
```

仅支持 all/any 与 eq、in、contains_any、empty、not_empty、lt、gte。没有 Python 表达式或 eval。规则依赖由 expressions.dependencies() 遍历表达式提取；不是用于实际选题的“有效缺口”。后者由阶段 2 的三态解释器计算。

配置启动校验检查：字段、题目和输出存在；操作符与类型相符；安全问题不能被问卷分支隐藏；问题适用依赖没有环；候选有有效商品映射；现有模拟补剂选项与目录一致；案例中的成分、饮食、预算和份数约束相容。

问题 ask_when 只限制是否展示该问题，不产生用户事实。纯素用户跳过吃鱼问题时，fish_frequency 可以保持未知。

## 版本与快照

每个文件独立使用语义版本号。含义变化时更新对应版本。校验导出将内容规范化为键排序的紧凑 JSON，对 UTF-8 字节计算 SHA-256，同时保存完整内容；纯空白变化不改变哈希，数组顺序变化会改变。

`app.validate` 导出配置快照集、领域及语言接口 Schema。RecommendationRun 保存画像快照、约束、代码版本、未提交标记、源码/锁文件指纹、策略版本、共享规则结果、解释模板和调用引用。阶段 3 的真实 Provider 已记录实际 provider/model/prompt version、输入画像版本、延迟与用量；与 Mock 和离线契约测试明确区分，不保存 API key。

变更历史和配置快照只支持决策审计，不承诺重新调用外部模型的逐字复现。

## 增加内容的步骤

1. **字段**：增加 FieldSpec，补标准问题，连接到安全需求或真实规则用途，补案例。无用途字段不进入 V0。
2. **规则**：使用已支持的表达式，明确适用目标、输出和是否参与就绪；依赖自动导出。候选分数仅用于模拟排序。
3. **商品**：连接已有候选，声明成分标签、适用饮食、整数分价格和演示份数；同步现有补剂选项；不添加剂量字段。
4. **案例**：提供明确来源、时间和预期动作；相同画像只改约束时保留版本，接受信息变化时版本加 1。
5. 执行校验和测试；规则算法实现后还需跑案例行为回放。JSON 结构校验通过不意味着规则临床正确。
