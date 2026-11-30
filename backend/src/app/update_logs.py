"""Helpers for recording user-facing update events in `update_logs`.

The helpers are intentionally small and side-effect free where possible so the
field-diff logic can be unit tested without a database. `record_update` is
always called inside the existing request transaction, which keeps the data
change and its audit entry atomic.
"""

import json
from typing import Any, Mapping


def _normalize(field: str, value: Any) -> Any:
    """Normalize values that have more than one valid wire representation."""
    if value is None:
        return None
    if isinstance(value, str):
        value = value.strip()
        if field == "email":
            return value.lower()
        if field == "role":
            # The database stores 'staff'; the API/UI use 'member'.
            return "member" if value.lower() in {"staff", "member"} else value.lower()
        return value
    return value


def diff_fields(
    before: Mapping[str, Any], after: Mapping[str, Any], labels: Mapping[str, str]
) -> list[str]:
    """Return human-readable labels for fields that actually changed.

    Unknown fields are ignored, no-op saves return an empty list, and role/email
    values are compared in their normalized forms.
    """
    changed: list[str] = []
    for field, label in labels.items():
        if field not in before or field not in after:
            continue
        if _normalize(field, before[field]) != _normalize(field, after[field]):
            changed.append(label)
    return changed


def record_update(
    connection,
    *,
    actor: Mapping[str, Any],
    hospital_id: int | None,
    section: str,
    action: str,
    summary: str,
    changed_fields: list[str] | None = None,
    subject_label: str | None = None,
) -> bool:
    """Insert one audit row. Returns False for an empty change set."""
    fields = list(changed_fields or [])
    if not fields:
        return False

    connection.execute(
        """
        insert into update_logs
            (hospital_id, actor_user_id, actor_name, section, action,
             subject_label, summary, changed_fields, changed_field_count)
        values (%s, %s, %s, %s, %s, %s, %s, %s::jsonb, %s)
        """,
        (
            hospital_id,
            actor["id"],
            actor.get("name") or "Unknown user",
            section,
            action,
            subject_label,
            summary,
            json.dumps(fields),
            len(fields),
        ),
    )
    return True
