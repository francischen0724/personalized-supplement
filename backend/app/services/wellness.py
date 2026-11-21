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
        if q["core"] == "existing_supplements":
            value = list(value) + [label.name for label in state.profile.get(q["core"]).labels]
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
        if primary not in goals:
            primary = None
        if goals and q["id"] == "goals":
            # Detailed goals for the new questionnaire's demo expansion rules.
            updates["focus_areas"] = list(goals)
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


def score_dimensions(scoring, answers, eligible_ids):
    """Five demo habit dimensions: first version from key answers, refined by extras.

    Each answer maps to 0-100 by the config and a dimension averages what is known.
    `precision` says how the score was made: `estimated` (a stand-in answer or the
    default), `basic` (key answers only) or `refined` (at least one extra answer).
    """

    def value(item):
        answer = answers.get(item["q"])
        if answer is None:
            return None
        if "map" in item:
            return item["map"].get(str(answer))
        for low, high, points in item["ranges"]:
            if low <= float(answer) < high:
                return points
        return None

    result = []
    for dim in scoring["dimensions"]:
        basic = [v for v in map(value, dim["primary"]) if v is not None]
        extra = [v for v in map(value, dim["extra"]) if v is not None]
        left = [i["q"] for i in dim["extra"] if i["q"] not in answers and i["q"] in eligible_ids]
        values, precision = basic + extra, "refined" if extra else "basic"
        if not values:
            estimate = dim.get("estimate")
            stand_in = value(estimate) if estimate else None
            values = [stand_in] if stand_in is not None else []
            if not values and dim.get("default") is not None:
                values = [dim["default"]]
            precision = "estimated"
        score = math.floor(sum(values) / len(values) + 0.5) if values else None
        result.append(
            {
                "id": dim["id"],
                "label": dim["label"],
                "score": score,
                "precision": precision if score is not None else None,
                "refine_topic": dim.get("topic"),
                "refine_left": len(left),
                "basis": f"{len(basic) + len(extra)} 项回答"
                + ("，部分为估算" if precision == "estimated" else ""),
            }
        )
    return result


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
    # New questionnaire: five demo dimensions that always have a first-version score.
    scoring = schema_for(state).get("report_scoring")
    if scoring:
        dimensions = score_dimensions(scoring, answers, {q["id"] for q in questions})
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
        "score_note": scoring["note"]
        if scoring
        else "生活习惯演示分，不是健康诊断或营养充足度。四项等权；缺少任一维度时不计算总分。",
        "score_precision": None
        if not scoring
        else "refined"
        if all(d["precision"] == "refined" for d in dimensions)
        else "basic",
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


def answer_label(question, value):
    """How an answer reads to the user ("蛋奶素食", "165cm", "血压偏高、糖尿病")."""
    options = question.get("options", {})
    if isinstance(value, list):
        return "、".join(options.get(item, item) for item in value)
    return options.get(str(value), f"{value}{question.get('unit', '')}")


def _possible(source, answers):
    """Could this question apply once the answers it depends on are known?"""
    if source.get("goal"):
        return source["goal"] in answers.get("goals", [])
    for key, values in source.get("when", {}).items():
        if key in answers and answers[key] not in values:
            return False
    picked = source.get("selected_from")
    if picked and picked in answers and not any(k in answers[picked] for k in source["options"]):
        return False
    return True


def intake_catalog(state, answers=None, questions=None):
    """Primary and optional intake questions in group order, as the user would be asked them."""
    schema = schema_for(state)
    intake = schema.get("intake")
    if not intake:
        return []
    answers = effective_answers(state) if answers is None else answers
    questions = eligible_questions(state, answers) if questions is None else questions
    eligible = {q["id"]: q for q in questions}
    sources = {q["id"]: q for q in schema["questions"]}
    result = []
    for group in intake["groups"]:
        for role in ("questions", "optional"):
            for qid in group.get(role, []):
                source = sources[qid]
                if qid not in eligible and not _possible(source, answers):
                    continue
                result.append(
                    {
                        **copy.deepcopy(eligible.get(qid, source)),
                        "group": group["id"],
                        "primary": role == "questions",
                    }
                )
    return result


