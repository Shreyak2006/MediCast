from fastapi import APIRouter, Depends, HTTPException
from psycopg.errors import UniqueViolation

from ..auth_state import build_auth_state
from ..db import get_connection
from ..dependencies import get_current_user, get_token
from ..schemas import (
    AuthResponse,
    AuthState,
    LoginRequest,
    PasswordChange,
    SignupRequest,
    UserUpdate,
)
from ..security import generate_token, hash_password, verify_password
from ..update_logs import diff_fields, record_update

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _create_session(connection, user_id: int) -> str:
    token = generate_token()
    connection.execute(
        "insert into sessions (token, user_id) values (%s, %s)", (token, user_id)
    )
    return token


@router.post("/signup", response_model=AuthResponse, status_code=201)
def signup(payload: SignupRequest):
    with get_connection() as connection:
        try:
            user = connection.execute(
                """
                insert into users (hospital_id, name, email, password_hash, role)
                values (null, %s, %s, %s, 'staff')
                returning id
                """,
                (
                    payload.name,
                    str(payload.email).lower(),
                    hash_password(payload.password),
                ),
            ).fetchone()
        except UniqueViolation:
            raise HTTPException(
                status_code=409, detail="An account with this email already exists"
            )

        token = _create_session(connection, user["id"])
        state = build_auth_state(connection, user["id"])

    return AuthResponse(token=token, **state.model_dump())


@router.post("/login", response_model=AuthResponse)
def login(payload: LoginRequest):
    with get_connection() as connection:
        user = connection.execute(
            """
            select id, name, email, password_hash, is_active
            from users where lower(email) = %s
            """,
            (str(payload.email).lower(),),
        ).fetchone()

        if (
            user is None
            or not user["is_active"]
            or not verify_password(payload.password, user["password_hash"])
        ):
            raise HTTPException(
                status_code=401, detail="Invalid email or password"
            )

        token = _create_session(connection, user["id"])
        state = build_auth_state(connection, user["id"])

    return AuthResponse(token=token, **state.model_dump())


@router.post("/logout")
def logout(token: str = Depends(get_token)):
    with get_connection() as connection:
        connection.execute("delete from sessions where token = %s", (token,))
    return {"status": "ok"}


@router.get("/me", response_model=AuthState)
def read_me(user: dict = Depends(get_current_user)):
    with get_connection() as connection:
        return build_auth_state(connection, user["id"])


@router.put("/me", response_model=AuthState)
def update_me(payload: UserUpdate, user: dict = Depends(get_current_user)):
    with get_connection() as connection:
        current = connection.execute(
            "select name, email from users where id = %s", (user["id"],)
        ).fetchone()
        changed = diff_fields(
            {"name": current["name"], "email": current["email"]},
            {"name": payload.name, "email": str(payload.email).lower()},
            {"name": "Name", "email": "Email address"},
        )

        try:
            connection.execute(
                "update users set name = %s, email = %s where id = %s",
                (payload.name, str(payload.email).lower(), user["id"]),
            )
        except UniqueViolation:
            raise HTTPException(
                status_code=409, detail="An account with this email already exists"
            )

        record_update(
            connection,
            actor=user,
            hospital_id=user["hospital_id"],
            section="profile",
            action="update",
            subject_label=user["name"],
            summary="Updated profile details",
            changed_fields=changed,
        )
        return build_auth_state(connection, user["id"])


@router.post("/change-password")
def change_password(
    payload: PasswordChange, user: dict = Depends(get_current_user)
):
    with get_connection() as connection:
        stored = connection.execute(
            "select password_hash from users where id = %s", (user["id"],)
        ).fetchone()
        if not verify_password(payload.current_password, stored["password_hash"]):
            raise HTTPException(status_code=400, detail="Current password is incorrect")

        connection.execute(
            "update users set password_hash = %s where id = %s",
            (hash_password(payload.new_password), user["id"]),
        )
        record_update(
            connection,
            actor=user,
            hospital_id=user["hospital_id"],
            section="security",
            action="update",
            subject_label=user["name"],
            summary="Updated password",
            changed_fields=["Password"],
        )
    return {"status": "ok"}
