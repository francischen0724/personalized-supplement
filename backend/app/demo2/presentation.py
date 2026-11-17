"""Localized structured messages; raw evidence and persisted old turns remain intact."""

from app.demo2.models import Copy


def text_question(text):
    """Adapt the draft upload prompt to the currently available text input."""
    if text.zh == "可以上传这些产品的正面和完整成分标签，或手动填写产品名称与版本吗？":
        return Copy(
            zh="请填写正在使用的补剂名称与规格，也可以直接输入标签上的文字。",
            en="Please type the names and specifications of your current supplements. "
            "You can also type the text from their labels.",
        )
    return text


def edit_text(fields, values):
    lines = {"zh": [], "en": []}
    for key, value in values.items():
        field = fields[key]
        items = value if isinstance(value, list) else [value]
        for lang, label, options in (
            ("zh", field.label, field.options),
            ("en", field.label_en, field.options_en),
        ):
            formatted = "; ".join(options.get(str(v), str(v)) for v in items)
            lines[lang].append(f"{label}: {formatted}")
    return Copy(zh="\n".join(lines["zh"]), en="\n".join(lines["en"]))


def localized_turn(turn, fields):
    if turn.display_text or turn.status != "completed":
        return turn
    skip = {
        "不清楚 / I don't know": Copy(zh="不清楚", en="I don't know"),
        "暂不提供 / Prefer not to say": Copy(zh="暂不提供", en="Prefer not to say"),
    }
    if turn.text in skip:
        return turn.model_copy(update={"display_text": skip[turn.text]})
    # Only the exact old generated edit format qualifies. Never translate free text,
    # use current values to relabel history, or write back into stored evidence.
    if turn.reply.zh != "已保存你的填写。":
        return turn
    lines = {"zh": [], "en": []}
    for line in turn.text.splitlines():
        field = next(
            (f for f in fields.values() if line.startswith(f"{f.label} / {f.label_en}: ")),
            None,
        )
        if not field:
            return turn
        value = line[len(f"{field.label} / {field.label_en}: ") :]
        zh_value, en_value = value, value
        for key, label in field.options.items():
            pair = f"{label} / {field.options_en[key]}"
            if value == pair:
                zh_value, en_value = label, field.options_en[key]
                break
        lines["zh"].append(f"{field.label}: {zh_value}")
        lines["en"].append(f"{field.label_en}: {en_value}")
    return turn.model_copy(
        update={"display_text": Copy(zh="\n".join(lines["zh"]), en="\n".join(lines["en"]))}
    )