def intake_capture(state, batch=None):
    """Every question a grouped-intake message may answer, primary groups first.

    The model sees all of them so anything the user mentions can be captured. A question
    that does not apply yet (its goal or diet is unknown) may still become applicable from
    the same message; the server decides that after saving the answers it depends on.
    """
    schema = schema_for(state)
    eligible = {q["id"]: q for q in eligible_questions(state)}
    result, listed = [], set()
    for q in intake_catalog(state) + list((batch or {}).get("questions", [])):
        if q["id"] not in listed:
            listed.add(q["id"])
            result.append(q)
    for source in schema["questions"]:
        if source["id"] not in listed:
            listed.add(source["id"])
            result.append(copy.deepcopy(eligible.get(source["id"], source)))
    return result


def _holds(side, value):
    if value is None:
        return False
    values = value if isinstance(value, list) else [value]
    if "values" in side:
        return any(v in side["values"] for v in values)
    return any(isinstance(v, int | float) and v >= side["minimum"] for v in values)


def inconsistencies(state, saved, new):
    """Pairs of statements that cannot both be true, where at least one is new.

    `saved` are the effective saved answers and `new` the clear answers from this
    message. Returns (rule, sides) with each side as (question_id, value, is_new).
    """
    found = []
    for rule in (schema_for(state).get("intake") or {}).get("consistency", []):
        sides = []
        for key in ("a", "b"):
            qid = rule[key]["question"]
            is_new = qid in new and new[qid] != saved.get(qid)
            sides.append((qid, new[qid] if is_new else saved.get(qid), is_new))
        if any(is_new for _, _, is_new in sides) and all(
            _holds(rule[key], value) for key, (_, value, _) in zip(("a", "b"), sides, strict=True)
        ):
            found.append((rule, sides))
    return found


def vague_partners(state, new, vague):
    """New statements whose consistency partner was mentioned but unclear in this message.

    "我是蛋奶素，但每天吃两份肉" with the amount unclear could still contradict the diet,
    so the diet is not saved on its own either. Returns (rule, question_id, partner_id).
    """
    found = []
    for rule in (schema_for(state).get("intake") or {}).get("consistency", []):
        for key, other in (("a", "b"), ("b", "a")):
            qid, partner = rule[key]["question"], rule[other]["question"]
            if partner in vague and qid in new and _holds(rule[key], new[qid]):
                found.append((rule, qid, partner))
    return found


# Profile fields written by a question besides its own `core` field (see profile_updates).
DERIVED_FIELDS = {
    "diet_habit": {"diet_type"},
    "goals": {"selected_goals", "primary_goal", "focus_areas"},
    "priority": {"primary_goal"},
}


def check_intake(schema, rule_fields):
    """Configuration problems in grouped intake; empty when the intake is consistent.

    Every field the decision and safety rules read must be filled by a primary question,
    otherwise a first pack could be built while that field silently stays unknown.
    """
    intake = schema.get("intake")
    if not intake:
        return []
    problems = []
    questions = {q["id"]: q for q in schema["questions"]}
    primary = [qid for g in intake["groups"] for qid in g["questions"]]
    listed = primary + [qid for g in intake["groups"] for qid in g.get("optional", [])]
    unknown = [qid for qid in listed if qid not in questions]
    if unknown:
        problems.append(f"intake lists unknown questions: {unknown}")
    if len(listed) != len(set(listed)):
        problems.append("intake lists a question twice")
    covered = set()
    for qid in primary:
        q = questions.get(qid, {})
        if q.get("goal"):
            problems.append(f"{qid}: a goal-specific question cannot be primary")
        if q.get("core"):
            covered.add(q["core"])
        covered |= DERIVED_FIELDS.get(qid, set())
    missing = sorted(set(rule_fields) - covered)
    if missing:
        problems.append(f"rule fields without a primary question: {missing}")
    for rule in intake.get("consistency", []):
        for key in ("a", "b"):
            side = rule[key]
            q = questions.get(side["question"])
            if q is None:
                problems.append(f"{rule['id']}: unknown question {side['question']}")
            elif "values" in side and q["kind"] != "number":
                bad = [v for v in side["values"] if v not in q["options"]]
                if bad:
                    problems.append(f"{rule['id']}: unknown options {bad}")
            elif ("values" in side) == ("minimum" in side):
                problems.append(f"{rule['id']}: a side needs values or a minimum")
    for key in ("prompt", "topics", "example"):
        if intake.get("opening") is not None and not intake["opening"].get(key):
            problems.append(f"opening needs {key}")
    styles = intake.get("styles") or {}
    if styles and intake.get("default_style") not in styles:
        problems.append("default_style must be one of styles")
    for key, style in styles.items():
        for field in ("label", "batch_size", "max_sentences", "max_chars"):
            if not style.get(field):
                problems.append(f"style {key} needs {field}")
    goals_question = questions.get("goals", {})
    known_goals = intake.get("goal_keywords", {})
    missing_goals = [g for g in goals_question.get("options", {}) if g not in known_goals]
    if known_goals and missing_goals:
        problems.append(f"goals without keywords: {missing_goals}")
    lacking = [qid for qid in primary if qid in questions and not questions[qid].get("explain")]
    if lacking:
        problems.append(f"primary questions without an explanation: {lacking}")
    refine = intake.get("refine")
    if refine:
        in_topics = []
        for topic in refine["topics"]:
            for key in ("id", "label", "hint", "prompt"):
                if not topic.get(key):
                    problems.append(f"refine topic {topic.get('id')} needs {key}")
            in_topics += topic.get("questions", [])
        unknown = [qid for qid in in_topics if qid not in questions]
        if unknown:
            problems.append(f"refine topics list unknown questions: {unknown}")
        # Every question stays reachable: primary, a goal follow-up, or in a topic.
        stranded = [
            qid
            for qid, q in questions.items()
            if qid not in primary and not q.get("goal") and qid not in in_topics
        ]
        if stranded:
            problems.append(f"questions outside primary and refine topics: {stranded}")
    return problems


