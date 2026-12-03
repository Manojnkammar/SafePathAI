import base64
import hashlib
import json
import secrets
from datetime import timedelta

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import SESSION_DURATION, get_current_session, get_current_user, hash_session_token
from app.core.security import hash_password, verify_password
from app.db.base import get_session, utcnow
from app.db.models import AccountProfile, PasswordResetToken, ProfileMigration, User, UserSession
from app.schemas_app import (
    AccountProfileMigrationOut,
    AccountProfileMigrationStatus,
    AccountProfileMigrationUpdate,
    AccountProfileOut,
    AccountProfileUpdate,
    AuthSessionOut,
    PasswordResetComplete,
    PasswordResetRequest,
    ProfileMigrationCategory,
    UserCreate,
    UserLogin,
    UserOut,
)
from app.services.password_reset import (
    create_reset_token,
    hash_reset_token,
    send_password_reset_email_async,
)

router = APIRouter(prefix="/users", tags=["users"])
EMPTY_EMERGENCY_DETAILS = {"name": "", "phone": "", "blood_group": "", "notes": "", "share_info": True}


def _account_profile_response(user: User, profile: AccountProfile | None) -> AccountProfileOut:
    return AccountProfileOut(
        initialized=bool(profile and profile.initialized),
        display_name=user.display_name,
        phone_number=user.phone_number,
        vehicle_number=profile.vehicle_number if profile else None,
        emergency_contacts=profile.emergency_contacts if profile else [],
        saved_places=profile.saved_places if profile else [],
        emergency_details=profile.emergency_details if profile else EMPTY_EMERGENCY_DETAILS,
        profile_photo_data=profile.profile_photo_data if profile else None,
    )


def _migration_hash(category: str, payload: object) -> str:
    serialized = json.dumps(
        {"category": category, "payload": payload},
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
    )
    return hashlib.sha256(serialized.encode("utf-8")).hexdigest()


def _contact_key(contact: dict) -> tuple[str, str]:
    digits = "".join(filter(str.isdigit, str(contact.get("phone", ""))))
    if len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    return str(contact.get("name", "")).strip().casefold(), digits


async def _ensure_account_profile(session: AsyncSession, user: User) -> AccountProfile:
    profile = await session.get(AccountProfile, user.id)
    if profile is None:
        profile = AccountProfile(
            user_id=user.id,
            emergency_contacts=[],
            saved_places=[],
            emergency_details=EMPTY_EMERGENCY_DETAILS,
        )
        session.add(profile)
    return profile


async def _finish_profile_migration(
    session: AsyncSession,
    user: User,
    profile: AccountProfile,
    device_id: str,
    category: ProfileMigrationCategory,
    payload_hash: str,
) -> AccountProfileMigrationOut:
    profile.initialized = True
    session.add(ProfileMigration(
        user_id=user.id,
        device_id=device_id,
        category=category,
        payload_hash=payload_hash,
    ))
    try:
        await session.commit()
    except IntegrityError as error:
        await session.rollback()
        existing = await session.get(ProfileMigration, (user.id, device_id, category))
        if existing is None:
            raise HTTPException(status_code=409, detail="This device data could not be migrated.") from error
        if existing.payload_hash != payload_hash:
            raise HTTPException(
                status_code=409,
                detail="This category was already migrated from this device with different data.",
            ) from error
        profile = await session.get(AccountProfile, user.id)
        return AccountProfileMigrationOut(
            imported=False,
            profile=_account_profile_response(user, profile),
        )
    await session.refresh(profile)
    return AccountProfileMigrationOut(
        imported=True,
        profile=_account_profile_response(user, profile),
    )


def _create_session(user: User) -> tuple[str, UserSession]:
    token = secrets.token_urlsafe(32)
    return token, UserSession(
        token_hash=hash_session_token(token),
        user_id=user.id,
        expires_at=utcnow() + SESSION_DURATION,
    )


@router.get("/by-email", response_model=UserOut)
async def get_by_email(email: str, user: User = Depends(get_current_user)):
    if user.email != email.strip().lower():
        raise HTTPException(status_code=403, detail="You can only view your own account.")
    return user


@router.post("", response_model=AuthSessionOut, status_code=201)
async def create_user(body: UserCreate, session: AsyncSession = Depends(get_session)):
    email = body.email.strip().lower()
    existing = await session.scalar(select(User).where(User.email == email))
    if existing:
        raise HTTPException(409, "An account with this email already exists. Please log in.")
    user = User(
        email=email,
        display_name=(body.display_name or None),
        phone_number=(body.phone_number or None),
        auth_provider=body.auth_provider,
        password_hash=hash_password(body.password),
    )
    session.add(user)
    await session.flush()
    token, user_session = _create_session(user)
    session.add(user_session)
    await session.commit()
    await session.refresh(user)
    return AuthSessionOut(access_token=token, user=user)


