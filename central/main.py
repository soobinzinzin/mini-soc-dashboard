#!/usr/bin/env python3
"""
Central Ingestion REST API for Mini-SOC
Receives, validates, and stores telemetry logs forwarded from remote sensor agents
into PostgreSQL persistent database.
"""

import os
import hmac
import uuid
import asyncio
import logging
from datetime import datetime
from typing import List, Optional, Union

from fastapi import FastAPI, Header, HTTPException, Query, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from schemas import TelemetryPayload, TelemetryResponse, TelemetryStats, LoginRequest, LoginResponse
from db import (
    init_db,
    close_db,
    check_connection,
    upsert_sensor,
    insert_raw_alert,
    get_raw_alerts,
    get_stats,
    truncate_raw_alerts,
    get_admin_user,
    ensure_admin_user,
)
from auth import (
    hash_password,
    verify_password,
    create_access_token,
    verify_access_token,
    is_auth_enabled,
)
from correlation import (
    process_new_alert,
    close_stale_incidents,
    get_incidents,
    get_incident_stats
)

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] [IngestionAPI] %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S"
)
logger = logging.getLogger("IngestionAPI")

# Initialize FastAPI App
app = FastAPI(
    title="Mini-SOC Central Ingestion API",
    description="Central ingestion point for distributed Snort sensor telemetry backed by PostgreSQL",
    version="2.0.0"
)

_PROTECTED_GET_PATHS = {
    "/api/v1/incidents",
    "/api/v1/incidents/stats",
    "/api/v1/telemetry",
    "/api/v1/telemetry/stats",
    "/api/v1/auth/me",
}


def _extract_bearer_token(auth_header: Optional[str]) -> Optional[str]:
    if not auth_header:
        return None
    parts = auth_header.strip().split(" ", 1)
    if len(parts) != 2 or parts[0].lower() != "bearer":
        return None
    return parts[1].strip() or None


# Security middleware runs inside CORSMiddleware (registered before CORS so CORS wraps all 401/403 responses)
@app.middleware("http")
async def security_guard_middleware(request: Request, call_next):
    if request.url.path == "/api/v1/telemetry" and request.method in ("POST", "DELETE"):
        if request.method == "DELETE" and os.getenv("ALLOW_TELEMETRY_TRUNCATE", "false").lower() != "true":
            return JSONResponse(
                status_code=status.HTTP_403_FORBIDDEN,
                content={"detail": "Telemetry truncation is disabled. Set ALLOW_TELEMETRY_TRUNCATE=true to enable."}
            )
        expected = os.getenv("INGEST_API_KEY", "").strip()
        if expected:
            provided = request.headers.get("x-api-key", "")
            if not hmac.compare_digest(provided, expected):
                return JSONResponse(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    content={"detail": "Invalid or missing API key"}
                )
    elif is_auth_enabled() and request.method == "GET" and request.url.path in _PROTECTED_GET_PATHS:
        token = _extract_bearer_token(request.headers.get("authorization"))
        if not token or verify_access_token(token) is None:
            return JSONResponse(
                status_code=status.HTTP_401_UNAUTHORIZED,
                content={"detail": "Authentication required"},
                headers={"WWW-Authenticate": "Bearer"},
            )
    return await call_next(request)


# Configure CORS for dashboard integration (React)
dashboard_origin_env = os.getenv("DASHBOARD_ORIGIN", "http://localhost:5173,http://127.0.0.1:5173")
if dashboard_origin_env == "*":
    cors_origins = ["*"]
    logger.warning(
        "CORS allow_origins is set to wildcard '*' for development/lab. "
        "WARNING: Wildcard origin cannot be used with credentials/cookies when real authentication is implemented."
    )
else:
    cors_origins = [orig.strip() for orig in dashboard_origin_env.split(",") if orig.strip()]
    logger.info(f"CORS configured with explicit origins: {cors_origins}")

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=False if cors_origins == ["*"] else True,
    allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "X-API-Key", "Authorization"],
)


def _verify_api_key(x_api_key: Optional[str]) -> None:
    """Verify X-API-Key when INGEST_API_KEY is configured."""
    expected = os.getenv("INGEST_API_KEY", "").strip()
    if not expected:
        return
    provided = x_api_key if isinstance(x_api_key, str) else ""
    if not hmac.compare_digest(provided, expected):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing API key"
        )

# Background task for closing stale incidents
_stale_checker_task = None


async def _stale_incident_checker():
    """Background coroutine: close stale incidents every 5 seconds."""
    while True:
        try:
            await asyncio.sleep(5)
            closed = close_stale_incidents()
            if closed > 0:
                logger.info(f"Background checker: closed {closed} stale incident(s).")
        except asyncio.CancelledError:
            logger.info("Stale incident checker stopped.")
            break
        except Exception as e:
            logger.error(f"Stale incident checker error: {e}")