def goal_intended(schema, text, goal):
    """Strict goals: a goal counts only where the user says they want to work on it.

    The text is split into clauses; some clause must name the goal and also carry an
    intent word ("想改善睡眠", "精力优先", "I want better sleep"). A symptom on its own
    ("最近肠胃不太好") is not a goal; the reply offers to add it instead.
    """
    import re

    intake = schema.get("intake") or {}
    keywords = intake.get("goal_keywords", {}).get(goal)
    if not keywords:
        return True
    intents = intake.get("goal_intent_words", [])
    # "最关注睡眠，其次精力": a clause after an intent clause in the same sentence that
    # starts with a follow word ("其次", "还有就是") keeps that intent.
    follows = tuple(intake.get("goal_follow_words", []))
    labels = next(
        (q.get("options", {}) for q in schema.get("questions", []) if q["id"] == "goals"), {}
    )
    goal_words = sorted(
        {k.lower() for words in intake.get("goal_keywords", {}).values() for k in words}
        | {part.strip().lower() for label in labels.values() for part in label.split("/")},
        key=len, reverse=True,
    )
    for sentence in re.split(r"[。！!？?\n]", text.lower()):
        intended = False
        for clause in re.split(r"[，,；;、]", sentence):
            clause = clause.strip()
            named = any(k.lower() in clause for k in keywords)
            wanted = any(w in clause for w in intents)
            # A bare list continues the preceding intent ("想关注睡眠、精力和免疫力").
            # Other clauses, including symptoms and negations, are not bare lists.
            rest = clause
            rest = re.sub("|".join(re.escape(word) for word in goal_words), "", rest)
            bare_list = not re.sub(r"以及|还有|和|与|及|\band\b|\s|&", "", rest)
            follows_intent = intended and (
                bare_list or (follows and clause.startswith(follows))
            )
            if named and (wanted or follows_intent):
                return True
            intended = wanted or bool(follows_intent)
    return False


def intake_style(state):
    """The reply style in effect: questions per round and reply length."""
    intake = schema_for(state).get("intake") or {}
    styles = intake.get("styles") or {}
    key = state.intake_style if state.intake_style in styles else intake.get("default_style")
    if key not in styles:
        return None, {"batch_size": intake.get("batch_size", 4)}
    return key, styles[key]


def _take(missing, group_of, size):
    """Ask what is unclear first, then the next group; never leave one question on its own."""
    batch, groups = [], []
    for qid in missing:
        if len(batch) >= size:
            break
        group = group_of[qid]
        if groups and group != groups[-1] and len(batch) > 1:
            break
        batch.append(qid)
        if group not in groups:
            groups.append(group)
    return batch, groups


