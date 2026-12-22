import os
import tempfile

os.environ["DATABASE_URL"] = f"sqlite+aiosqlite:///{tempfile.mkdtemp()}/test.db"
os.environ["OPENAI_API_KEY"] = ""

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402

P = "/api/v1"


def test_full_flow():
    with TestClient(app) as c:
        assert c.get(f"{P}/health").json()["status"] == "ok"

        # SOS
        r = c.post(f"{P}/sos", json={"lat": 12.97, "lng": 77.59, "incident_type": "accident"})
        assert r.status_code == 201, r.text
        sos = r.json()
        assert {u["agency"] for u in sos["notified"]} == {"police", "ambulance"}
        r = c.post(f"{P}/sos/{sos['id']}/ack", json={"unit_id": sos["notified"][0]["unit_id"], "status": "en_route"})
        assert r.json()["status"] == "responding"
        assert c.get(f"{P}/sos/9999").status_code == 404

        # Detection -> auto SOS + hazard
        r = c.post(f"{P}/incidents", json={"lat": 12.975, "lng": 77.595, "incident_type": "flood",
                                           "severity": "critical", "confidence": 0.93})
        assert r.status_code == 201
        assert r.json()["sos_id"] is not None

        # Community reports: unrelated far report is not validated; matching one is
        r = c.post(f"{P}/reports", json={"lat": 12.9751, "lng": 77.5951, "incident_type": "flood",
                                         "description": "Water is knee deep on the road", "user_id": "u1"})
        assert r.json()["validated"] is True
        r = c.post(f"{P}/reports", json={"lat": 13.5, "lng": 77.0, "incident_type": "fire", "user_id": "u2"})
        assert r.json()["validated"] is False

        hz = c.get(f"{P}/hazards/active").json()
        assert len(hz) == 2

        # Community report lifecycle and duplicate vote protection
        pothole = c.post(f"{P}/reports", json={
            "lat": 12.976, "lng": 77.596, "incident_type": "pothole",
            "description": "Large pothole near the intersection", "user_id": "mobile-u1",
        })
        assert pothole.status_code == 201, pothole.text
        report_id = pothole.json()["id"]
        assert pothole.json()["incident_type"] == "pothole"
        vote = c.post(f"{P}/reports/{report_id}/vote", json={"user_id": "voter-u1", "vote": "up"})
        assert vote.status_code == 200, vote.text
        assert vote.json()["upvotes"] == 1
        duplicate = c.post(f"{P}/reports/{report_id}/vote", json={"user_id": "voter-u1", "vote": "down"})
        assert duplicate.status_code == 409
        verify = c.post(f"{P}/reports/{report_id}/verify")
        assert verify.status_code == 200
        bad_vote = c.post(f"{P}/reports/{report_id}/vote", json={"user_id": "voter-u1", "vote": "down"})
        assert bad_vote.status_code == 409
        resolve = c.post(f"{P}/reports/{report_id}/resolve", json={"resolved": True})
        assert resolve.status_code == 200
        assert resolve.json()["resolved"] is True

        area = c.get(f"{P}/reports/area?min_lat=12&min_lng=77&max_lat=13&max_lng=78")
        assert area.status_code == 200

        reject_upload = c.post(f"{P}/reports/upload", files={"file": ("note.txt", b"not an image", "text/plain")})
        assert reject_upload.status_code == 415

        # Routing must avoid the hazard that the fastest route crosses
        body = {"origin": {"lat": 12.96, "lng": 77.58}, "destination": {"lat": 12.99, "lng": 77.61}, "k": 3}
        r = c.post(f"{P}/routes/safe", json=body)
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["routes"]
        best = data["routes"][0]
        assert best["safety_score"] >= 90
        if data["baseline_hazards"]:
            assert best["hazards_avoided"]

        # Advisory (rule-based fallback, no API key)
        r = c.post(f"{P}/advisory/chat", json={"message": "what should I do?", "lat": 12.975, "lng": 77.595,
                                              "sos_id": sos["id"]})
        assert r.status_code == 200
        assert r.json()["source"] == "fallback"
        assert "112" in r.json()["answer"]


