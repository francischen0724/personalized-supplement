"""Expanded self-report questionnaire and transparent demo report.

This is not a nutrition recommendation engine. Bound answers use the existing
profile command path; supplemental answers never add products or dosage rules.
"""

import copy
import json
import math
from pathlib import Path

from app.repository import ServiceError

CATALOG = json.loads((Path(__file__).parents[1] / "data/wellness.json").read_text("utf-8"))
SCORE_VERSION = "abl-habits-demo-1"


def schema_for(state):
    return state.wellness_schema or CATALOG


def core_value(state, key):
    field = state.profile.get(key)
    return field.value if field.status == "known" and field.confirmed else None


def effective_answers(state):
    answers = copy.deepcopy(state.wellness_answers)
    for q in schema_for(state)["questions"]:
        if not q.get("core"):
            continue
        value = core_value(state, q["core"])
        if value is None:
            answers.pop(q["id"], None)
            continue
        conversion = q.get("conversion")
        if conversion == "boolean":
            value = "true" if value else "false"
        elif conversion in {"names", "empty_none"}:
            # Keep user-supplied names, including names outside the option catalog.
            value = value or ["none"]
        answers[q["id"]] = value
    # A chat correction is authoritative, even if a previous survey answer differs.
    diet = core_value(state, "diet_type")
    if diet in {"vegan", "vegetarian"}:
        answers["diet_habit"] = diet
    elif diet == "omnivore" and answers.get("diet_habit") in {None, "vegan", "vegetarian"}:
        answers["diet_habit"] = "balanced"
    # The broad core goals cannot reconstruct thirteen detailed survey goals.
    # If chat edits them, ask for the detailed selection again instead of showing
    # an older goal as the user's current priority.
    if "goals" in answers:
        expected = {"basic_nutrition"}
        if any(g in answers["goals"] for g in ("sleep", "energy")):
            expected.add("sleep_energy")
        if set(core_value(state, "selected_goals") or []) != expected:
            answers.pop("goals", None)
            answers.pop("priority", None)
        elif "priority" in answers:
            primary = (
                "sleep_energy" if answers["priority"] in {"sleep", "energy"} else "basic_nutrition"
            )
            if core_value(state, "primary_goal") != primary:
                answers.pop("priority", None)
    if answers.get("priority") not in answers.get("goals", []):
        answers.pop("priority", None)
    return answers


def eligible_questions(state, answers=None):
    answers = effective_answers(state) if answers is None else answers
    result = []
    for source in schema_for(state)["questions"]:
        if source.get("goal") and source["goal"] not in answers.get("goals", []):
            continue
        if any(answers.get(key) not in values for key, values in source.get("when", {}).items()):
            continue
        q = copy.deepcopy(source)
        if q.get("selected_from"):
            q["options"] = {
                k: v for k, v in q["options"].items() if k in answers.get(q["selected_from"], [])
            }
            if not q["options"]:
                continue
        # Display already recorded free-text health names as editable choices.
        if q.get("conversion") in {"names", "empty_none"}:
            for value in answers.get(q["id"], []):
                q["options"].setdefault(value, value)
        result.append(q)
    return result


def validate_answer(q, value):
    valid = False
    if q["kind"] == "number":
        valid = (
            type(value) in {int, float}
            and math.isfinite(value)
            and q["minimum"] <= value <= q["maximum"]
            and math.isclose(value / q.get("step", 1), round(value / q.get("step", 1)))
        )
    elif q["kind"] == "single":
        valid = isinstance(value, str) and value in q["options"]
    elif isinstance(value, list) and all(isinstance(v, str) for v in value):
        valid = (
            q.get("minimum_items", 1) <= len(value) <= q.get("maximum_items", 30)
            and len(set(value)) == len(value)
            and all(v in q["options"] for v in value)
            and not ("none" in value and len(value) > 1)
        )
    if not valid:
        raise ServiceError(422, "INVALID_WELLNESS_ANSWER", "请按当前题目的选项或范围填写。")