def intake_state(state, answers=None, questions=None):
    """Deterministic grouped intake: which questions to ask together next, and primary progress.

    The language model never decides what to ask. Primary questions come first, in group
    order, up to `batch_size` at a time. Questions that stayed unanswered or unclear are
    asked again together with the next ones, at most `max_retries` times, after which the
    question is shown on its own with its options.
    """
    schema = schema_for(state)
    intake = schema.get("intake")
    if not intake:
        return None
    answers = effective_answers(state) if answers is None else answers
    questions = eligible_questions(state, answers) if questions is None else questions
    eligible = {q["id"]: q for q in questions}
    catalog = intake_catalog(state, answers, questions)
    primary = [q for q in catalog if q["primary"]]
    unclear = state.wellness_unclear
    style_key, style = intake_style(state)
    size, retries = style["batch_size"], intake["max_retries"]
    groups = {g["id"]: g for g in intake["groups"]}
    primary_missing = [q["id"] for q in primary if q["id"] not in answers]
    if primary_missing:
        phase, missing = "primary", primary_missing
        group_of = {q["id"]: q["group"] for q in primary}
        labels = {gid: g["label"] for gid, g in groups.items()}
        prompts = {gid: g["prompt"] for gid, g in groups.items()}
    else:
        # Primary questions are in: nothing more is asked until the user picks a topic.
        topics = refine_topics(state, answers, questions)
        active = next((t for t in topics if t["id"] == state.intake_refine), None)
        phase = "more"
        missing = active["missing"] if active else []
        missing = [qid for qid in missing if qid not in state.wellness_declined]
        group_of = {qid: active["id"] for qid in missing}
        labels = {active["id"]: active["label"]} if active else {}
        prompts = {active["id"]: active["prompt"]} if active else {}
    batch = None
    ignored = state.wellness_ignored
    max_ignored = intake.get("max_ignored")
    forced = next(
        (qid for qid in missing if qid in eligible and unclear.get(qid, 0) > retries), None
    )
    skipped = [
        qid
        for qid in missing
        if qid in eligible and max_ignored and ignored.get(qid, 0) >= max_ignored
    ]
    opening = intake.get("opening")
    # Before anything is known, invite one open self-introduction across all groups;
    # the model may fill any primary question from it, and only gaps are asked after.
    if (
        opening
        and phase == "primary"
        and not state.intake_opened
        and len(primary_missing) == len(primary)
        and not unclear
    ):
        first = intake["groups"][0]["id"]
        ids = [qid for qid in missing if group_of[qid] == first]
        items = [q for q in catalog if q["id"] in ids]
        batch = {
            "kind": "opening",
            "phase": phase,
            "group": first,
            "label": labels[first],
            "prompt": opening["prompt"],
            "topics": opening["topics"],
            "example": opening["example"],
            "anchor_id": next(qid for qid in ids if qid in eligible),
            "questions": [{**q, "retry": False} for q in items],
            "optional": [],
        }
        missing = []
    elif forced:
        ids, prompt, kind = [forced], intake["single_prompt"], "single"
    elif skipped:
        ids, kind = skipped[:size], "group"
        prompt = intake.get("ignored_prompt", intake["mixed_prompt"])
    elif missing:
        retry = [qid for qid in missing if unclear.get(qid, 0)]
        fresh = [qid for qid in missing if not unclear.get(qid, 0)]
        ids = retry[:size]
        if len(ids) < size and fresh:
            ids += _take(fresh, group_of, size - len(ids))[0]
        used = list(dict.fromkeys(group_of[qid] for qid in ids))
        if all(unclear.get(qid, 0) for qid in ids):
            prompt = intake["retry_prompt"]
        elif len(used) == 1:
            prompt = prompts[used[0]]
        else:
            prompt = intake["mixed_prompt"]
        kind = "group"
    if missing:
        if phase == "primary":
            items = [q for q in catalog if q["id"] in ids]
        else:
            items = [copy.deepcopy(eligible[qid]) for qid in ids if qid in eligible]
        items.sort(key=lambda q: ids.index(q["id"]))
        anchor = next((qid for qid in ids if qid in eligible), None)
        current = group_of[next((qid for qid in ids if not unclear.get(qid, 0)), ids[0])]
        optional = []
        if phase == "primary" and kind == "group":
            optional = [
                q
                for q in catalog
                if not q["primary"]
                and q["group"] in {group_of[qid] for qid in ids if not unclear.get(qid, 0)}
                and q["id"] not in answers
                and q["id"] in eligible
                and q["id"] not in state.wellness_declined
            ]
        if anchor:
            batch = {
                "kind": kind,
                "phase": phase,
                "group": current,
                "label": labels[current],
                "prompt": prompt,
                "anchor_id": anchor,
                "questions": [
                    {
                        **q,
                        "retry": bool(unclear.get(q["id"], 0)),
                        "asked_about": q["id"] in state.intake_asked_about,
                        "skipped": q["id"] in skipped,
                        # Asked last round but not mentioned: the chat reminds what is left.
                        "missed": bool(ignored.get(q["id"], 0)),
                    }
                    for q in items
                ],
                "optional": optional,
            }
    # After the key questions, with no topic asked: a "free" round. Nothing is asked, but
    # whatever the user mentions is still captured the same way.
    if batch is None and not primary_missing:
        # A question the last reply asked again (mentioned but unclear) stays the focus,
        # so a short answer like "6h" is read against it. It drops out once answered,
        # declined, or passed over `max_ignored` times.
        pending = [
            qid
            for qid, count in unclear.items()
            if count
            and qid in eligible
            and qid not in answers
            and qid not in state.wellness_declined
            and not (max_ignored and ignored.get(qid, 0) >= max_ignored)
        ][:size]
        batch = {
            "kind": "free",
            "phase": "more",
            "group": None,
            "label": "",
            "prompt": "",
            "anchor_id": pending[0] if pending else next(iter(eligible)),
            "questions": [
                {
                    **copy.deepcopy(eligible[qid]),
                    "retry": True,
                    "asked_about": qid in state.intake_asked_about,
                    "skipped": False,
                }
                for qid in pending
            ],
            "optional": [],
        }
    group_progress = [
        {
            "id": g["id"],
            "label": g["label"],
            "total": sum(1 for q in primary if q["group"] == g["id"]),
            "answered": sum(1 for q in primary if q["group"] == g["id"] and q["id"] in answers),
            "question_ids": [q["id"] for q in primary if q["group"] == g["id"]],
        }
        for g in intake["groups"]
    ]
    return {
        "groups": group_progress,
        "primary_total": len(primary),
        "primary_answered": len(primary) - len(primary_missing),
        "primary_complete": not primary_missing,
        "remaining": len(missing) if phase == "more" else len(primary_missing),
        "batch": batch,
        "pack_built": state.intake_pack_built,
        "style": style_key,
        "styles": [{"id": k, "label": v["label"]} for k, v in intake.get("styles", {}).items()],
        "refine": None
        if primary_missing or not intake.get("refine")
        else {
            "prompt": intake["refine"]["prompt"],
            "active": state.intake_refine,
            "topics": [
                {k: t[k] for k in ("id", "kind", "label", "hint", "prompt", "total")}
                | {"remaining": len(t["missing"])}
                for t in refine_topics(state, answers, questions)
            ],
        },
    }


