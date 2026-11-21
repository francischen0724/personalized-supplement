# 拍照识别补剂标签（Demo）

目标：拍一张保健品瓶背面的营养成分表，准确读出上面的数字并清楚展示。只做展示，不做推荐或计算。

## 流程
1. 入口在报告页购物车的"已在吃的补剂"：拍照、从相册选，或用 3 张示例标签。照片在浏览器里先缩到最长边 1600 像素（JPEG）再上传。
2. `POST /api/sessions/{id}/label-scan`，请求体就是图片（JPEG / PNG / WebP，最大 8 MB）。不改变评估状态，照片不保存。
3. 模型只抄录标签上印的内容（`app/language/label_scan.py`）：品名、品牌、剂型、每份数量、每瓶份数、标签用法、每个成分的名称 / 每份含量 / 单位 / 标签上印的 %NRV 或 %DV，以及每项"看得清 / 请核对"。使用 OpenAI 结构化输出（严格 JSON schema）。
4. 服务端检查（`clean`）：含量必须是数字（最多 13 位，覆盖 CFU），单位只能是 mg / µg / g / IU / mL / CFU / other；不像数字、有数无单位的一律标"请核对"；重复行去掉；不可读的照片不返回成分。
5. 成分按中英文别名对应到演示商品的成分（`INGREDIENT_ALIASES`，"b1"不会匹配到"b12"），返回每个成分对应的演示商品和最接近的商品（`best_product_id`）。
6. 前端结果卡片：原图小图、品名和每份信息、成分表（绿点看得清、黄点请核对并提示"看不太清，请核对"）、和营养包里成分重复的提示；可以"修改数值"（只改展示），"确认，记为我在吃的"保存用户确认的标签品名和成分名，按所有已识别的成分检查重叠，营养包按现有的重复规则重新配置。

## 模式
- openai：用当前配置的模型读图（实测 `gpt-6-luna` 可读，单张约 3 秒）。
- mock：不读图片，返回示例标签的结果（`X-Label-Sample` 头指定哪一张），不联网。
- `/health` 有 `label_provider`。

## 评测
- 合成标签：`qa/label_cases.json`（16 张虚构标签：中英文、表格 / 列表排版、倾斜、反光遮住一行、小字、低对比、噪点、µg / IU / CFU），由 `qa/label_images.py` 用 Pillow 画出（开发依赖）。示例标签也由它导出到 `frontend/public/labels/`：`python -m qa.label_images ../frontend/public/labels`。
- `python -m qa.evaluate_labels --provider mock --report <新文件>` 离线检查评分和服务端检查；`--provider openai` 是显式的付费评测。
- 计分：品名、每份数量、每瓶份数、每个成分的含量 / 单位 / %DV；反光遮住的行要么标"请核对"要么读对，读成别的数字算"猜测"（`guessed_under_glare`），必须为 0。
- 2026-11-20 真实模型：16/16 张，173/173 项正确，猜测 0，中位约 3 秒（`backend/artifacts/label-eval-openai-20261120.json`）。合成标签比真实照片干净，真实照片需要用实物再验收。
