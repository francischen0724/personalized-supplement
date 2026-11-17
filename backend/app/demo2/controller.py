"""Deterministic acquisition and simulation; the language model cannot choose a plan."""

from decimal import Decimal

from app.demo2.models import Copy, IntakeQuestion, Plan
from app.demo2.presentation import text_question
from app.domain.assessment import CandidateDecision
from app.domain.config import PackConstraints
from app.domain.expressions import dependencies
from app.domain.profile import ProfileState
from app.services.optimizer import PackOptimizer
from app.services.profiles import identifier, now
from app.services.rules import evaluate


class IntakeController:
    def __init__(self, config, bundle):
        self.config, self.bundle = config, bundle
        self.fields = {f.id: f for f in config.fields}

    def triggered(self, state):
        return [r for r in self.config.rules if evaluate(r.when, state.profile).truth is True]

    def unsupported_constraints(self, state):
        if not any(r.kind == "candidate" for r in self.triggered(state)):
            return []
        supported = {
            "budget_currency": {self.bundle.catalog.currency},
            "budget_period": {"month", "30_days"},
            "budget_scope": {"new_only"},
        }
        return [
            key
            for key, allowed in supported.items()
            if state.profile.get(key).status == "known"
            and state.profile.get(key).value not in allowed
        ]

    def missing(self, state):
        needed = set()
        for q in self.config.questions:
            if q.enabled and q.mode in {"required", "conditional"}:
                if q.when is None or evaluate(q.when, state.profile).truth is True:
                    needed.update(q.targets)
        # Volunteered but ambiguous safety information blocks even optional safety fields.
        needed.update(
            k
            for k, v in state.profile.fields.items()
            if v.status in {"ambiguous", "conflicted"}
            or (self.fields[k].safety_critical and v.status != "known")
        )
        return sorted(
            {k for k in needed if state.profile.get(k).status != "known"}
            | set(self.unsupported_constraints(state))
        )

    def select_question(self, state):
        data = state.demo2
        # Review blocks automatic products, not collection of the remaining information.
        if self.unsupported_constraints(state):
            return None  # Clear but unsupported constraints are not an unclear answer.
        missing = set(self.missing(state)) - data.skipped.keys()
        modules = [q for q in self.config.questions if q.enabled and q.mode == "module"]
        # Gather the core profile before optional supplement inventory detail. The same
        # active targets drive chat and the structured form; old snapshots keep Q routing.
        if modules:
            detail = {f.id for f in self.config.fields
                      if f.domain == "F07" and f.id != "supplements_status"}
            core = missing - detail
            pool = core or missing
            for module in sorted(modules, key=lambda q: (q.priority, q.id)):
                targets = [k for k in module.targets if k in pool]
                if not targets:
                    continue
                # Use at most two configured question prompts per chat turn. Module
                # membership still selects the topic; volunteered facts remain welcome.
                prompts = []
                asked = []
                for question in sorted(self.config.questions, key=lambda q: (q.priority, q.id)):
                    if question.mode not in {"required", "conditional", "optional"}:
                        continue
                    selected = [k for k in question.targets if k in targets and k not in asked]
                    if question.enabled and selected:
                        prompts.append(text_question(question.text))
                        asked.extend(selected)
                    if len(prompts) == 2:
                        break
                if prompts:
                    targets = asked
                else:
                    prompts = [Copy(
                        zh="可以再说说" + self.fields[targets[0]].label + "吗？",
                        en="Could you tell me about " + self.fields[targets[0]].label_en + "?",
                    )]
                    targets = targets[:1]
                clarify = any(data.attempts.get(k, 0) for k in targets)
                return IntakeQuestion(
                    id=module.id, field_ids=targets, clarification=clarify,
                    text=Copy(
                        zh=("初步资料已齐，补剂细节可以慢慢补充。" if not core else "")
                        + " ".join(p.zh for p in prompts),
                        en=("You can view the overview and add supplement details later. "
                            if not core else "") + " ".join(p.en for p in prompts),
                    ),
                )
        candidates = []
        for q in self.config.questions:
            if not q.enabled or q.mode in {"opening", "summary", "clarify", "module"}:
                continue
            targets = [k for k in q.targets if k in missing]
            if not targets:
                continue
            active = q.when is None or evaluate(q.when, state.profile).truth is True
            pending = any(
                state.profile.get(k).status in {"ambiguous", "conflicted"} for k in targets
            )
            if not active and not pending:
                continue
            safety = any(self.fields[k].safety_critical for k in targets)
            candidates.append(((0 if safety else 1, q.priority, q.id), q, targets))
        if not candidates:
            # Volunteered detail slots also get a clarification route, even if they are not
            # minimum completion targets of a canonical template.
            if missing:
                key = min(missing, key=lambda k: (not self.fields[k].safety_critical, k))
                field = self.fields[key]
                return IntakeQuestion(
                    id="Q49",
                    field_ids=[key],
                    clarification=True,
                    text=Copy(
                        zh=f"还没能明确记录{field.label}，可以直接说明或跳过。",
                        en=f"Please clarify {field.label_en}, or skip.",
                    ),
                )
            return None
        _, q, targets = min(candidates, key=lambda entry: entry[0])
        clarify = any(
            data.attempts.get(k, 0) > 0
            or state.profile.get(k).status in {"ambiguous", "conflicted"}
            for k in targets
        )
        text = text_question(q.text)
        if clarify or targets != q.targets:
            zh = "、".join(self.fields[k].label for k in targets)
            en = ", ".join(self.fields[k].label_en for k in targets)
            text = Copy(
                zh=f"还没能明确记录{zh}。请直接说明，也可以跳过。"
                if clarify
                else f"还需要了解：{zh}。",
                en=f"I could not establish {en}. Please clarify, or skip."
                if clarify
                else f"Still needed: {en}.",
            )
        return IntakeQuestion(id=q.id, text=text, field_ids=targets, clarification=clarify)

    def status(self, state):
        if any(r.kind == "review" for r in self.triggered(state)):
            return "review"
        missing = self.missing(state)
        if missing:
            return "collecting" if self.select_question(state) else "insufficient"
        return "ready"

    def candidate_checks(self, state, rules):
        """Versioned config gates, separate from whole-assessment review rules."""
        gates = [r for r in self.config.rules if r.kind == "eligibility"]
        if not gates:
            return [], self.missing(state)  # Frozen 2.0 behavior and replay remain intact.
        scoped = set().union(*(dependencies(r.when) for r in gates)) - {"supplements_status"}
        missing = [k for k in self.missing(state) if k not in scoped]
        global_review = [r for r in rules if r.kind == "review"]
        decisions = []
        for candidate in [r for r in rules if r.kind == "candidate"]:
            checks = [r for r in gates if r.candidate_id == candidate.candidate_id]
            holds = [r for r in rules if r.kind == "candidate_hold"
                     and r.candidate_id == candidate.candidate_id]
            reasons = global_review + holds + [r for r in checks
                        if evaluate(r.when, state.profile).truth is not True]
            if missing:
                message = Copy(zh="基础安全或预算信息尚未明确，暂不加入模拟组合。",
                               en="Basic safety or budget information is unresolved; not added.")
            elif reasons:
                message = reasons[0].message
            else:
                message = Copy(zh="通过当前模拟条件检查，可参与组合选择；不代表临床适用性已确认。",
                               en="Eligible under the simulation rules, not clinically cleared.")
            decisions.append({
                "candidate_id": candidate.candidate_id,
                "status": "held" if reasons or missing else "eligible",
                "message": message.model_dump(mode="json"),
                "rule_ids": [r.id for r in reasons] or [r.id for r in checks],
                "source_ids": sorted({s for r in [candidate, *checks, *reasons]
                                      for s in r.source_ids}),
            })
        return decisions, missing

    def build_plan(self, state, fingerprint):
        rules = self.triggered(state)
        all_missing = self.missing(state)
        decisions, missing = self.candidate_checks(state, rules)
        reviews = [r.id for r in rules if r.kind == "review"]
        status = "review" if reviews else "insufficient" if missing else "ready"
        candidates = [
            CandidateDecision(
                candidate_id=r.candidate_id,
                score=r.score,
                rule_ids=[r.id],
                evidence_ids=sorted(evaluate(r.when, state.profile).evidence),
            )
            for r in rules
            if r.kind == "candidate" and not any(
                d["candidate_id"] == r.candidate_id and d["status"] == "held" for d in decisions
            )
        ]
        values = {k: v.value for k, v in state.profile.fields.items() if v.status == "known"}
        insights = [
            {
                "rule_id": r.id,
                "kind": r.kind,
                "message": r.message.model_dump(mode="json"),
                "source_ids": r.source_ids,
                "evidence_status": r.evidence_status,
                "field_ids": sorted(dependencies(r.when)),
            }
            for r in rules if r.kind not in {"eligibility", "candidate_hold"}
        ]
        products, exclusions, cost, units = [], {}, 0, 0
        if status == "ready" and candidates:
            # Use catalog v2 unchanged: it remains the only SKU/quantity/price source.
            catalog = self.bundle.catalog
            form = values.get("form_preference", "any")
            source = values.get("source_preference", "any")
            held = {d["candidate_id"] for d in decisions if d["status"] == "held"}
            existing_tags = set(values.get("supplement_ingredients", [])) \
                if values.get("supplements_status") == "yes" and decisions else set()
            filtered = [
                p
                for p in catalog.products
                if (form == "any" or p.form == form)
                and (source != "vegan" or "vegan" in p.suitable_diets)
                and not (set(p.ingredient_tags) & existing_tags)
                and not any(set(o.candidate_ids) & held for o in p.quantity_policy.options)
            ]
            for p in catalog.products:
                if p not in filtered:
                    exclusions[p.id] = [
                        "EXISTING_INGREDIENT_OVERLAP" if set(p.ingredient_tags) & existing_tags
                        else "CANDIDATE_HELD" if any(set(o.candidate_ids) & held
                                                    for o in p.quantity_policy.options)
                        else "USER_FORM_OR_SOURCE_PREFERENCE"
                    ]
            # ProductCatalog requires at least one SKU; an empty filter is a valid empty pack.
            if filtered:
                adapted = dict(state.profile.fields)
                adapted["existing_supplements"] = state.profile.get(
                    "supplements_status"
                ).model_copy(
                    update={"value": []}
                )  # Existing tags were checked above; never fabricate an existing catalog SKU.
                budget = int(Decimal(str(values["budget_amount"])) * 100)
                constraints = PackConstraints(
                    monthly_budget_cents=budget, max_daily_demo_units=values["daily_unit_limit"]
                )
                bundle = self.bundle.model_copy(
                    update={"catalog": catalog.model_copy(update={"products": filtered})}
                )
                result = PackOptimizer(bundle).optimize(
                    ProfileState(version=state.profile.version, fields=adapted),
                    candidates,
                    constraints,
                )
                exclusions.update(result.exclusions)
                cost, units = result.cost, result.units
                for p in catalog.products:
                    if p.id in result.selected:
                        quantity = result.quantities[p.id]
                        option = next(
                            o for o in p.quantity_policy.options if o.units_per_day == quantity
                        )
                        linked = [r.id for r in rules if r.candidate_id in option.candidate_ids]
                        products.append(
                            {
                                "id": p.id,
                                "name": self.config.product_labels[p.id].model_dump(mode="json"),
                                "daily_demo_units": quantity,
                                "cost_30_days_cents": p.price.cost(30 * quantity),
                                "rule_ids": linked,
                                "sku": p.model_dump(mode="json"),
                            }
                        )
        summaries = {
            "review": Copy(
                zh="需要专业确认：已整理你提供的信息，暂不自动生成补剂组合。",
                en="Professional review needed. Your information is saved; no automatic pack.",
            ),
            "insufficient": Copy(
                zh="信息尚不足：保留已知信息和已跳过项，暂不生成补剂组合。",
                en="Information is insufficient. Known and skipped items are retained; no pack.",
            ),
            "ready": Copy(
                zh="已生成模拟初步方案。没有合适商品时，可以不新增补剂。",
                en="Your simulated initial plan is ready. Adding no supplement is a valid outcome.",
            ),
        }
        if status == "insufficient" and self.unsupported_constraints(state):
            summaries["insufficient"] = Copy(
                zh="已保存你的预算条件。当前模拟目录仅支持人民币、30天、新增商品金额；未换算币种，也未自动更改你的预算。",
                en="Your budget is saved. This catalog supports CNY, 30 days "
                "and new products only. "
                "your currency and budget have not been converted or changed.",
            )
        selected = {cid for p in products for option in p["sku"]["quantity_policy"]["options"]
                    if option["units_per_day"] == p["daily_demo_units"]
                    for cid in option["candidate_ids"]}
        for decision in decisions:
            if decision["status"] == "eligible" and decision["candidate_id"] in selected:
                decision["status"] = "selected"
            elif decision["status"] == "eligible":
                decision["message"] = Copy(
                    zh="符合模拟准入条件，但未进入本次商品组合；目录、预算、份数及偏好会影响选择。",
                    en="Eligible under simulation rules but not selected in this pack. "
                       "Catalog, budget, unit limits and preferences affect selection.",
                ).model_dump(mode="json")
        if status == "ready" and any(d["status"] == "held" for d in decisions):
            summaries["ready"] = Copy(
                zh="已整理个人报告。部分候选因重叠或待核对信息暂缓；仅符合条件的候选参与模拟组合。",
                en="Your report is ready. Some candidates are held for overlap or missing details; "
                   "only eligible candidates enter the simulated pack.",
            )
        return Plan(
            id=identifier(),
            profile_version=state.profile.version,
            created_at=now().isoformat(),
            status=status,
            summary=summaries[status],
            insights=insights,
            products=products,
            missing_fields=all_missing,
            review_rule_ids=reviews,
            total_cents=cost,
            daily_demo_units=units,
            exclusions=exclusions,
            candidate_decisions=decisions,
            config_version=self.config.version,
            config_fingerprint=fingerprint,
            snapshot={
                "profile": state.profile.model_dump(mode="json"),
                "config": self.config.model_dump(mode="json"),
                "catalog": self.bundle.catalog.model_dump(mode="json"),
                "skipped": state.demo2.skipped.copy(),
            },
        )
