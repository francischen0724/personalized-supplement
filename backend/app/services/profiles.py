import json
from datetime import UTC, datetime
from uuid import uuid4

from app.contracts import ConfigBundle, ContractError, validate_profile, validate_value
from app.domain.profile import ProfileChange, ProfileEvidence, ProfileState, ProfileValue
from app.domain.runtime import SessionRecord
from app.repository import ServiceError, Work


def now():
    return datetime.now(UTC)


def identifier():
    return str(uuid4())


class ProfileService:
    def __init__(self, bundle: ConfigBundle):
        self.fields = {f.id: f for f in bundle.registry.fields}

    def check_values(self, values: dict) -> None:
        for field_id, value in values.items():
            if field_id not in self.fields:
                raise ContractError(f"unknown profile field: {field_id}")
            validate_value(self.fields[field_id], value)

    def commit(
        self,
        state: SessionRecord,
        work: Work,
        values: dict,
        *,
        kind="correction",
        source="user_edit",
        unresolved: dict[str, str] | None = None,
        confirmed_labels=None,
        original_evidence_ids: list[str] | None = None,
        raw_text: str | None = None,
    ) -> None:
        unresolved = unresolved or {}
        if set(values) & set(unresolved):
            raise ContractError("one field cannot be both answered and unresolved")
        if not values and not unresolved:
            raise ContractError("no profile updates")
        self.check_values(values)
        for key in unresolved:
            if key not in self.fields:
                raise ContractError(f"unknown profile field: {key}")
        stamp, evidence_id = now(), identifier()
        evidence = ProfileEvidence(
            id=evidence_id,
            source=source,
            recorded_at=stamp,
            field_ids=sorted(set(values) | set(unresolved)),
            raw_text=raw_text
            or json.dumps(
                {"confirmed_values": values, "unresolved": unresolved}, ensure_ascii=False
            ),
        )
        work.add_evidence(state.id, evidence)
        fields = dict(state.profile.fields)
        for key in evidence.field_ids:
            links = [evidence_id]
            if original_evidence_ids:
                links = list(dict.fromkeys(original_evidence_ids + links))
            if unresolved.get(key) == "conflicted":
                links = list(dict.fromkeys(fields.get(key, ProfileValue()).evidence_ids + links))
            fields[key] = ProfileValue(
                labels=(confirmed_labels or []) if key == "existing_supplements" else [],
                value=values.get(key),
                status=unresolved.get(key, "known"),
                source=source,
                confirmed=key in values,
                evidence_ids=links,
                updated_at=stamp,
            )
        updated = ProfileState(version=state.profile.version + 1, fields=fields)
        validate_profile(updated, self.fields, work.evidence(state.id))
        for key in evidence.field_ids:
            work.add_change(
                state.id,
                ProfileChange(
                    field_id=key,
                    before=state.profile.get(key),
                    after=updated.get(key),
                    from_version=state.profile.version,
                    to_version=updated.version,
                    kind=kind,
                ),
            )
            if key in values:
                state.clarifications_asked.pop(key, None)
                if key in state.declined_fields:
                    state.declined_fields.remove(key)
        state.profile = updated
        state.active_question = None

    def record_conflict(self, state: SessionRecord, work: Work, field_id: str, raw_text: str):
        old = state.profile.get(field_id)
        if old.status != "known" or not old.confirmed:
            raise ServiceError(409, "NO_CONFIRMED_VALUE", "只能对已有明确事实记录冲突。")
        self.commit(state, work, {}, unresolved={field_id: "conflicted"}, raw_text=raw_text)