@router.post("/login", response_model=AuthSessionOut)
async def login_user(body: UserLogin, session: AsyncSession = Depends(get_session)):
    email = body.email.strip().lower()
    user = await session.scalar(select(User).where(User.email == email))
    if not user or not verify_password(body.password, user.password_hash):
        raise HTTPException(401, "Invalid email or password.")
    token, user_session = _create_session(user)
    session.add(user_session)
    await session.commit()
    return AuthSessionOut(access_token=token, user=user)


@router.get("/profile", response_model=AccountProfileOut)
async def get_account_profile(
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    profile = await session.get(AccountProfile, user.id)
    return _account_profile_response(user, profile)


@router.patch("/profile", response_model=AccountProfileOut)
async def update_account_profile(
    body: AccountProfileUpdate,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    profile = await session.get(AccountProfile, user.id)
    if profile is None:
        profile = AccountProfile(
            user_id=user.id,
            emergency_contacts=[],
            saved_places=[],
            emergency_details=EMPTY_EMERGENCY_DETAILS,
        )
        session.add(profile)

    updates = body.model_dump(exclude_unset=True)
    if "display_name" in updates:
        user.display_name = updates["display_name"]
    if "phone_number" in updates:
        user.phone_number = updates["phone_number"] or None
    for field in ("vehicle_number", "emergency_contacts", "saved_places", "emergency_details"):
        if field in updates:
            value = updates[field]
            setattr(profile, field, value)
    profile.initialized = True
    try:
        await session.commit()
    except IntegrityError as error:
        await session.rollback()
        raise HTTPException(status_code=409, detail="That phone number is already linked to another account.") from error
    await session.refresh(user)
    await session.refresh(profile)
    return _account_profile_response(user, profile)


@router.get("/profile/migrations", response_model=AccountProfileMigrationStatus)
async def get_profile_migrations(
    device_id: str = Query(min_length=8, max_length=80),
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    categories = await session.scalars(
        select(ProfileMigration.category).where(
            ProfileMigration.user_id == user.id,
            ProfileMigration.device_id == device_id,
        )
    )
    return AccountProfileMigrationStatus(completed_categories=list(categories))


@router.post("/profile/migrations", response_model=AccountProfileMigrationOut)
async def migrate_account_profile_category(
    body: AccountProfileMigrationUpdate,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    category = body.category
    if category == "vehicle_details":
        payload = body.vehicle_number
    elif category == "emergency_contacts":
        payload = [contact.model_dump() for contact in body.emergency_contacts or []]
    else:
        payload = [place.model_dump() for place in body.saved_places or []]
    payload_hash = _migration_hash(category, payload)

    existing = await session.get(ProfileMigration, (user.id, body.device_id, category))
    if existing is not None:
        if existing.payload_hash != payload_hash:
            raise HTTPException(
                status_code=409,
                detail="This category was already migrated from this device with different data.",
            )
        profile = await session.get(AccountProfile, user.id)
        return AccountProfileMigrationOut(
            imported=False,
            profile=_account_profile_response(user, profile),
        )

    profile = await _ensure_account_profile(session, user)
    if category == "vehicle_details":
        profile.vehicle_number = body.vehicle_number
    elif category == "emergency_contacts":
        contacts = list(profile.emergency_contacts or [])
        seen_contacts = {_contact_key(contact) for contact in contacts}
        for contact in payload:
            key = _contact_key(contact)
            if key not in seen_contacts:
                contacts.append(contact)
                seen_contacts.add(key)
        profile.emergency_contacts = contacts
    else:
        places = list(profile.saved_places or [])
        seen_places = {
            (str(place.get("name", "")).strip().casefold(), round(float(place.get("lat", 0)), 5), round(float(place.get("lng", 0)), 5))
            for place in places
        }
        for place in payload:
            key = (place["name"].strip().casefold(), round(place["lat"], 5), round(place["lng"], 5))
            if key not in seen_places:
                places.append(place)
                seen_places.add(key)
        profile.saved_places = places

    return await _finish_profile_migration(
        session,
        user,
        profile,
        body.device_id,
        category,
        payload_hash,
    )


@router.post("/profile/migrations/photo", response_model=AccountProfileMigrationOut)
async def migrate_account_profile_photo(
    device_id: str = Form(min_length=8, max_length=80),
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    allowed_types = {"image/jpeg", "image/png", "image/webp"}
    if file.content_type not in allowed_types:
        raise HTTPException(status_code=415, detail="Use a JPEG, PNG, or WebP profile image.")
    content = await file.read(5 * 1024 * 1024 + 1)
    if not content or len(content) > 5 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Profile images must be smaller than 5 MB.")
    category: ProfileMigrationCategory = "profile_photo"
    payload_hash = _migration_hash(category, {
        "content_type": file.content_type,
        "content": base64.b64encode(content).decode("ascii"),
    })
    existing = await session.get(ProfileMigration, (user.id, device_id, category))
    if existing is not None:
        if existing.payload_hash != payload_hash:
            raise HTTPException(
                status_code=409,
                detail="This category was already migrated from this device with different data.",
            )
        profile = await session.get(AccountProfile, user.id)
        return AccountProfileMigrationOut(
            imported=False,
            profile=_account_profile_response(user, profile),
        )

    profile = await _ensure_account_profile(session, user)
    profile.profile_photo_data = (
        f"data:{file.content_type};base64,{base64.b64encode(content).decode('ascii')}"
    )
    result = await _finish_profile_migration(
        session,
        user,
        profile,
        device_id,
        category,
        payload_hash,
    )
    return result


@router.put("/profile/photo", response_model=AccountProfileOut)
async def update_profile_photo(
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    allowed_types = {"image/jpeg", "image/png", "image/webp"}
    if file.content_type not in allowed_types:
        raise HTTPException(status_code=415, detail="Use a JPEG, PNG, or WebP profile image.")
    content = await file.read(5 * 1024 * 1024 + 1)
    if not content or len(content) > 5 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Profile images must be smaller than 5 MB.")
    mime_type = file.content_type
    photo_data = f"data:{mime_type};base64,{base64.b64encode(content).decode('ascii')}"
    profile = await session.get(AccountProfile, user.id)
    if profile is None:
        profile = AccountProfile(
            user_id=user.id,
            emergency_contacts=[],
            saved_places=[],
            emergency_details=EMPTY_EMERGENCY_DETAILS,
        )
        session.add(profile)
    profile.profile_photo_data = photo_data
    profile.initialized = True
    await session.commit()
    await session.refresh(profile)
    return _account_profile_response(user, profile)


@router.delete("/profile/photo", response_model=AccountProfileOut)
async def delete_profile_photo(
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    profile = await session.get(AccountProfile, user.id)
    if profile is not None:
        profile.profile_photo_data = None
        await session.commit()
    return _account_profile_response(user, profile)


@router.delete("/session", status_code=204)
async def logout_session(
    token_session: UserSession = Depends(get_current_session),
    session: AsyncSession = Depends(get_session),
):
    await session.delete(token_session)
    await session.commit()


@router.post("/request-password-reset")
async def request_password_reset(body: PasswordResetRequest, session: AsyncSession = Depends(get_session)):
    user = await session.scalar(select(User).where(User.email == body.email.strip().lower()))
    if user:
        token = create_reset_token()
        session.add(PasswordResetToken(
            user_id=user.id,
            token_hash=hash_reset_token(token),
            expires_at=utcnow() + timedelta(minutes=30),
        ))
        await session.commit()
        try:
            await send_password_reset_email_async(user.email, token)
        except RuntimeError as error:
            raise HTTPException(
                503,
                "Password reset email is not configured. Set SMTP_HOST and SMTP_FROM in backend/.env, then restart the backend.",
            ) from error
        except OSError as error:
            raise HTTPException(502, "The password reset email could not be sent.") from error
    return {"message": "If an account exists for that email, a password reset link has been sent."}


@router.post("/reset-password")
async def reset_password(body: PasswordResetComplete, session: AsyncSession = Depends(get_session)):
    reset = await session.scalar(select(PasswordResetToken).where(
        PasswordResetToken.token_hash == hash_reset_token(body.token),
        PasswordResetToken.used_at.is_(None),
        PasswordResetToken.expires_at > utcnow(),
    ))
    if not reset:
        raise HTTPException(400, "This password reset link is invalid or expired.")
    user = await session.get(User, reset.user_id)
    if not user:
        raise HTTPException(400, "This password reset link is invalid or expired.")
    user.password_hash = hash_password(body.password)
    reset.used_at = utcnow()
    await session.commit()
    return {"message": "Password reset successfully. You can now sign in."}


@router.get("/{user_id}", response_model=UserOut)
async def get_user(user_id: str, user: User = Depends(get_current_user)):
    if user.id != user_id:
        raise HTTPException(status_code=403, detail="You can only view your own account.")
    return user