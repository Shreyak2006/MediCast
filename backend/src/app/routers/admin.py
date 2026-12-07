from fastapi import APIRouter, Depends, HTTPException
from psycopg.errors import UniqueViolation

from ..db import get_connection
from ..dependencies import get_admin_user
from ..schemas import MemberResponse, MemberUpdate, PendingRequestResponse
from ..update_logs import diff_fields, record_update

router = APIRouter(prefix="/api/admin", tags=["admin"])


@router.get("/join-requests", response_model=list[PendingRequestResponse])
def list_join_requests(admin: dict = Depends(get_admin_user)):
    with get_connection() as connection:
        rows = connection.execute(
            """
            select jr.id, u.name, u.email, jr.created_at
            from join_requests jr
            join users u on u.id = jr.user_id
            where jr.hospital_id = %s and jr.status = 'pending'
            order by jr.created_at desc, jr.id desc
            """,
            (admin["hospital_id"],),
        ).fetchall()

    return [
        PendingRequestResponse(
            id=str(row["id"]),
            name=row["name"],
            email=row["email"],
            requested_at=row["created_at"].date().isoformat(),
        )
        for row in rows
    ]


def _get_pending_request(connection, request_id: int, hospital_id: int) -> dict:
    request = connection.execute(
        """
        select jr.id, jr.user_id, jr.status, u.name as user_name
        from join_requests jr
        join users u on u.id = jr.user_id
        where jr.id = %s and jr.hospital_id = %s
        """,
        (request_id, hospital_id),
    ).fetchone()
    if request is None:
        raise HTTPException(status_code=404, detail="Join request not found")
    if request["status"] != "pending":
        raise HTTPException(status_code=409, detail="Request already resolved")
    return dict(request)


@router.post("/join-requests/{request_id}/accept", response_model=MemberResponse)
def accept_join_request(request_id: int, admin: dict = Depends(get_admin_user)):
    with get_connection() as connection:
        request = _get_pending_request(
            connection, request_id, admin["hospital_id"]
        )

        connection.execute(
            "update users set hospital_id = %s, role = 'staff' where id = %s",
            (admin["hospital_id"], request["user_id"]),
        )
        connection.execute(
            """
            update join_requests set status = 'approved', resolved_at = now()
            where id = %s
            """,
            (request_id,),
        )
        member = connection.execute(
            "select id, name, email, role from users where id = %s",
            (request["user_id"],),
        ).fetchone()
        if member is None:
            raise HTTPException(status_code=404, detail="Member not found")
        record_update(
            connection,
            actor=admin,
            hospital_id=admin["hospital_id"],
            section="join_requests",
            action="accept",
            subject_label=request["user_name"],
            summary=f"Accepted join request for {request['user_name']}",
            changed_fields=["Status"],
        )

    return MemberResponse(
        id=str(member["id"]),
        name=member["name"],
        email=member["email"],
        role="member",
    )


@router.post("/join-requests/{request_id}/reject")
def reject_join_request(request_id: int, admin: dict = Depends(get_admin_user)):
    with get_connection() as connection:
        request = _get_pending_request(connection, request_id, admin["hospital_id"])
        connection.execute(
            """
            update join_requests set status = 'rejected', resolved_at = now()
            where id = %s
            """,
            (request_id,),
        )
        record_update(
            connection,
            actor=admin,
            hospital_id=admin["hospital_id"],
            section="join_requests",
            action="reject",
            subject_label=request["user_name"],
            summary=f"Rejected join request for {request['user_name']}",
            changed_fields=["Status"],
        )
    return {"status": "ok"}


@router.put("/members/{member_id}", response_model=MemberResponse)
def update_member(
    member_id: int, payload: MemberUpdate, admin: dict = Depends(get_admin_user)
):
    if member_id == admin["id"] and payload.role != "admin":
        raise HTTPException(status_code=400, detail="You cannot change your own admin role")

    role = "admin" if payload.role == "admin" else "staff"

    with get_connection() as connection:
        member = connection.execute(
            "select id, name, email, role from users where id = %s and hospital_id = %s",
            (member_id, admin["hospital_id"]),
        ).fetchone()
        if member is None:
            raise HTTPException(status_code=404, detail="Member not found")

        changed = diff_fields(
            {
                "name": member["name"],
                "email": member["email"],
                "role": member["role"],
            },
            {
                "name": payload.name,
                "email": str(payload.email).lower(),
                "role": payload.role,
            },
            {"name": "Name", "email": "Email address", "role": "Role"},
        )

        try:
            updated = connection.execute(
                """
                update users set name = %s, email = %s, role = %s
                where id = %s
                returning id, name, email, role
                """,
                (payload.name, str(payload.email).lower(), role, member_id),
            ).fetchone()
        except UniqueViolation:
            raise HTTPException(status_code=409, detail="An account with this email already exists")

        if updated is None:
            raise HTTPException(status_code=404, detail="Member not found")

        record_update(
            connection,
            actor=admin,
            hospital_id=admin["hospital_id"],
            section="members",
            action="update",
            subject_label=member["name"],
            summary=f"Updated member {member['name']}",
            changed_fields=changed,
        )

    return MemberResponse(
        id=str(updated["id"]),
        name=updated["name"],
        email=updated["email"],
        role="admin" if updated["role"] == "admin" else "member",
    )


@router.delete("/members/{member_id}", status_code=204)
def remove_member(member_id: int, admin: dict = Depends(get_admin_user)):
    if member_id == admin["id"]:
        raise HTTPException(status_code=400, detail="You cannot remove yourself")

    with get_connection() as connection:
        member = connection.execute(
            "select id, name from users where id = %s and hospital_id = %s",
            (member_id, admin["hospital_id"]),
        ).fetchone()
        if member is None:
            raise HTTPException(status_code=404, detail="Member not found")

        connection.execute(
            "update users set hospital_id = null, role = 'staff' where id = %s",
            (member_id,),
        )
        record_update(
            connection,
            actor=admin,
            hospital_id=admin["hospital_id"],
            section="members",
            action="remove",
            subject_label=member["name"],
            summary=f"Removed member {member['name']}",
            changed_fields=["Membership"],
        )
