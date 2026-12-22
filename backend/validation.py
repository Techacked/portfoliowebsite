"""Content boundaries for the portfolio editor and uploaded media."""

import base64
import binascii
import re
from io import BytesIO
from typing import Literal
from urllib.parse import urlsplit

import av
from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, model_validator

from contact import address


def safe_url(value, *, relative=False, logo=False):
    if not value:
        return
    if logo and value.startswith("data:image/png;base64,"):
        try:
            raw = base64.b64decode(value.split(",", 1)[1], validate=True)
            if len(raw) > 160000:
                raise ValueError("Logo too large")
            image_check(raw, "image/png")
            return
        except (binascii.Error, HTTPException) as e:
            raise ValueError("Invalid logo") from e
    if len(value) > 4096 or re.search(r"[\x00-\x20\\]", value):
        raise ValueError("Invalid URL")
    if relative and re.fullmatch(r"/[\w-][\w./-]*", value) and ".." not in value:
        return
    parts = urlsplit(value)
    if (
        parts.scheme != "https"
        or not parts.hostname
        or parts.username
        or parts.password
        or parts.port == 0
    ):
        raise ValueError("HTTPS URL required")


class Entry(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    id: str = Field(pattern=r"^[a-zA-Z0-9_-]{1,80}$")
    kind: Literal[
        "Education", "Experience", "Projects", "Skills", "Certifications", "Blog"
    ]
    published: bool
    fields: dict[str, str]

    @model_validator(mode="after")
    def validate_fields(self):
        if not self.fields.get("title", "").strip():
            raise ValueError("Title required")
        for key, value in self.fields.items():
            if not key.isalpha() or len(value) > 200000:
                raise ValueError("Invalid field")
            if key in {"repository", "demo", "verification"}:
                safe_url(value)
            if key in {"image", "video", "logo"}:
                safe_url(value, relative=True, logo=key == "logo")
        return self


class Site(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    profile: dict[str, str]
    entries: list[Entry] = Field(max_length=500)
    hidden: list[str]
    media: list[str] = Field(max_length=1000)
    revision: int = Field(default=0, ge=0)

    @model_validator(mode="after")
    def check(self):
        required = set(
            "name status role intro photo github linkedin email year program availability about".split()
        )
        if (
            not required <= self.profile.keys()
            or self.profile.keys() - required - {"resume"}
            or not self.profile["name"].strip()
        ):
            raise ValueError("Incomplete profile")
        if len({e.id for e in self.entries}) != len(self.entries):
            raise ValueError("Duplicate identifiers")
        safe_url(self.profile["photo"], relative=True)
        for key in ["github", "linkedin"]:
            safe_url(self.profile[key])
        if self.profile["email"]:
            address(self.profile["email"])
        if self.profile.get("resume"):
            safe_url(self.profile["resume"], relative=True)
        for url in self.media:
            safe_url(url, relative=True)
        return self


def image_check(data, mime):
    signatures = {
        "image/png": (b"\x89PNG\r\n\x1a\n", "png_pipe"),
        "image/jpeg": (b"\xff\xd8\xff", "jpeg_pipe"),
        "image/webp": (b"RIFF", "webp_pipe"),
        "image/gif": (b"GIF8", "gif"),
    }
    signature, fmt = signatures[mime]
    try:
        if not data.startswith(signature) or (
            mime == "image/webp" and data[8:12] != b"WEBP"
        ):
            raise ValueError()
        with av.open(
            BytesIO(data),
            format=fmt,
            options={"protocol_whitelist": "fileless", "max_pixels": "25000000"},
        ) as clip:
            stream = clip.streams.video[0]
            if stream.cctx.width * stream.cctx.height > 25000000:
                raise ValueError()
            next(clip.decode(video=0))
    except (IndexError, ValueError, OSError, StopIteration, av.error.FFmpegError) as e:
        raise HTTPException(422, "Invalid or oversized image") from e


def video_check(data, mime):
    try:
        fmt = "mov" if mime == "video/mp4" else "matroska"
        if (fmt == "mov" and data[4:8] != b"ftyp") or (
            fmt == "matroska" and b"webm" not in data[:128]
        ):
            raise ValueError()
        with av.open(
            BytesIO(data), format=fmt, options={"protocol_whitelist": "fileless"}
        ) as clip:
            stream = clip.streams.video[0]
            if stream.cctx.width * stream.cctx.height > 16777216:
                raise ValueError()
            next(clip.decode(video=0))
    except (IndexError, ValueError, OSError, StopIteration, av.error.FFmpegError) as e:
        raise HTTPException(422, "Invalid video") from e