def profile_updates(state, q, value):
    updates = {}
    if q.get("core"):
        converted = value
        if q.get("conversion") == "boolean":
            converted = value == "true"
        elif q.get("conversion") in {"names", "empty_none"}:
            converted = [] if value == ["none"] else value
        updates[q["core"]] = converted
    if q["id"] == "diet_habit":
        updates["diet_type"] = value if value in {"vegan", "vegetarian"} else "omnivore"
    if q["id"] in {"goals", "priority"}:
        goals = state.wellness_answers.get("goals", [])
        mapped = ["basic_nutrition"]
        if any(g in goals for g in ["sleep", "energy"]):
            mapped.append("sleep_energy")
        primary = state.wellness_answers.get("priority")
        updates.update(
            selected_goals=mapped,
            primary_goal="sleep_energy" if primary in {"sleep", "energy"} else "basic_nutrition",
        )
    # Explicit self-reported scope signals must never be hidden in supplemental data.
    extra = {
        "prostate": "前列腺问题（自述）",
        "uti": "尿路问题（自述）",
        "conceiving": "备孕（需专业确认）",
    }
    clinical = {
        "skin_body": {"eczema": "湿疹 / 皮炎（目标自述）"},
        "eye_symptoms": {"2": "黄斑问题 / 炎症（目标自述）", "3": "老花 / 白内障（目标自述）"},
        "bone_symptoms": {
            "osteoporosis": "骨质疏松（目标自述）",
            "fracture": "骨折恢复（目标自述）",
        },
        "heart_symptoms": {
            "bp": "血压偏高（目标自述）",
            "cholesterol": "胆固醇偏高（目标自述）",
            "palpitation": "心悸（目标自述）",
        },
    }
    if q["id"] in {*extra, *clinical, "medical_conditions"}:
        conditions = updates.get("medical_conditions", core_value(state, "medical_conditions"))
        reported = [
            label for key, label in extra.items() if state.wellness_answers.get(key) == "yes"
        ]
        reported += [
            label
            for key, options in clinical.items()
            for option, label in options.items()
            if option in state.wellness_answers.get(key, [])
        ]
        derived = {
            *extra.values(),
            *(label for options in clinical.values() for label in options.values()),
        }
        if conditions is not None or reported:
            conditions = [c for c in (conditions or []) if c not in derived]
            conditions += reported
            updates["medical_conditions"] = list(dict.fromkeys(conditions))
    return {key: val for key, val in updates.items() if core_value(state, key) != val}


