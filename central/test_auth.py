#!/usr/bin/env python3
"""
Unit & API Integration Tests for Dashboard Admin Authentication (admin_users + JWT).
Runs cleanly in isolated SQLite memory mode without external dependencies.
"""

import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from fastapi.testclient import TestClient

import db
import auth
from main import app


class TestDashboardAuthentication(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        os.environ["INGEST_API_KEY"] = ""
        os.environ["DASHBOARD_JWT_SECRET"] = "unit-test-jwt-secret-key"
        os.environ["DASHBOARD_ADMIN_USER"] = "admin"
        os.environ["DASHBOARD_ADMIN_PASSWORD"] = "TestPass@2026"

    def setUp(self):
        os.environ["DASHBOARD_AUTH_ENABLED"] = "true"
        db.init_db("sqlite:///:memory:")
        db.ensure_admin_user("admin", auth.hash_password("TestPass@2026"))
        self.client = TestClient(app)

    def tearDown(self):
        os.environ["DASHBOARD_AUTH_ENABLED"] = "false"
        db.close_db()

    def test_1_pbkdf2_password_hashing_and_verification(self):
        hashed = auth.hash_password("Secret#123")
        self.assertTrue(hashed.startswith("pbkdf2_sha256$"))
        self.assertTrue(auth.verify_password("Secret#123", hashed))
        self.assertFalse(auth.verify_password("WrongPass", hashed))
        self.assertFalse(auth.verify_password("Secret#123", "invalid_format"))

    def test_2_jwt_issue_verify_and_tamper_rejection(self):
        token, ttl = auth.create_access_token("admin", expires_seconds=300)
        self.assertGreaterEqual(ttl, 60)
        claims = auth.verify_access_token(token)
        self.assertIsNotNone(claims)
        self.assertEqual(claims["sub"], "admin")

        # Tamper signature
        parts = token.split(".")
        bad_token = f"{parts[0]}.{parts[1]}.invalidSignature000"
        self.assertIsNone(auth.verify_access_token(bad_token))

        # Expired token forged with past exp
        import hmac, json, hashlib, time
        hdr = auth._b64url_encode(json.dumps({"alg": "HS256", "typ": "JWT"}).encode())
        pay = auth._b64url_encode(
            json.dumps({"sub": "admin", "exp": int(time.time()) - 60}).encode()
        )
        sig = auth._b64url_encode(
            hmac.new(auth._get_jwt_secret(), f"{hdr}.{pay}".encode("ascii"), hashlib.sha256).digest()
        )
        self.assertIsNone(auth.verify_access_token(f"{hdr}.{pay}.{sig}"))

    def test_3_seed_admin_user_idempotent(self):
        user = db.get_admin_user("admin")
        self.assertIsNotNone(user)
        self.assertEqual(user["username"], "admin")
        created_again = db.ensure_admin_user("admin", auth.hash_password("AnotherPass"))
        self.assertFalse(created_again)
        # Existing password remains valid
        preserved = db.get_admin_user("admin")
        self.assertTrue(auth.verify_password("TestPass@2026", preserved["password_hash"]))

    def test_4_protected_endpoints_reject_unauthenticated_requests(self):
        for path in (
            "/api/v1/incidents",
            "/api/v1/incidents/stats",
            "/api/v1/telemetry",
            "/api/v1/telemetry/stats",
            "/api/v1/auth/me",
        ):
            res = self.client.get(path)
            self.assertEqual(res.status_code, 401, f"Expected 401 on {path}")

        # Health endpoint stays publicly reachable
        health_res = self.client.get("/health")
        self.assertEqual(health_res.status_code, 200)

    def test_5_login_flow_and_authorized_requests(self):
        bad_login = self.client.post(
            "/api/v1/auth/login",
            json={"username": "admin", "password": "wrong-password"},
        )
        self.assertEqual(bad_login.status_code, 401)

        ok_login = self.client.post(
            "/api/v1/auth/login",
            json={"username": "admin", "password": "TestPass@2026"},
        )
        self.assertEqual(ok_login.status_code, 200)
        body = ok_login.json()
        self.assertEqual(body["token_type"], "bearer")
        self.assertEqual(body["username"], "admin")
        token = body["access_token"]

        headers = {"Authorization": f"Bearer {token}"}
        me_res = self.client.get("/api/v1/auth/me", headers=headers)
        self.assertEqual(me_res.status_code, 200)
        self.assertTrue(me_res.json()["authenticated"])
        self.assertEqual(me_res.json()["username"], "admin")

        inc_res = self.client.get("/api/v1/incidents", headers=headers)
        self.assertEqual(inc_res.status_code, 200)
        self.assertIsInstance(inc_res.json(), list)

        stats_res = self.client.get("/api/v1/incidents/stats", headers=headers)
        self.assertEqual(stats_res.status_code, 200)


if __name__ == "__main__":
    unittest.main(verbosity=2)
