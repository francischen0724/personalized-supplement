# V1 数据模型与示例

日期：2026-10-30。范围见 [V1 Foundation](V1_FOUNDATION.md)。以下分为 M2 实际落库范围和 M3 设计；A+ 示例均为虚构数据，不是补充剂用量建议。

## M2 迁移现有记录

| 表 | 标识与关联 | 保留内容 |
| --- | --- | --- |
| sessions | id 主键 | 当前 SessionRecord，含画像、待确认信息、问题、约束、调用及当前运行引用 |
| evidence | id 主键、session_id 外键、seq 顺序 | 原始证据，追加保存 |
| changes | seq 主键、session_id 外键 | 画像变更，追加保存 |
| events | seq 主键、id 唯一、session_id 外键 | 流程事件，追加保存 |
| runs | id 主键、session_id 外键、seq 顺序 | 历史推荐、快照与依据，追加保存 |
| commands | (session_id, request_id) 联合主键 | 请求指纹与首次响应，包括进行中的语言请求预留 |

PostgreSQL 的 body/response 使用 JSONB。evidence/runs 的显式 seq 保留原 SQLite rowid 顺序；changes/events 保留原 seq。commands 不设会话外键，因为创建请求使用 `__create__` 作用域。Alembic 版本表仅管理结构版本。M2 不新增 user、product、order 或 job 表。

同一会话写入在数据库事务内串行化：锁会话 → 检查已处理请求与画像版本 → 执行业务 → 一起提交状态、审计和响应。创建会话时按 request_id 加事务锁，防止相同请求同时创建两个会话。读取使用一致的只读快照；语言网络请求继续在事务之外。

## M3 的 A+ 关系设计

| 对象 | 最少字段与含义 |
| --- | --- |
| Ingredient | 稳定 ID、规范名称、成分形式、计量单位、来源及审核状态 |
| SKUVersion | sku_id + version、名称、剂型、可分装单位、有效期、完整标签来源、饮食/过敏原资料 |
| SKUIngredient | SKU 版本、成分 ID、每个可分装单位的含量、单位与形式；保留原标签每份口径和换算依据 |
| QuantityPolicy | 规则版本、适用范围、允许的整数单位数集合、审核人与状态；可只允许一个固定数量 |
| PriceVersion | SKU 版本、币种、计价基数、整数最小货币单位、有效期；费用范围单独约定 |
| PackPlan / PackLine | 方案版本、画像/规则/目录/价格版本；每行 SKU 版本、每日单位数、天数及选择依据 |
| PackagingSpec / PackRecipe | 分装限制版本、方案引用、每天每项数量和交付格式；工厂接收状态独立记录 |

第一版只支持均匀的每日组合和整数实物单位。交替日程、半粒、混合粉末配比等需求另行评估。零售瓶装 SKU 与工厂分装单位不一致时，建立明确映射；未确认转换关系的商品不得进入自动分装清单。

现有补剂需区分“标签建议用法”和“用户确认的实际服用数量/频率”。含量或计量口径未知时保留未知。IU 等转换依赖具体成分与形式，不能通用换算；成分累计也不自动等同于临床适用性判断。复合商品可覆盖多个候选，但同一目标不得因多商品或多单位重复计分。

## 虚构关联示例

以下仅说明数据关系，M2 不导入这些数据：

```json
{
  "demo_only": true,
  "sku": {
    "sku_id": "DEMO_COMPONENT_A", "version": "1",
    "packable_unit": "tablet",
    "ingredients": [{"ingredient_id": "DEMO_INGREDIENT_X", "amount_per_unit": "5.0", "unit": "mg", "form": "fictional"}]
  },
  "quantity_policy": {
    "id": "DEMO_QTY_A", "version": "1",
    "allowed_units_per_day": [1], "review_status": "demo_only"
  },
  "pack_plan": {
    "id": "DEMO_PLAN_1", "profile_version": 3,
    "ruleset_version": "demo-1", "catalog_version": "demo-1", "price_version": "demo-1",
    "days": 30, "status": "demo",
    "lines": [{"sku_id": "DEMO_COMPONENT_A", "sku_version": "1", "units_per_day": 1, "quantity_policy": "DEMO_QTY_A@1"}]
  },
  "pack_recipe": {
    "plan_id": "DEMO_PLAN_1", "packaging_spec_version": "demo-1",
    "packet_count": 30, "units_per_packet": [{"sku_id": "DEMO_COMPONENT_A", "sku_version": "1", "units": 1}],
    "factory_status": "not_submitted"
  }
}
```

该例可计算每袋数量与总实物数量，但不代表工厂已能生产或规则已经专业审核。商品改配方后新增版本，旧方案保留旧快照；用户改画像后旧方案过期，仍可追溯。模拟审核状态不得通过改标签直接升级为真实审核状态。

## M3 必需业务验收例

固定单数量、多个允许数量、复合商品避免重复计分、预算不足空方案、已用补剂信息未知、SKU 版本更新后旧方案不变、不可分装商品被拦截。实际允许数量、成分上下限及人工审核条件见 [业务依赖](BUSINESS_DEPENDENCIES.md)，不由开发者自行补齐。