def refine_topics(state, answers=None, questions=None):
    """Optional topics after the first pack, each with its still-unanswered questions.

    `kind: "advisor"` topics (budget) have no questions: the user talks to the Advisor.
    `kind: "goals"` collects the follow-up questions of the goals the user chose.
    """
    schema = schema_for(state)
    refine = (schema.get("intake") or {}).get("refine")
    if not refine:
        return []
    answers = effective_answers(state) if answers is None else answers
    questions = eligible_questions(state, answers) if questions is None else questions
    eligible = [q["id"] for q in questions]
    goal_labels = schema["goals"]
    chosen = [g for g in answers.get("goals", []) if g in goal_labels]
    result = []
    for topic in refine["topics"]:
        kind = topic.get("kind", "questions")
        if kind == "goals":
            ids = [q["id"] for q in questions if q.get("goal") in chosen]
            names = " / ".join(goal_labels[g] for g in chosen)
            label = topic["label"].format(goals=names)
            prompt = topic["prompt"].format(goals=names)
        else:
            listed = topic.get("questions", [])
            ids = [qid for qid in eligible if qid in listed]
            ids.sort(key=listed.index)
            label, prompt = topic["label"], topic["prompt"]
        if kind != "advisor" and not ids:
            continue
        if topic.get("hint_from_questions"):
            # "前列腺、泌尿方面" only for whom both apply: the hint names what is asked.
            shorts = {q["id"]: q.get("short") or q["text"] for q in questions}
            topic = {**topic, "hint": "、".join(shorts[qid] for qid in ids if qid in shorts)}
        result.append(
            {
                **topic,
                "kind": kind,
                "label": label,
                "prompt": prompt,
                "question_ids": ids,
                "total": len(ids),
                "missing": [
                    qid for qid in ids if qid not in answers and qid not in state.wellness_declined
                ],
            }
        )
    return result


