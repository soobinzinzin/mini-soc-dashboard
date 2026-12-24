#!/usr/bin/env python3
"""
Authentication and JWT Session Utilities for Mini-SOC Central API.
Implements PBKDF2-HMAC-SHA256 password hashing and RFC 7519 HS256 JWT tokens
using only Python 3.11 standard library primitives.
"""

import os
import hmac
import json
import time
import base64
import hashlib
import secrets
import logging
from typing import Optional, Dict, Any, Tuple

logger = logging.getLogger("IngestionAPI.Auth")

_PBKDF2_SCHEME = "pbkdf2_sha256"
_PBKDF2_ITERATIONS = 120_000
_DEFAULT_TTL_SECONDS = 28_800  # 8 hours
_EPHEMERAL_FALLBACK_SECRET = secrets.token_hex(32)
_WARNED_EPHEMERAL_SECRET = False


def is_auth_enabled() -> bool:
    """Return True when Dashboard Bearer JWT enforcement is enabled."""
    return os.getenv("DASHBOARD_AUTH_ENABLED", "false").strip().lower() in (
        "1",
        "true",
        "yes",
    )


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(segment: str) -> bytes:
    padding = "=" * (-len(segment) % 4)
    return base64.urlsafe_b64decode(segment + padding)


def _get_jwt_secret() -> bytes:
    """Resolve HMAC signing secret from environment with safe local fallback."""
    global _WARNED_EPHEMERAL_SECRET
    secret = os.getenv("DASHBOARD_JWT_SECRET", "").strip()
    if secret:
        return secret.encode("utf-8")

    ingest_key = os.getenv("INGEST_API_KEY", "").strip()
    if ingest_key:
        return hashlib.sha256(f"jwt:{ingest_key}".encode("utf-8")).digest()

    if not _WARNED_EPHEMERAL_SECRET:
        logger.warning(
            "DASHBOARD_JWT_SECRET is not set; using ephemeral process secret."
        )
        _WARNED_EPHEMERAL_SECRET = True
    return _EPHEMERAL_FALLBACK_SECRET.encode("utf-8")


def hash_password(password: str, iterations: int = _PBKDF2_ITERATIONS) -> str:
    """Hash a plaintext password with PBKDF2-HMAC-SHA256 and a 16-byte random salt."""
    if not isinstance(password, str) or not password:
        raise ValueError("Password must be a non-empty string")
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt,
        iterations,
    )
    return f"{_PBKDF2_SCHEME}${iterations}${salt.hex()}${digest.hex()}"


def verify_password(plain_password: str, stored_hash: str) -> bool:
    """Verify plaintext password against stored PBKDF2-HMAC-SHA256 hash."""
    if not isinstance(plain_password, str) or not isinstance(stored_hash, str):
        return False
    parts = stored_hash.split("$")
    if len(parts) != 4 or parts[0] != _PBKDF2_SCHEME:
        return False
    try:
        iterations = int(parts[1])
        if iterations < 10_000:
            return False
        salt = bytes.fromhex(parts[2])
        expected_digest = bytes.fromhex(parts[3])
    except ValueError:
        return False

    candidate = hashlib.pbkdf2_hmac(
        "sha256",
        plain_password.encode("utf-8"),
        salt,
        iterations,
    )
    return hmac.compare_digest(candidate, expected_digest)


def create_access_token(
    username: str,
    expires_seconds: Optional[int] = None,
) -> Tuple[str, int]:
    """Create a signed HS256 JWT access token and return (token, ttl_seconds)."""
    ttl = expires_seconds
    if ttl is None:
        try:
            ttl = int(os.getenv("DASHBOARD_TOKEN_TTL_SECONDS", str(_DEFAULT_TTL_SECONDS)))
        except ValueError:
            ttl = _DEFAULT_TTL_SECONDS
    ttl = max(60, ttl)

    now = int(time.time())
    header = {"alg": "HS256", "typ": "JWT"}
    payload = {
        "sub": username,
        "role": "admin",
        "iat": now,
        "exp": now + ttl,
    }
    header_b64 = _b64url_encode(json.dumps(header, separators=(",", ":")).encode("utf-8"))
    payload_b64 = _b64url_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
    sig = hmac.new(_get_jwt_secret(), signing_input, hashlib.sha256).digest()
    token = f"{header_b64}.{payload_b64}.{_b64url_encode(sig)}"
    return token, ttl


def verify_access_token(token: str) -> Optional[Dict[str, Any]]:
    """Validate HS256 JWT signature and expiration; return claims dict or None."""
    if not isinstance(token, str):
        return None
    parts = token.strip().split(".")
    if len(parts) != 3:
        return None
    header_b64, payload_b64, sig_b64 = parts
    try:
        header = json.loads(_b64url_decode(header_b64).decode("utf-8"))
        if header.get("alg") != "HS256" or header.get("typ") != "JWT":
            return None
        signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
        expected_sig = hmac.new(_get_jwt_secret(), signing_input, hashlib.sha256).digest()
        provided_sig = _b64url_decode(sig_b64)
        if not hmac.compare_digest(expected_sig, provided_sig):
            return None

        payload = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
        exp = payload.get("exp")
        sub = payload.get("sub")
        if not isinstance(sub, str) or not sub:
            return None
        if not isinstance(exp, (int, float)) or time.time() >= float(exp):
            return None
        return payload
    except Exception:
        return None