def test_user_password_signup_and_login():
    payload = {
        "email": "password-user@example.com",
        "display_name": "Password User",
        "password": "SafePath9!",
        "password_confirmation": "SafePath9!",
    }
    with TestClient(app) as c:
        created = c.post(f"{P}/users", json=payload)
        assert created.status_code == 201, created.text
        assert "password_hash" not in created.json()
        assert created.json()["user"]["email"] == payload["email"]
        assert created.json()["access_token"]

        login = c.post(f"{P}/users/login", json={"email": payload["email"], "password": payload["password"]})
        assert login.status_code == 200, login.text
        assert login.json()["user"]["id"] == created.json()["user"]["id"]

        wrong_password = c.post(f"{P}/users/login", json={"email": payload["email"], "password": "WrongPass9!"})
        assert wrong_password.status_code == 401

        weak_password = {**payload, "email": "weak-user@example.com", "password": "123!", "password_confirmation": "123!"}
        assert c.post(f"{P}/users", json=weak_password).status_code == 422

        common_password = {**payload, "email": "common-user@example.com", "password": "Password1!", "password_confirmation": "Password1!"}
        assert c.post(f"{P}/users", json=common_password).status_code == 422

        mismatched_password = {**payload, "email": "mismatch-user@example.com", "password_confirmation": "Different9!"}
        assert c.post(f"{P}/users", json=mismatched_password).status_code == 422

        invalid_passwords = [
            "Pass1!a",
            "a" * 62 + "A1!",
            "passcode1!",
            "PASSCODE1!",
            "Passcode!!",
            "Passcode12",
            "Pass word1!",
        ]
        for index, invalid_password in enumerate(invalid_passwords):
            invalid_payload = {
                **payload,
                "email": f"invalid-password-{index}@example.com",
                "password": invalid_password,
                "password_confirmation": invalid_password,
            }
            assert c.post(f"{P}/users", json=invalid_payload).status_code == 422


def test_account_profile_is_private_and_available_across_sessions():
    payload = {
        "email": "profile-sync@example.com",
        "display_name": "Profile Owner",
        "password": "SafePath9!",
        "password_confirmation": "SafePath9!",
    }
    with TestClient(app) as c:
        created = c.post(f"{P}/users", json=payload)
        assert created.status_code == 201, created.text
        token = created.json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}

        assert c.get(f"{P}/users/profile").status_code == 401
        initial = c.get(f"{P}/users/profile", headers=headers)
        assert initial.status_code == 200, initial.text
        assert initial.json()["initialized"] is False

        updated = c.patch(f"{P}/users/profile", headers=headers, json={
            "display_name": "Profile Owner",
            "phone_number": "+919876543210",
            "vehicle_number": "KA03AB1234",
            "emergency_contacts": [{"id": "contact-1", "name": "Emergency Contact", "phone": "9876543210"}],
            "saved_places": [{"name": "Home", "lat": 12.97, "lng": 77.59}],
            "emergency_details": {
                "name": "Profile Owner",
                "phone": "+919876543210",
                "blood_group": "O+",
                "notes": "Allergy information",
                "share_info": True,
            },
        })
        assert updated.status_code == 200, updated.text
        assert updated.json()["vehicle_number"] == "KA03AB1234"
        assert updated.json()["emergency_contacts"][0]["name"] == "Emergency Contact"

        photo = c.put(
            f"{P}/users/profile/photo",
            headers=headers,
            files={"file": ("profile.png", b"profile-image-bytes", "image/png")},
        )
        assert photo.status_code == 200, photo.text
        assert photo.json()["profile_photo_data"].startswith("data:image/png;base64,")

        login = c.post(f"{P}/users/login", json={"email": payload["email"], "password": payload["password"]})
        assert login.status_code == 200, login.text
        second_headers = {"Authorization": f"Bearer {login.json()['access_token']}"}
        synced = c.get(f"{P}/users/profile", headers=second_headers)
        assert synced.status_code == 200, synced.text
        assert synced.json()["saved_places"][0]["name"] == "Home"
        assert synced.json()["emergency_details"]["blood_group"] == "O+"
        assert synced.json()["profile_photo_data"] == photo.json()["profile_photo_data"]

        user_id = login.json()["user"]["id"]
        saved_route = c.post(f"{P}/routes", headers=second_headers, json={
            "user_id": user_id,
            "origin_name": "Home",
            "destination_name": "Work",
            "distance_km": 10,
        })
        assert saved_route.status_code == 201, saved_route.text
        assert c.get(f"{P}/routes?user_id={user_id}", headers=second_headers).json()[0]["destination_name"] == "Work"
        assert c.get(f"{P}/routes?user_id={user_id}").status_code == 401
        assert c.post(f"{P}/routes", headers=second_headers, json={
            "user_id": "another-account",
            "origin_name": "Home",
            "destination_name": "Private",
        }).status_code == 403

        other_payload = {
            "email": "other-profile@example.com",
            "password": "SafePath9!",
            "password_confirmation": "SafePath9!",
        }
        other = c.post(f"{P}/users", json=other_payload)
        assert other.status_code == 201, other.text
        other_headers = {"Authorization": f"Bearer {other.json()['access_token']}"}
        saved_route_id = saved_route.json()["id"]
        assert c.delete(f"{P}/routes/{saved_route_id}").status_code == 401
        assert c.delete(f"{P}/routes/{saved_route_id}", headers=other_headers).status_code == 403
        assert c.delete(f"{P}/routes/{saved_route_id}", headers=second_headers).status_code == 204
        assert c.delete(f"{P}/routes/{saved_route_id}", headers=second_headers).status_code == 404
        other_profile = c.get(f"{P}/users/profile", headers=other_headers)
        assert other_profile.status_code == 200
        assert other_profile.json()["profile_photo_data"] is None
        assert other_profile.json()["emergency_contacts"] == []
        assert c.get(f"{P}/users/{user_id}", headers=other_headers).status_code == 403
        assert c.get(f"{P}/users/by-email?email={payload['email']}", headers=other_headers).status_code == 403

        assert c.delete(f"{P}/users/session", headers=headers).status_code == 204
        assert c.get(f"{P}/users/profile", headers=headers).status_code == 401