@app.on_event("startup")
async def startup_event():
    """
    Initialize database connection on application startup.
    Start background task for closing stale incidents.
    """
    global _stale_checker_task
    db_url = os.getenv("DATABASE_URL")
    logger.info("Initializing Central Ingestion API service...")
    if not db_url:
        logger.warning("DATABASE_URL environment variable is not defined.")
    else:
        connected = init_db(db_url)
        if connected:
            logger.info("PostgreSQL database connection established successfully.")
            admin_user = os.getenv("DASHBOARD_ADMIN_USER", "admin").strip() or "admin"
            admin_pass = os.getenv("DASHBOARD_ADMIN_PASSWORD", "").strip()
            if admin_pass:
                created = ensure_admin_user(admin_user, hash_password(admin_pass))
                logger.info(
                    f"Admin account '{admin_user}' {'seeded' if created else 'verified'} in admin_users."
                )
            # Start background task for closing stale incidents
            _stale_checker_task = asyncio.create_task(_stale_incident_checker())
            logger.info("Stale incident checker background task started (interval: 5s).")
        else:
            logger.error("Could not connect to database on startup. Endpoints will report 500 until DB is ready.")


@app.on_event("shutdown")
async def shutdown_event():
    """Close database pool and stop background tasks on shutdown."""
    global _stale_checker_task
    logger.info("Shutting down Ingestion API service...")
    if _stale_checker_task and not _stale_checker_task.done():
        _stale_checker_task.cancel()
        try:
            await _stale_checker_task
        except asyncio.CancelledError:
            pass
    close_db()
    logger.info("Database connections closed.")


@app.get("/", tags=["Info"])
def get_root():
    return {
        "service": "Mini-SOC Central Ingestion API",
        "version": "2.0.0",
        "storage": "PostgreSQL",
        "status": "operational",
        "docs_url": "/docs",
        "telemetry_endpoint": "/api/v1/telemetry"
    }


@app.get("/health", tags=["Health"])
def health_check():
    """
    Health check endpoint.
    Performs SELECT 1 to verify database connectivity.
    """
    db_ok = check_connection()
    db_status = "ok" if db_ok else "error"
    overall_status = "healthy" if db_ok else "degraded"

    return {
        "status": overall_status,
        "service": "ingestion-api",
        "database": db_status,
        "timestamp": datetime.utcnow().isoformat() + "Z"
    }


@app.post(
    "/api/v1/telemetry",
    response_model=TelemetryResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["Telemetry"]
)
def ingest_telemetry(
    payload: Union[TelemetryPayload, List[TelemetryPayload]],
    x_api_key: Optional[str] = Header(default=None, alias="X-API-Key")
):
    """
    Ingest telemetry events from sensor agents.
    Supports single event object or list of events (Fluent Bit compatibility).
    Upserts sensor info and persists raw alerts to PostgreSQL.
    Returns HTTP 500 on database errors to allow agent retries.
    """
    _verify_api_key(x_api_key)
    items = payload if isinstance(payload, list) else [payload]
    if len(items) > 500:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Batch size exceeds limit (500)"
        )
    received_at = datetime.utcnow().isoformat() + "Z"
    last_id = None

    for item in items:
        record = item.model_dump() if hasattr(item, "model_dump") else item.dict()
        telemetry_id = record.get("telemetry_id")
        if not telemetry_id:
            telemetry_id = str(uuid.uuid4())
        last_id = telemetry_id

        alert_data = {
            "telemetry_id": telemetry_id,
            "sensor_id": record["sensor_id"],
            "site": record["site"],
            "gid": record.get("gid", 1),
            "sid": record["sid"],
            "rev": record.get("rev", 1),
            "signature": record["signature"],
            "priority": record.get("priority", 0),
            "protocol": record["protocol"],
            "src_ip": record.get("src_ip"),
            "src_port": record.get("src_port"),
            "dst_ip": record.get("dst_ip"),
            "dst_port": record.get("dst_port"),
            "raw_log": record.get("raw_log") or "",
            "alert_timestamp": record["timestamp"],
            "received_at": received_at
        }

        try:
            # 1. Upsert sensor metadata
            upsert_sensor(sensor_id=record["sensor_id"], site=record["site"])

            # 2. Insert raw alert into PostgreSQL
            inserted = insert_raw_alert(alert_data)
            if inserted:
                logger.info(
                    f"INGESTED TELEMETRY [{record['site'].upper()}] - SID:{record['sid']} "
                    f"'{record['signature']}' | {record['protocol']} {record['src_ip']}:"
                    f"{record.get('src_port') or '*'} -> {record['dst_ip']}:{record.get('dst_port') or '*'}"
                )
                # 3. Correlate alert into incident
                process_new_alert(alert_data)
            else:
                logger.warning(f"Duplicate alert skipped: telemetry_id={telemetry_id}")

        except Exception as e:
            logger.error(f"Database error during telemetry ingestion: {e}")
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Internal database error"
            )

    return TelemetryResponse(
        status="success",
        message=f"Telemetry ingested successfully ({len(items)} record(s))",
        received_at=received_at,
        telemetry_id=last_id
    )


