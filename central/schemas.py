#!/usr/bin/env python3
"""
Pydantic Schemas for Central Ingestion API
Validates incoming telemetry payloads from sensor shipper agents.
"""

import ipaddress
import re
from typing import Optional, List
from pydantic import BaseModel, Field, field_validator


class TelemetryPayload(BaseModel):
    timestamp: str = Field(..., min_length=1, max_length=64, description="Timestamp in ISO 8601 format (YYYY-MM-DDTHH:MM:SS.ffffffZ)")
    sensor_id: str = Field(..., min_length=1, max_length=64, description="Unique sensor ID (e.g., sensor-hq, sensor-serverfarm, sensor-dmz)")
    site: str = Field(..., min_length=1, max_length=32, description="Site location (e.g., hq, serverfarm, dmz)")
    sid: int = Field(..., ge=1, description="Snort Signature ID (e.g., 1000001)")
    gid: int = Field(default=1, ge=1, description="Snort Generator ID")
    rev: int = Field(default=1, ge=0, description="Snort Rule Revision")
    signature: str = Field(..., min_length=1, max_length=256, description="Snort alert signature/message")
    classification: Optional[str] = Field(default=None, max_length=128, description="Classification category")
    priority: int = Field(default=0, ge=0, le=4, description="Alert priority level (0-4)")
    protocol: str = Field(..., min_length=1, max_length=16, description="Transport/Network protocol (TCP, UDP, ICMP)")
    src_ip: str = Field(..., min_length=1, max_length=45, description="Source IP address")
    src_port: Optional[int] = Field(default=None, ge=0, le=65535, description="Source port number")
    dst_ip: str = Field(..., min_length=1, max_length=45, description="Destination IP address")
    dst_port: Optional[int] = Field(default=None, ge=0, le=65535, description="Destination port number")
    raw_log: Optional[str] = Field(default=None, max_length=4096, description="Original raw alert line")
    telemetry_id: Optional[str] = Field(default=None, max_length=64, description="Deterministic telemetry ID from agent")

    @field_validator("src_ip", "dst_ip")
    @classmethod
    def validate_ip_address(cls, v: str) -> str:
        """Validate IPv4/IPv6 syntax at API boundary."""
        try:
            ipaddress.ip_address(v)
        except ValueError as exc:
            raise ValueError(f"Invalid IP address: {v}") from exc
        return v

    @field_validator("site")
    @classmethod
    def validate_site(cls, v: str) -> str:
        """Restrict site identifier to safe alphanumeric/hyphen/underscore chars."""
        if not re.match(r"^[a-zA-Z0-9_-]{1,32}$", v):
            raise ValueError("Invalid site identifier")
        return v

    @field_validator("protocol")
    @classmethod
    def validate_protocol(cls, v: str) -> str:
        """Restrict protocol identifier to safe chars."""
        if not re.match(r"^[A-Za-z0-9_-]{1,16}$", v):
            raise ValueError("Invalid protocol identifier")
        return v


class TelemetryResponse(BaseModel):
    status: str = Field(default="success")
    message: str = Field(...)
    received_at: str = Field(...)
    telemetry_id: Optional[str] = Field(default=None)


class TelemetryStats(BaseModel):
    total_received: int
    by_site: dict
    by_signature: dict
    by_protocol: dict


class LoginRequest(BaseModel):
    username: str = Field(..., min_length=1, max_length=64, description="Admin username")
    password: str = Field(..., min_length=1, max_length=128, description="Admin password")


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    username: str
    expires_in: int