def test_profile_migration_requires_authentication_and_is_idempotent():
    payload = {
        "email": "profile-migration@example.com",
        "password": "SafePath9!",
        "password_confirmation": "SafePath9!",
    }
    device_id = "safepath-device-test-1234"
    with TestClient(app) as c:
        created = c.post(f"{P}/users", json=payload)
        assert created.status_code == 201, created.text
        headers = {"Authorization": f"Bearer {created.json()['access_token']}"}

        assert c.get(f"{P}/users/profile/migrations?device_id={device_id}").status_code == 401
        assert c.post(f"{P}/users/profile/migrations", json={
            "device_id": device_id,
            "category": "vehicle_details",
            "vehicle_number": "KA03AB1234",
        }).status_code == 401

        vehicle_payload = {
            "device_id": device_id,
            "category": "vehicle_details",
            "vehicle_number": "KA03AB1234",
        }
        vehicle = c.post(f"{P}/users/profile/migrations", headers=headers, json=vehicle_payload)
        assert vehicle.status_code == 200, vehicle.text
        assert vehicle.json()["imported"] is True
        assert vehicle.json()["profile"]["vehicle_number"] == "KA03AB1234"
        repeated_vehicle = c.post(f"{P}/users/profile/migrations", headers=headers, json=vehicle_payload)
        assert repeated_vehicle.status_code == 200, repeated_vehicle.text
        assert repeated_vehicle.json()["imported"] is False
        changed_vehicle = {**vehicle_payload, "vehicle_number": "KA05CD9999"}
        assert c.post(f"{P}/users/profile/migrations", headers=headers, json=changed_vehicle).status_code == 409

        c.patch(f"{P}/users/profile", headers=headers, json={
            "emergency_contacts": [{"id": "server-contact", "name": "Alex", "phone": "9876543210"}],
            "saved_places": [{"name": "Home", "lat": 12.97, "lng": 77.59}],
        })
        contacts_payload = {
            "device_id": device_id,
            "category": "emergency_contacts",
            "emergency_contacts": [
                {"id": "duplicate-contact", "name": " alex ", "phone": "+91 9876543210"},
                {"id": "new-contact", "name": "Sam", "phone": "9000000000"},
            ],
        }
        contacts = c.post(f"{P}/users/profile/migrations", headers=headers, json=contacts_payload)
        assert contacts.status_code == 200, contacts.text
        assert len(contacts.json()["profile"]["emergency_contacts"]) == 2
        assert c.post(f"{P}/users/profile/migrations", headers=headers, json=contacts_payload).json()["imported"] is False

        places_payload = {
            "device_id": device_id,
            "category": "saved_places",
            "saved_places": [
                {"name": " home ", "lat": 12.97, "lng": 77.59},
                {"name": "Office", "lat": 12.98, "lng": 77.6},
            ],
        }
        places = c.post(f"{P}/users/profile/migrations", headers=headers, json=places_payload)
        assert places.status_code == 200, places.text
        assert len(places.json()["profile"]["saved_places"]) == 2
        assert c.post(f"{P}/users/profile/migrations", headers=headers, json=places_payload).json()["imported"] is False

        photo = c.post(
            f"{P}/users/profile/migrations/photo",
            headers=headers,
            data={"device_id": device_id},
            files={"file": ("profile.png", b"profile-image-bytes", "image/png")},
        )
        assert photo.status_code == 200, photo.text
        assert photo.json()["profile"]["profile_photo_data"].startswith("data:image/png;base64,")
        repeated_photo = c.post(
            f"{P}/users/profile/migrations/photo",
            headers=headers,
            data={"device_id": device_id},
            files={"file": ("profile.png", b"profile-image-bytes", "image/png")},
        )
        assert repeated_photo.status_code == 200, repeated_photo.text
        assert repeated_photo.json()["imported"] is False

        status = c.get(
            f"{P}/users/profile/migrations?device_id={device_id}",
            headers=headers,
        )
        assert status.status_code == 200, status.text
        assert set(status.json()["completed_categories"]) == {
            "vehicle_details",
            "emergency_contacts",
            "saved_places",
            "profile_photo",
        }


def test_report_owner_can_delete_report():
    with TestClient(app) as c:
        created = c.post(f"{P}/reports", json={
            "user_id": "report-owner",
            "incident_type": "pothole",
            "lat": 12.97,
            "lng": 77.59,
        })
        assert created.status_code == 201, created.text
        report_id = created.json()["id"]
        assert created.json()["user_id"] == "report-owner"
        assert c.delete(f"{P}/reports/{report_id}?user_id=other-user").status_code == 403
        assert c.delete(f"{P}/reports/{report_id}?user_id=report-owner").status_code == 204
        assert c.get(f"{P}/reports/{report_id}").status_code == 404