@app.get("/api/v1/telemetry", response_model=List[dict], tags=["Telemetry"])
def list_telemetry(
    site: Optional[str] = Query(None, description="Filter by site (hq, serverfarm, dmz)"),
    protocol: Optional[str] = Query(None, description="Filter by protocol (TCP, ICMP, UDP)"),
    sid: Optional[int] = Query(None, description="Filter by Snort SID"),
    limit: int = Query(50, ge=1, le=500, description="Max number of items to return")
):
    """
    Retrieve recent telemetry records from raw_alerts with optional filtering.
    """
    # Sanitize default values when called directly in unit tests without FastAPI DI
    effective_site = site if isinstance(site, str) else None
    effective_proto = protocol if isinstance(protocol, str) else None
    effective_sid = sid if isinstance(sid, int) else None
    effective_limit = limit if isinstance(limit, int) else 50

    try:
        return get_raw_alerts(
            limit=effective_limit,
            site=effective_site,
            protocol=effective_proto,
            sid=effective_sid
        )
    except Exception as e:
        logger.error(f"Failed to query telemetry records: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Internal database error"
        )


@app.get("/api/v1/telemetry/stats", response_model=TelemetryStats, tags=["Telemetry"])
def get_telemetry_stats():
    """
    Calculate and return aggregate telemetry statistics directly from PostgreSQL.
    """
    try:
        stats_data = get_stats()
        return TelemetryStats(**stats_data)
    except Exception as e:
        logger.error(f"Failed to compute telemetry stats: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Internal database error"
        )


@app.delete("/api/v1/telemetry", tags=["Telemetry"])
def clear_telemetry(x_api_key: Optional[str] = Header(default=None, alias="X-API-Key")):
    """
    Clear all telemetry from raw_alerts (for testing and reset).
    Disabled by default unless ALLOW_TELEMETRY_TRUNCATE=true and valid X-API-Key is provided.
    """
    if os.getenv("ALLOW_TELEMETRY_TRUNCATE", "false").lower() != "true":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Telemetry truncation is disabled. Set ALLOW_TELEMETRY_TRUNCATE=true to enable."
        )
    _verify_api_key(x_api_key)
    logger.warning("DANGEROUS OPERATION: Truncating raw_alerts table via DELETE /api/v1/telemetry")
    try:
        count = truncate_raw_alerts()
        logger.info(f"Cleared {count} telemetry records from PostgreSQL.")
        return {"status": "success", "cleared_records": count}
    except Exception as e:
        logger.error(f"Failed to clear telemetry table: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Internal database error"
        )


# =============================================================================
# INCIDENTS ENDPOINTS (Alert Correlation Engine)
# =============================================================================

@app.get("/api/v1/incidents", response_model=List[dict], tags=["Incidents"])
def list_incidents(
    status_filter: Optional[str] = Query(
        "all",
        alias="status",
        description="Filter by status: open, closed, or all (default)"
    ),
    limit: int = Query(50, ge=1, le=500, description="Max number of items to return")
):
    """
    Retrieve incidents sorted by last_alert_at descending.
    Supports filtering by status (open/closed/all).
    """
    effective_status = status_filter if status_filter in ("open", "closed", "all") else "all"
    try:
        return get_incidents(status_filter=effective_status, limit=limit)
    except Exception as e:
        logger.error(f"Failed to query incidents: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Internal database error"
        )


@app.get("/api/v1/incidents/stats", tags=["Incidents"])
def get_incidents_stats():
    """
    Return aggregate incident statistics by severity and status.
    """
    try:
        return get_incident_stats()
    except Exception as e:
        logger.error(f"Failed to compute incident stats: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Internal database error"
        )


# =============================================================================
# AUTHENTICATION ENDPOINTS (Dashboard Admin Session)
# =============================================================================

_DUMMY_PBKDF2_HASH = hash_password("timing-padding-secret")


@app.post("/api/v1/auth/login", response_model=LoginResponse, tags=["Auth"])
def admin_login(payload: LoginRequest):
    """Verify admin credentials against admin_users and issue a signed HS256 JWT."""
    username = payload.username.strip()
    user = get_admin_user(username)
    if not user:
        verify_password(payload.password, _DUMMY_PBKDF2_HASH)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password",
        )
    if not verify_password(payload.password, user["password_hash"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password",
        )
    token, ttl = create_access_token(user["username"])
    logger.info(f"Admin user '{user['username']}' authenticated successfully.")
    return LoginResponse(
        access_token=token,
        token_type="bearer",
        username=user["username"],
        expires_in=ttl,
    )


@app.get("/api/v1/auth/me", tags=["Auth"])
def get_current_admin(authorization: Optional[str] = Header(default=None)):
    """Validate current Bearer JWT session metadata."""
    token = _extract_bearer_token(authorization)
    claims = verify_access_token(token) if token else None
    if not claims:
        if is_auth_enabled():
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authentication required",
            )
        return {"authenticated": False, "username": None, "auth_enabled": False}
    return {
        "authenticated": True,
        "username": claims["sub"],
        "auth_enabled": is_auth_enabled(),
    }


@app.post("/api/v1/auth/logout", tags=["Auth"])
def admin_logout():
    """Acknowledge client session termination for stateless JWT logout."""
    return {"status": "logged_out"}


if __name__ == "__main__":
    import uvicorn
    port = int(os.getenv("PORT", "8000"))
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=False)
