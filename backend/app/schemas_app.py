from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


COMMON_PASSWORDS = {
    "123!",
    "12345678",
    "password",
    "password1!",
    "password123!",
    "12345678aa!",
    "123456789aa!",
    "qwerty123!",
    "letmein1!",
    "admin123!",
    "welcome1!",
    "iloveyou1!",
    "abc12345!",
    "changeme1!",
    "passw0rd!",
    "monkey123!",
    "dragon123!",
    "sunshine1!",
    "football1!",
    "safepath1!",
}


def validate_password_strength(password: str) -> str:
    if not 8 <= len(password) <= 64:
        raise ValueError("Password must be between 8 and 64 characters.")
    if any(character.isspace() for character in password):
        raise ValueError("Password cannot contain spaces.")
    if not any("A" <= character <= "Z" for character in password):
        raise ValueError("Password must include an uppercase letter.")
    if not any("a" <= character <= "z" for character in password):
        raise ValueError("Password must include a lowercase letter.")
    if not any("0" <= character <= "9" for character in password):
        raise ValueError("Password must include a number.")
    if not any(character in "@#$%!*" for character in password):
        raise ValueError("Password must include one of these characters: @ # $ % ! *.")
    if password.casefold() in COMMON_PASSWORDS:
        raise ValueError("Choose a less common password.")
    return password


class UserCreate(BaseModel):
    email: str = Field(min_length=1, max_length=255)  # the app also accepts a phone number here
    display_name: str | None = None
    phone_number: str | None = None
    auth_provider: str = "mobile"
    password: str
    password_confirmation: str

    @field_validator("password")
    @classmethod
    def password_meets_requirements(cls, password: str) -> str:
        return validate_password_strength(password)

    @model_validator(mode="after")
    def password_confirmation_matches(self):
        if self.password != self.password_confirmation:
            raise ValueError("Password confirmation does not match.")
        return self


class UserLogin(BaseModel):
    email: str = Field(min_length=1, max_length=255)
    password: str


class PasswordResetRequest(BaseModel):
    email: str = Field(min_length=1, max_length=255)


class PasswordResetComplete(BaseModel):
    token: str = Field(min_length=32, max_length=128)
    password: str
    password_confirmation: str

    @field_validator("password")
    @classmethod
    def password_meets_requirements(cls, password: str) -> str:
        return validate_password_strength(password)

    @model_validator(mode="after")
    def password_confirmation_matches(self):
        if self.password != self.password_confirmation:
            raise ValueError("Password confirmation does not match.")
        return self


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    email: str
    display_name: str | None
    phone_number: str | None
    auth_provider: str
    created_at: datetime


class AuthSessionOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class EmergencyContactProfile(BaseModel):
    id: str = Field(min_length=1, max_length=80)
    name: str = Field(min_length=1, max_length=120)
    phone: str = Field(min_length=1, max_length=30)


class SavedPlaceProfile(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)


class EmergencyDetailsProfile(BaseModel):
    name: str = Field(default="", max_length=120)
    phone: str = Field(default="", max_length=30)
    blood_group: str = Field(default="", max_length=8)
    notes: str = Field(default="", max_length=2000)
    share_info: bool = True


class AccountProfileUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    display_name: str | None = Field(default=None, max_length=120)
    phone_number: str | None = Field(default=None, max_length=30)
    vehicle_number: str | None = Field(default=None, max_length=16)
    emergency_contacts: list[EmergencyContactProfile] | None = None
    saved_places: list[SavedPlaceProfile] | None = None
    emergency_details: EmergencyDetailsProfile | None = None


class AccountProfileOut(BaseModel):
    initialized: bool
    display_name: str | None
    phone_number: str | None
    vehicle_number: str | None
    emergency_contacts: list[EmergencyContactProfile]
    saved_places: list[SavedPlaceProfile]
    emergency_details: EmergencyDetailsProfile
    profile_photo_data: str | None


ProfileMigrationCategory = Literal[
    "profile_photo",
    "vehicle_details",
    "emergency_contacts",
    "saved_places",
]


class AccountProfileMigrationUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    device_id: str = Field(min_length=8, max_length=80)
    category: Literal["vehicle_details", "emergency_contacts", "saved_places"]
    vehicle_number: str | None = Field(default=None, min_length=1, max_length=16)
    emergency_contacts: list[EmergencyContactProfile] | None = None
    saved_places: list[SavedPlaceProfile] | None = None

    @model_validator(mode="after")
    def category_matches_payload(self):
        fields = {
            "vehicle_details": self.vehicle_number,
            "emergency_contacts": self.emergency_contacts,
            "saved_places": self.saved_places,
        }
        if fields[self.category] is None or any(
            value is not None for key, value in fields.items() if key != self.category
        ):
            raise ValueError("Provide data for exactly the selected migration category.")
        return self


class AccountProfileMigrationStatus(BaseModel):
    completed_categories: list[ProfileMigrationCategory]


class AccountProfileMigrationOut(BaseModel):
    imported: bool
    profile: AccountProfileOut


class SavedRouteCreate(BaseModel):
    user_id: str
    origin_name: str
    destination_name: str
    distance_km: float = 0
    duration_minutes: float = 0
    safety_score: float = 0
    route_type: str = "fastest"
    provider: str = "safepath"
    is_saved: bool = True


class SavedRouteOut(SavedRouteCreate):
    model_config = ConfigDict(from_attributes=True)

    id: int
    created_at: datetime