def form_plan(state, answers=None, questions=None):
    """The standard questionnaire asks the same way as grouped intake, one question at a time.

    Key questions come first in intake group order; once they are answered the user
    reaches the same checkpoint (see the first pack, or pick a topic). `order` is the
    whole questionnaire for "answer everything": key and optional group questions,
    then each topic, then anything left, skipping questions the user declined.
    """
    schema = schema_for(state)
    if not schema.get("intake"):
        return None
    answers = effective_answers(state) if answers is None else answers
    questions = eligible_questions(state, answers) if questions is None else questions
    eligible = [q["id"] for q in questions]
    catalog = [q for q in intake_catalog(state, answers, questions) if q["id"] in eligible]
    primary = [q["id"] for q in catalog if q["primary"]]
    group_of = {q["id"]: q["group"] for q in catalog}
    topics = refine_topics(state, answers, questions)
    order = list(primary) + [q["id"] for q in catalog if not q["primary"]]
    for topic in topics:
        order += topic.get("question_ids", [])
    order += eligible
    order = list(dict.fromkeys(qid for qid in order if qid in eligible))
    declined = set(state.wellness_declined)
    primary_missing = [qid for qid in primary if qid not in answers]
    active = next((t for t in topics if t["id"] == state.intake_refine), None)
    if primary_missing:
        phase, upcoming = "primary", primary_missing[0]
    elif active and active["missing"]:
        phase, upcoming = "topic", active["missing"][0]
    else:
        phase, upcoming = "checkpoint", None
    return {
        "phase": phase,
        "next_question_id": upcoming,
        "topic": active["id"] if active else None,
        "order": order,
        "primary_ids": primary,
        "group_of": group_of,
        "remaining": [qid for qid in order if qid not in answers and qid not in declined],
    }


def wellness_view(state):
    schema = schema_for(state)
    all_answers = effective_answers(state)
    questions = eligible_questions(state, all_answers)
    answers = {q["id"]: all_answers[q["id"]] for q in questions if q["id"] in all_answers}
    missing = [q["id"] for q in questions if q["id"] not in answers]
    return {
        "intake": intake_state(state, all_answers, questions),
        "form": form_plan(state, all_answers, questions),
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


def report_summary(state):
    """The report as the Advisor may explain it: scores, which answers fed each one,
    and how it is computed. A demo score, never a diagnosis."""
    schema = schema_for(state)
    all_answers = effective_answers(state)
    questions = eligible_questions(state, all_answers)
    answers = {q["id"]: all_answers[q["id"]] for q in questions if q["id"] in all_answers}
    report = build_report(state, answers, questions)
    by_id = {q["id"]: q for q in questions}
    fed = {}
    for dim in (schema.get("report_scoring") or {}).get("dimensions", []):
        fed[dim["id"]] = [
            by_id[item["q"]].get("short") or by_id[item["q"]]["text"]
            for item in dim["primary"] + dim["extra"]
            if item["q"] in answers and item["q"] in by_id
        ]
    return {
        "score": report["score"],
        "score_precision": report["score_precision"],
        "score_note": report["score_note"],
        "method": "总分是各项等权平均；每一项把相关回答换算成 0–100 分后取平均，"
        "缺少回答时用估算或默认值（precision=estimated）。只是生活习惯演示分，不是诊断。",
        "dimensions": [
            {
                "label": d["label"],
                "score": d["score"],
                "precision": d["precision"],
                "basis": d["basis"],
                "from_answers": fed.get(d.get("id"), []),
            }
            for d in report["dimensions"]
        ],
        "bmi": report["bmi"],
        "goals": report["goals"],
        "primary_goal": report["primary_goal"],
    }
