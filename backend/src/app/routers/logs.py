from fastapi import APIRouter, Depends

from ..db import get_connection
from ..dependencies import get_current_user
from ..schemas import SectionCount, UpdateLogEntry, UpdateLogResponse

router = APIRouter(prefix="/api/logs", tags=["logs"])


@router.get("/me", response_model=UpdateLogResponse)
def read_my_update_logs(user: dict = Depends(get_current_user)):
    """Return the signed-in user's own update history, newest first."""
    with get_connection() as connection:
        rows = connection.execute(
            """
            select id, section, action, actor_name, subject_label, summary,
                   changed_fields, changed_field_count, created_at
            from update_logs
            where actor_user_id = %s
            order by created_at desc, id desc
            limit 50
            """,
            (user["id"],),
        ).fetchall()

        section_rows = connection.execute(
            """
            select section,
                   count(*)::int as updates,
                   coalesce(sum(changed_field_count), 0)::int as fields_changed
            from update_logs
            where actor_user_id = %s
            group by section
            order by section
            """,
            (user["id"],),
        ).fetchall()

    entries = [
        UpdateLogEntry(
            id=str(row["id"]),
            section=row["section"],
            action=row["action"],
            actor_name=row["actor_name"],
            subject_label=row["subject_label"],
            summary=row["summary"],
            changed_fields=row["changed_fields"] or [],
            changed_field_count=row["changed_field_count"],
            created_at=row["created_at"].isoformat(),
        )
        for row in rows
    ]
    by_section = [
        SectionCount(
            section=row["section"],
            updates=row["updates"],
            fields_changed=row["fields_changed"],
        )
        for row in section_rows
    ]

    return UpdateLogResponse(
        total_updates=sum(item.updates for item in by_section),
        total_fields_changed=sum(item.fields_changed for item in by_section),
        last_updated_at=entries[0].created_at if entries else None,
        by_section=by_section,
        entries=entries,
    )