def build_report(state, answers, questions):
    """Equal-weight illustration of self-reported habits, never a clinical score."""

    def mean(values):
        return (
            math.floor(sum(values) / len(values) + 0.5)
            if values and all(v is not None for v in values)
            else None
        )

    def scale(key, points):
        val = answers.get(key)
        return points.get(str(val)) if val is not None else None

    exercise = core_value(state, "exercise_sessions_per_week")
    dimensions = [
        {
            "id": "diet",
            "label": "饮食习惯",
            "score": mean(
                [
                    scale("fruit", {"0": 20, "1": 60, "2": 90, "3": 90}),
                    scale("vegetables", {"0": 20, "1": 60, "2": 90, "3": 90}),
                    scale("diet_variety", {"limited": 40, "varied": 90}),
                ]
            ),
            "basis": (
                "水果、蔬菜各按四档映射为 20/60/90/90；"
                "多样性单一/多样为 40/90；三项取平均并四舍五入"
            ),
        },
        {
            "id": "rest",
            "label": "作息感受",
            "score": scale("sleep_rating", {str(i): (i + 1) * 20 for i in range(5)}),
            "basis": "睡眠自评分 1–5 × 20",
        },
        {
            "id": "activity",
            "label": "活动频率",
            "score": None if exercise is None else min(100, int(exercise) * 20),
            "basis": "每周运动次数 × 20，最高 100；未衡量强度与时长",
        },
        {
            "id": "mood",
            "label": "情绪感受",
            "score": scale("mood_rating", {str(i): (i + 1) * 20 for i in range(5)}),
            "basis": "情绪自评分 1–5 × 20；不是心理健康筛查",
        },
    ]
    tasks, diet_tips, routine_tips, concerns, reminders = [], [], [], [], []

    def item(title, text, source):
        return {"title": title, "text": text, "source": source}

    if answers.get("fruit") in {"0", "1"} or answers.get("vegetables") in {"0", "1"}:
        diet_tips.append(
            item(
                "留意餐盘里的植物性食物",
                "今天记录一餐的蔬菜、水果与主食，看看种类是否单一。",
                "水果与蔬菜摄入回答",
            )
        )
        tasks.append(
            item("拍下或记下今天的一餐", "先观察自己的搭配，再挑一个容易坚持的小改变。", "饮食记录")
        )
    if answers.get("water") in {"0", "1"}:
        tasks.append(
            item(
                "记录今天喝了多少水",
                "把水杯放在容易看见的地方。若有医嘱限制饮水，按医嘱安排。",
                "饮水量回答",
            )
        )
        concerns.append(
            item(
                "饮水习惯值得留意", "你选择了较少的饮水量；这不能判断肾脏疾病或脱水。", "饮水量回答"
            )
        )
    if core_value(state, "diet_variety") == "limited":
        diet_tips.append(
            item(
                "看看是否总在吃相同几种食物",
                "列出一周最常吃的食物，优先从日常饮食的多样性开始观察。",
                "饮食多样性回答",
            )
        )
    sleep = core_value(state, "sleep_hours")
    if sleep is not None and sleep < 7:
        routine_tips.append(
            item(
                "给睡眠留出固定时段",
                "记录入睡、起床时间及醒来后的感受，留意作息是否稳定。",
                "你填写的睡眠时长",
            )
        )
        tasks.append(item("今晚记录一次作息", "明早补上醒来后的感受，方便下一次回顾。", "睡眠记录"))
    if exercise is not None and exercise < 3:
        routine_tips.append(
            item(
                "从可安排的活动开始",
                "在日程中留一个适合自己的活动时段；有不适或活动限制时先咨询专业人士。",
                "每周运动次数",
            )
        )
    if answers.get("stress") in {"2", "3"} or answers.get("mood_rating") in {"0", "1"}:
        tasks.append(
            item(
                "给自己一个短暂的休息时段",
                "记下今天让你紧张的事情，以及让你放松的一件小事。",
                "压力或情绪自评",
            )
        )
        concerns.append(
            item(
                "你报告了压力或情绪困扰",
                "本报告不作心理诊断。若困扰持续或影响生活，可向专业人士求助。",
                "压力或情绪自评",
            )
        )
    for key, title in [
        ("medications", "用药信息需专业核对"),
        ("medical_conditions", "已报告的健康情况"),
        ("allergies", "请留意已报告的过敏"),
        ("diagnosed_deficiencies", "已诊断的缺乏需专业指导"),
    ]:
        values = core_value(state, key)
        if values:
            reminders.append(
                item(
                    title,
                    "、".join(values) + "。当前 Demo 不提供针对这些情况的自动补剂配置。",
                    "已记录个人资料",
                )
            )
    if core_value(state, "existing_supplements"):
        reminders.append(
            item(
                "已有补剂也需要一起核对",
                "保留产品标签与用量记录，便于专业人士核对重复成分；演示组合不能替代这一步。",
                "已有补剂回答",
            )
        )
    if core_value(state, "pregnancy_lactation_status") in {"pregnant", "breastfeeding"}:
        reminders.append(
            item(
                "孕期或哺乳期需要进一步确认",
                "当前 Demo 暂缓自动配置，请与专业人士讨论实际补充计划。",
                "孕期 / 哺乳期回答",
            )
        )
    goals = answers.get("goals", [])
    goal_labels = schema_for(state)["goals"]
    labels = [goal_labels[g] for g in goals]
    observations = []
    for q in questions:
        value = answers.get(q["id"])
        if q.get("goal") and value is not None:
            selected = value if isinstance(value, list) else [value]
            observations.append(
                item(
                    q["text"],
                    "、".join(q["options"].get(v, str(v)) for v in selected),
                    goal_labels[q["goal"]],
                )
            )
    # Practical recording prompts, not inferred diagnoses or supplement indications.
    goal_actions = {
        "skin": ("记录皮肤变化", "记下出现变化的部位、时间，以及近期护肤和生活习惯的变化。"),
        "body": (
            "回顾自己的身材管理目标",
            "记录一周的用餐和活动安排，避免只用一天的体重评价进展。",
        ),
        "energy": ("记下精力起伏的时段", "同时记录前一晚睡眠、用餐和工作安排，便于之后比较。"),
        "sleep": ("记录睡眠与醒来感受", "把入睡、夜醒、起床时间放在一起回顾。"),
        "immune": ("整理近期不适记录", "记下出现时间、持续天数和是否影响日常活动。"),
        "gut": ("记录消化与排便感受", "同时记录食物和时间；持续不适时带着记录咨询专业人士。"),
        "brain": ("留意专注力的变化", "记录容易分心的时段、任务和睡眠情况。"),
        "mood": ("给自己留一个放松时段", "写下压力来源和有帮助的应对方式。"),
        "hair": ("记录头发与指甲的变化", "记录持续时间与近期习惯变化，避免仅凭外观判断缺乏。"),
        "eye": ("记录屏幕使用与眼部感受", "给连续用屏安排休息；持续不适或视力变化时咨询专业人士。"),
        "sport": ("记下运动后的感受", "记录活动类型、强度和恢复感受，按自身能力安排下一次活动。"),
        "bone": ("记录关节与活动感受", "留意什么活动会引起不适，持续困扰时咨询专业人士。"),
        "heart": (
            "整理已知检查与生活记录",
            "把已知的检查结果和用药资料留给专业人士核对，不自行调整药物。",
        ),
    }
    ordered_goals = sorted(goals, key=lambda g: g != answers.get("priority"))
    tasks = [item(*goal_actions[g], goal_labels[g]) for g in ordered_goals] + tasks
    if answers.get("smoking") not in {None, "0"} or answers.get("secondhand") == "yes":
        concerns.append(
            item(
                "你报告了烟草接触",
                "记录吸烟或二手烟接触场景，可向专业人士了解减少暴露的方法。",
                "烟草相关回答",
            )
        )
    if answers.get("alcohol") in {"2", "3"}:
        diet_tips.append(
            item(
                "留意饮酒频率",
                "把饮酒时间、种类与数量记下来；本报告不提供所谓安全饮酒额度。",
                "饮酒频率回答",
            )
        )
    if core_value(state, "late_caffeine") is True:
        routine_tips.append(
            item("观察咖啡因与作息的关系", "记录饮用时间与当晚的睡眠感受。", "临睡前咖啡因回答")
        )
    if answers.get("sitting") in {"2", "3"}:
        routine_tips.append(
            item("给久坐安排间歇", "在适合自己的时段起身活动，记录是否容易坚持。", "久坐时长回答")
        )
    if not labels:
        names = {
            "basic_nutrition": "基础营养",
            "sleep_energy": "睡眠与精力",
            "dietary_preferences": "饮食偏好",
        }
        labels = [names.get(g, g) for g in (core_value(state, "selected_goals") or [])]
    if not tasks:
        tasks.append(
            item(
                "记录一天的饮食、作息与感受",
                "把最想改善的一件事写下来，下一次回顾时再比较。",
                "通用记录建议",
            )
        )
    if not diet_tips:
        diet_tips.append(
            item(
                "从日常饮食记录开始",
                "记录食物种类、用餐时间和已有饮食限制。信息不足时不推断营养缺乏。",
                "通用记录建议",
            )
        )
    if not routine_tips:
        routine_tips.append(
            item(
                "回顾一周的生活节奏", "记录睡眠和活动安排，选择容易持续的日常习惯。", "通用记录建议"
            )
        )
    height, weight = answers.get("height"), answers.get("weight")
    return {
        "version": SCORE_VERSION,
        "profile_version": state.profile.version,
        "survey_revision": state.wellness_revision,
        "schema_version": schema_for(state)["version"],
        "run_id": state.current_run_id,
        "demo_only": True,
        "score": mean([d["score"] for d in dimensions]),
        "dimensions": dimensions,
        "score_note": (
            "生活习惯演示分，不是健康诊断或营养充足度。四项等权；缺少任一维度时不计算总分。"
        ),
        "bmi": round(weight / (height / 100) ** 2, 1) if height and weight else None,
        "goals": labels,
        "primary_goal": goal_labels.get(answers.get("priority"))
        or {
            "basic_nutrition": "基础营养",
            "sleep_energy": "睡眠与精力",
            "dietary_preferences": "饮食偏好",
        }.get(core_value(state, "primary_goal")),
        "daily_tasks": tasks[:3],
        "goal_observations": observations,
        "concerns": concerns,
        "reminders": reminders,
        "diet_tips": diet_tips,
        "routine_tips": routine_tips,
        "answered_count": sum(q["id"] in answers for q in questions),
        "question_count": len(questions),
    }


def wellness_view(state):
    schema = schema_for(state)
    all_answers = effective_answers(state)
    questions = eligible_questions(state, all_answers)
    answers = {q["id"]: all_answers[q["id"]] for q in questions if q["id"] in all_answers}
    missing = [q["id"] for q in questions if q["id"] not in answers]
    return {
        "schema_version": schema["version"],
        "revision": state.wellness_revision,
        "stages": schema["stages"],
        "questions": questions,
        "answers": answers,
        "next_question_id": missing[0] if missing else None,
        "complete": not missing,
        "report": build_report(state, answers, questions),
        "reference_catalog": schema["reference_catalog"],
    }
