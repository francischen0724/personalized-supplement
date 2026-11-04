"""Author the versioned demo questionnaire from the observed domain inventory.

This is a configuration authoring script, not a runtime dependency or clinical rule generator.
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
questions = []


def add(id, stage, text, options=None, *, kind="single", **extra):
    if isinstance(options, str):
        options = {str(i): label for i, label in enumerate(options.split("|"))}
    questions.append(dict(id=id, stage=stage, text=text, kind=kind, options=options or {}, **extra))


yesno = {"yes": "是", "no": "否"}
frequency = {"never": "几乎没有", "weekly": "大约每周 1 次", "often": "每周 2 次及以上", "daily": "几乎每天"}
goals = dict(skin="皮肤", body="身材管理", energy="精力 / 疲劳", sleep="睡眠", immune="免疫力", gut="胃肠道功能", brain="脑力 / 注意力", mood="情绪 / 压力", hair="头发 / 指甲", eye="眼睛 / 视力", sport="运动辅助", bone="骨骼 / 关节", heart="心血管")
add("age", "basic", "你目前多少周岁？", kind="number", minimum=0, maximum=120, step=1, unit="岁", core="age")
add("sex", "basic", "你的生理性别是？", "男|女|不愿透露")
add("height", "basic", "你的身高是多少？", kind="number", minimum=80, maximum=250, step=0.1, unit="cm")
add("weight", "basic", "你的体重是多少？", kind="number", minimum=20, maximum=350, step=0.1, unit="kg")
add("pregnancy_lactation_status", "basic", "目前是否处于孕期或哺乳期？", dict(none="均无", pregnant="孕期", breastfeeding="哺乳期", not_applicable="不适用"), core="pregnancy_lactation_status")
add("conceiving", "basic", "近期是否有备孕计划？", yesno)
add("goals", "goals", "这次你想重点关注哪些方面？", goals, kind="multi", minimum_items=1, maximum_items=4, help="选择 1–4 项。接下来只展开这些目标的相关问题。")
add("priority", "goals", "其中，哪一项是你的首要目标？", goals, selected_from="goals")


def follow(id, goal, text, options, multi=False):
    add(id, "goals", text, options, kind="multi" if multi else "single", goal=goal, minimum_items=1, maximum_items=12)


follow("sleep_onset", "sleep", "近一个月，你是否常觉得难以入睡？", yesno)
follow("insomnia", "sleep", "近一个月，睡不着的情况出现得多频繁？", frequency)
follow("waking", "sleep", "夜间醒来或过早醒来的频率是？", frequency)
follow("skin_face", "skin", "你想关注哪些面部皮肤表现？", "干燥|暗沉 / 肤色不均|皱纹 / 弹性下降|屏障受损 / 敏感|痘痘 / 出油|色斑 / 痘印|其他", True)
follow("skin_body", "skin", "身体皮肤有哪些情况？", {"dry": "干燥", "eczema": "湿疹 / 皮炎", "none": "以上均无"}, True)
follow("sunscreen", "skin", "外出时有采取防晒措施吗？", yesno)
follow("body_goal", "body", "你希望怎样管理身材？", "减重|增肌|维持现状")
follow("special_diet", "body", "近一个月有采用以下饮食方式吗？", "低碳 / 无碳|间歇性断食|高蛋白 / 代餐|素食 / 植物性|都没有")
follow("energy_frequency", "energy", "近一个月，感到精力不足的频率是？", "几乎没有|每周 1–2 次|每周 3 次以上")
follow("energy_cause", "energy", "你觉得疲惫主要与什么有关？", "睡眠不足或质量差|无明显原因的体力疲劳|学习 / 工作过度|其他", True)
follow("colds", "immune", "你平时感冒的频率如何？", "经常|偶尔|很少")
follow("recovery", "immune", "感冒后通常需要多久恢复？", "3 天以内|1 周以内|1–2 周|超过 2 周")
follow("travel", "immune", "是否经常长途旅行或出差？", yesno)
follow("respiratory", "immune", "最近出现上呼吸道不适的频率是？", "经常|偶尔|很少")
follow("gut_symptoms", "gut", "你希望关注哪些消化或排便困扰？", {"indigestion": "消化不良", "bloat": "腹胀 / 打嗝", "reflux": "反酸 / 烧心", "pain": "腹痛 / 痉挛", "gas": "排气较多", "diarrhea": "腹泻", "constipation": "便秘", "other": "其他", "none": "以上均无"}, True)
follow("focus", "brain", "最近是否难以集中注意力？", yesno)
follow("memory", "brain", "最近是否感觉记忆力下降？", yesno)
follow("thought", "brain", "最近是否常感觉思路被打断？", yesno)
follow("mood_frequency", "mood", "近一个月，焦虑或情绪低落的频率是？", frequency)
follow("stress", "mood", "最近的压力程度更接近哪一种？", "几乎没有|轻度|中等|较大")
follow("emotion_food", "mood", "情绪波动时，你的饮食会怎样变化？", {"sweet": "更想吃甜食", "more": "吃得更多", "alcohol": "饮酒更多", "none": "没有明显变化"}, True)
follow("mood_help", "mood", "你感觉哪些方式会影响情绪或精神状态？", {"sleep": "睡眠", "caffeine": "咖啡因", "none": "没有明显关联"}, True)
follow("hair_family", "hair", "家人是否有脱发情况？", yesno)
follow("hair_symptoms", "hair", "你希望关注头发或指甲的哪些表现？", {"break": "头发易断", "loss": "头皮出油 / 脱发", "nail": "指甲易脆裂", "dry": "头发干枯毛躁", "none": "没有这些情况"}, True)
follow("screen_hours", "eye", "每天使用手机、电脑等屏幕多久？", "少于 4 小时|4–6 小时|6–10 小时|超过 10 小时")
follow("eye_symptoms", "eye", "你希望关注哪些眼部情况？", "干涩 / 疲劳|视力变化|已知黄斑问题 / 炎症|老花 / 白内障|夜间视力困扰|其他", True)
follow("sport_goal", "sport", "运动中你最关心哪些方面？", "肌肉酸痛|关节不适|耐力|减脂|其他", True)
follow("bone_symptoms", "bone", "骨骼或关节有哪些需要关注的情况？", {"osteoporosis": "已知骨质疏松", "pain": "僵硬 / 疼痛", "fracture": "骨折恢复", "cramp": "抽筋", "other": "其他", "none": "以上均无"}, True)
follow("heart_symptoms", "heart", "心血管方面有哪些已知情况或关注点？", {"bp": "血压偏高", "cholesterol": "胆固醇偏高", "palpitation": "心悸", "none": "没有以上情况，关注日常保养"}, True)

add("diet_habit", "lifestyle", "你的日常饮食更接近哪一种？", dict(balanced="荤素均衡", plant="偏素食（仍吃肉鱼）", meat="偏肉食", vegan="纯素食", vegetarian="蛋奶素食"))
add("fruit", "lifestyle", "平均每天吃多少份水果？", "基本不吃|1 份|2–3 份|4 份及以上", help="以自己的常用食用份量估计，用于本次习惯记录。")
add("vegetables", "lifestyle", "平均每天吃多少份蔬菜？", "基本不吃|1–2 份|3–5 份|6 份及以上")
add("dairy", "lifestyle", "平均每天吃多少份乳制品？", "基本不吃 / 不喝|1 份|2 份及以上")
add("legumes", "lifestyle", "平均每天吃多少份豆类或豆制品？", "基本不吃|1–2 份|3 份及以上")
add("eggs", "lifestyle", "通常多久吃一次鸡蛋？", "基本不吃|每周 2–5 个|每天 1–2 个|每天 3 个及以上")
add("meat", "lifestyle", "平均每天吃多少份肉类？", "基本不吃|1–2 份|3 份|4 份及以上")
add("offal", "lifestyle", "吃动物肝脏或动物血制品的频率是？", "基本不吃|偶尔|经常")
add("fish_frequency", "lifestyle", "一周通常吃几次鱼？", dict(less_than_weekly="每周不到一次", one_to_two="每周 1–2 次", three_or_more="每周 3 次及以上"), core="fish_frequency", when={"diet_habit": ["balanced", "plant", "meat"]})
add("water", "lifestyle", "平均每天喝多少水？", "0–500 mL|500 mL–1 L|1–1.5 L|超过 1.5 L")
add("drinks", "lifestyle", "平时常喝哪些饮品？", "白水|气泡水|咖啡|茶|可乐|果汁|奶茶|运动饮料|其他", kind="multi", minimum_items=1)
add("fermented", "lifestyle", "吃发酵食物的频率如何？", "基本不吃|偶尔|经常", help="例如酸奶、纳豆、泡菜等；仅记录食物习惯。")
add("unsaturated", "lifestyle", "吃坚果、种子或植物油等食物的频率是？", "基本不吃|偶尔|经常")
add("grains", "lifestyle", "平均每天吃多少份谷物类主食？", "基本不吃|1 份|2 份|3 份|4 份及以上")
add("plant_food_frequency", "lifestyle", "总体来看，蔬菜、水果和全谷物出现得多吗？", dict(low="很少", mixed="有时有", regular="经常有"), core="plant_food_frequency")
add("diet_variety", "lifestyle", "最近的食物种类是否多样？", dict(limited="种类较单一", varied="比较多样"), core="diet_variety")
add("alcohol", "lifestyle", "近一个月饮酒的频率是？", "几乎不喝|每周 1–2 次|每周 3–4 次|几乎每天")
add("smoking", "lifestyle", "近一个月吸烟的频率是？", "不吸烟|每周少于 1 包|每周 1–2 包|每天半包至 1 包|每天超过 1 包")
add("secondhand", "lifestyle", "是否经常接触二手烟？", yesno)
add("bedtime", "lifestyle", "近一个月通常几点入睡？", "22 点以前|22–24 点|凌晨 0–2 点|凌晨 2 点以后")
add("sleep_hours", "lifestyle", "平均每晚睡多少小时？", kind="number", minimum=0, maximum=24, step=0.5, unit="小时", core="sleep_hours", help="填写大致时长，例如 7.5 小时。")
add("sleep_rating", "lifestyle", "给最近的睡眠质量打个分吧", "1 · 很差|2 · 较差|3 · 一般|4 · 较好|5 · 很好")
add("sleep_quality", "lifestyle", "最近睡醒后的感受更接近哪一种？", dict(rested="休息充分", unrested="仍感疲惫", variable="每天不同"), core="sleep_quality")
add("late_caffeine", "lifestyle", "临近睡前会喝含咖啡因的饮品吗？", {"true": "会", "false": "不会"}, core="late_caffeine", conversion="boolean")
add("exercise_sessions_per_week", "lifestyle", "通常每周运动几次？", kind="number", minimum=0, maximum=21, step=1, unit="次 / 周", core="exercise_sessions_per_week")
add("intensity", "lifestyle", "通常的运动强度是？", "低强度|中等强度|高强度|目前不运动")
add("mood_rating", "lifestyle", "给最近的心理状态打个分吧", "1 · 很差|2 · 较差|3 · 一般|4 · 较好|5 · 很好")
add("bowel", "lifestyle", "平时排便的频率是？", "每天 1–2 次，规律|每天超过 3 次|每周少于 3 次|每周 3–5 次，规律")
add("stool", "lifestyle", "大部分时候，便便的形态更接近哪一种？", "硬块、难排出|长条、表面有裂痕|均匀柔软的长条|无固定外形的糊状|水状|不清楚")
add("sitting", "lifestyle", "每天大约坐着多久？", "少于 1 小时|1–4 小时|4–8 小时|8 小时以上", help="包含办公、看书、使用屏幕、驾车等。")
add("sun", "lifestyle", "每天是否有至少 20 分钟户外日照时间？", yesno, help="仅记录现状，不要求额外暴晒。")
add("winter", "lifestyle", "目前是否处于冬季，或住在高纬度地区？", yesno)
add("prostate", "health", "是否有前列腺疾病或相关病史？", {**yesno, "na": "不适用"})
add("uti", "health", "过去半年是否有尿路感染困扰？", yesno)
conditions = "血糖偏高|血压偏高|血脂偏高|胆固醇偏高|心脏问题|痛风 / 尿酸偏高|肾结石|严重肾脏疾病|甲状腺问题或病史|肠胃敏感|消化道疾病|严重肝脏疾病|血压偏低|缺铁性贫血|轻度脂肪肝|多囊卵巢综合征|高钙血症 / 高钙尿症|免疫系统疾病|哮喘等肺部疾病|胆囊疾病|血色素沉着病|同型半胱氨酸偏高|其他已知情况"
medications = "抗凝血药|抗生素|抗抑郁药|非典型抗精神病药|激素避孕药|非甾体抗炎药|利尿剂|抗糖尿病药|抗结核药|抗癌药|哮喘治疗药|降血压药|甲状腺激素药|镇静安眠药|溶栓药|抗癫痫药|水杨酸类药|抗惊厥药|降血脂药|免疫抑制药|抗酸药|其他药物 / 不清楚类别"
allergies = "牛奶|鸡蛋|鱼类|虾蟹贝类|坚果|花生|大豆|麦麸|紫外线|菊科植物|芒果|番茄|芹菜|葡萄|柠檬 / 柑橘|其他过敏原"
for id, text, choices in [("medical_conditions", "目前有哪些已知健康状况？", conditions), ("medications", "目前正在使用哪些类别的药物？", medications), ("allergies", "你有哪些已知过敏情况？", allergies), ("diagnosed_deficiencies", "是否曾被专业人士诊断营养素缺乏？", "维生素 A|维生素 B 族|维生素 C|维生素 D|维生素 E|钙|铁|锌|其他营养素")]:
    add(id, "health", text, {**{x: x for x in choices.split("|")}, "none": "以上均无"}, kind="multi", minimum_items=1, core=id, conversion="names", help="按已知事实选择。选择后沿用 Demo 的专业确认流程，不会据此诊断或声称完成药物相互作用检查。")
add("existing_supplements", "health", "目前是否正在使用补剂？", dict(none="没有", other="有真实补剂 / 成分不清楚", mock_omega3_fish="鱼源 Omega-3（模拟）", mock_omega3_algae="藻源 Omega-3（模拟）", mock_b12="B12（模拟）", mock_fiber="膳食纤维（模拟）", mock_multi_standard="基础营养组合（模拟）", mock_multi_vegan="纯素基础组合（模拟）"), kind="multi", minimum_items=1, core="existing_supplements", conversion="empty_none")

catalog = [("ashwagandha", "南非醉茄", "植物成分"), ("curcumin", "姜黄素", "植物成分"), ("iron", "铁", "矿物质"), ("algae", "海藻油", "脂肪酸"), ("gaba", "GABA", "其他成分"), ("vitamin_c", "维生素 C", "维生素"), ("carnitine", "左旋肉碱", "其他成分"), ("astaxanthin", "虾青素", "类胡萝卜素"), ("flavonoid", "柠檬黄酮", "植物成分"), ("hyaluronic", "透明质酸 / 神经酰胺", "复合成分"), ("grapeseed", "葡萄籽提取物", "植物成分"), ("selenium", "硒", "矿物质"), ("vitamin_d", "维生素 D3", "维生素"), ("probiotic", "益生菌复合配方", "微生物配方"), ("biotin", "生物素 / 锯棕榈", "复合成分"), ("bacopa", "假马齿苋", "植物成分"), ("fiber", "膳食纤维", "膳食成分"), ("glucosamine", "氨糖 / 软骨素", "复合成分"), ("calcium", "钙 / D3 / K2", "复合成分"), ("lutein", "叶黄素复合配方", "类胡萝卜素")]
data = dict(version="1.0.0", demo_only=True, stages=dict(basic="基本信息", goals="营养目标", lifestyle="生活习惯", health="身体状况"), goals=goals, questions=questions, reference_catalog=[dict(id=i, name=n, category=c, status="reference_only") for i,n,c in catalog])
(ROOT / "backend/app/data/wellness.json").write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print(f"Authored {len(questions)} questions, {len(catalog)} reference products")
