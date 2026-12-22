import asyncio
import logging
import os
import secrets
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from io import BytesIO
from pathlib import Path
from typing import Literal
from urllib.parse import urlsplit
from uuid import UUID, uuid4

import httpx
from argon2 import PasswordHasher
from argon2.exceptions import VerificationError
from cloudinary.exceptions import Error as CloudError
from cloudinary.exceptions import NotAllowed
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException, Request, Response, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from pymongo import AsyncMongoClient
from pymongo.errors import DuplicateKeyError, PyMongoError
from pypdf import PdfReader

import contact
from storage import CloudStorage
from validation import Site, image_check, video_check

load_dotenv(encoding="utf-8-sig")
RESUME = {"_id": "resume"}
LIMIT = 10 * 1024 * 1024


@asynccontextmanager
async def lifespan(app):
    required = "MONGODB_URI MONGODB_DATABASE APP_ORIGIN ADMIN_EMAIL ADMIN_PASSWORD_HASH CLOUDINARY_CLOUD_NAME CLOUDINARY_API_KEY CLOUDINARY_API_SECRET".split()
    missing = [k for k in required if not os.getenv(k)]
    if missing:
        raise RuntimeError("Missing settings: " + ", ".join(missing))
    app.state.origin = os.environ["APP_ORIGIN"].strip().rstrip("/")
    # Migrate the retired Vercel alias without trusting both domains.
    if app.state.origin == "https://portfolio-1-sigma-wheat.vercel.app":
        app.state.origin = "https://ksf2-wheat.vercel.app"
        log.warning("Update APP_ORIGIN to the current ksf2-wheat Vercel domain")
    origin = urlsplit(app.state.origin)
    if (
        origin.scheme not in {"https", "http"}
        or not origin.hostname
        or origin.path
        or origin.query
        or origin.fragment
        or origin.username
    ):
        raise RuntimeError("APP_ORIGIN must be the frontend origin")
    if origin.scheme == "http" and origin.hostname not in {
        "localhost",
        "127.0.0.1",
        "[::1]",
    }:
        raise RuntimeError("HTTPS required for production")
    if os.getenv("ENVIRONMENT") == "production":
        if origin.scheme != "https" or not contact.config():
            raise RuntimeError("Production requires HTTPS and Gmail configuration")
    app.state.storage = CloudStorage()
    async with AsyncMongoClient(
        os.environ["MONGODB_URI"], tz_aware=True, serverSelectionTimeoutMS=10000
    ) as client:
        db = app.state.db = client[os.environ["MONGODB_DATABASE"]]
        await db.sessions.create_index("expires", expireAfterSeconds=0)
        await db.portfolio.update_one(
            RESUME,
            {
                "$setOnInsert": {
                    "active": None,
                    "versions": [],
                    "enabled": True,
                    "position": "bottom-right",
                    "label": "Download Resume",
                    "total": 0,
                }
            },
            upsert=True,
        )
        async with contact.notifications(app, db):
            yield


app = FastAPI(
    lifespan=lifespan,
    openapi_url=None if os.getenv("ENVIRONMENT") == "production" else "/openapi.json",
)
log = logging.getLogger("portfolio")


@app.exception_handler(RequestValidationError)
async def invalid(request, exc):
    return JSONResponse({"detail": "Invalid request"}, status_code=422)


@app.exception_handler(CloudError)
@app.exception_handler(httpx.HTTPError)
@app.exception_handler(PyMongoError)
async def service_failure(request, exc):
    log.error("Service failure: %s", type(exc).__name__)
    return JSONResponse({"detail": "External service unavailable"}, status_code=503)


@app.get("/api/health")
async def health():
    async with asyncio.timeout(5):
        await db().command("ping")
    return {"status": "ok"}


def db():
    return app.state.db


@app.middleware("http")
async def guard(request: Request, call_next):
    if (
        request.method not in ("GET", "HEAD")
        and request.headers.get("origin") != app.state.origin
    ):
        return JSONResponse({"detail": "Origin denied"}, status_code=403)
    if request.method in ("POST", "PUT", "PATCH"):
        cap = {
            "/api/admin/media": 101 * 1024**2,
            "/api/admin/resume": 11 * 1024**2,
            "/api/admin/site": 5 * 1024**2,
        }.get(request.url.path, 65536)
        size = request.headers.get("content-length")
        if (
            not size
            or not size.isdecimal()
            or len(size) > 10
            or int(size) > cap
            or "transfer-encoding" in request.headers
        ):
            return JSONResponse(
                {"detail": "Missing or excessive content length"}, status_code=413
            )
        if request.url.path.startswith("/api/admin/") and not await signed_in(request):
            return JSONResponse({"detail": "Sign in required"}, status_code=401)
    try:
        response = await call_next(request)
    except Exception as exc:
        log.error("Request failed: %s", type(exc).__name__)
        response = JSONResponse({"detail": "Service unavailable"}, status_code=503)
    response.headers["Cache-Control"] = "private, no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "SAMEORIGIN"
    return response


async def signed_in(request: Request):
    token = request.cookies.get("ksf")
    return bool(
        token
        and await db().sessions.find_one(
            {"_id": token, "role": "admin", "expires": {"$gt": datetime.now(UTC)}}
        )
    )


async def admin(request: Request):
    if not await signed_in(request):
        raise HTTPException(401)


private = [Depends(admin)]


class Login(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(min_length=1, max_length=512)


@app.post("/api/login")
async def login(body: Login, response: Response, request: Request):
    await contact.limit(
        db(), "login:" + (request.client.host if request.client else "unknown"), 10
    )
    try:
        valid = await asyncio.to_thread(
            PasswordHasher().verify, os.environ["ADMIN_PASSWORD_HASH"], body.password
        )
    except VerificationError:
        valid = False
    if not valid or body.email != os.environ["ADMIN_EMAIL"]:
        raise HTTPException(401)
    token = secrets.token_urlsafe(32)
    await db().sessions.insert_one(
        {
            "_id": token,
            "role": "admin",
            "expires": datetime.now(UTC) + timedelta(hours=8),
        }
    )
    response.set_cookie(
        "ksf",
        token,
        httponly=True,
        secure=app.state.origin.startswith("https://"),
        samesite="strict",
        max_age=28800,
    )
    return {"admin": True}


@app.get("/api/session")
async def session(request: Request):
    return {"admin": await signed_in(request)}


@app.post("/api/logout")
async def logout(request: Request, response: Response):
    await db().sessions.delete_one({"_id": request.cookies.get("ksf")})
    response.delete_cookie("ksf")
    return {}


class Settings(BaseModel):
    enabled: bool
    label: str = Field(min_length=1, max_length=40, pattern=r"\S")
    position: Literal["middle-right", "bottom-right", "middle-left", "bottom-left"]


class Selection(BaseModel):
    id: UUID | None


async def state(manage=False):
    projection = {"_id": 0, "active": 1, "enabled": 1, "label": 1, "position": 1}
    if manage:
        projection["total"] = 1
        for field in [
            "id",
            "filename",
            "created",
            "downloads",
            "pages",
            "size",
            "deleting",
        ]:
            projection["versions." + field] = 1
    result = await db().portfolio.find_one(RESUME, projection)
    result["download"] = "/resume/download" if result["active"] else None
    return result


@app.get("/api/resume")
async def current():
    return await state()


@app.get("/api/admin/resume", dependencies=private)
async def history():
    return await state(True)


@app.put("/api/admin/resume", dependencies=private)
async def settings(body: Settings):
    body.label = body.label.strip()
    await db().portfolio.update_one(RESUME, {"$set": body.model_dump()})
    return {}


def validate(data):
    if len(data) > LIMIT:
        raise HTTPException(413, "PDF exceeds 10 MiB")
    try:
        if not data.startswith(b"%PDF-") or not data.rstrip().endswith(b"%%EOF"):
            raise ValueError()
        pdf = PdfReader(BytesIO(data), strict=True)
        if pdf.is_encrypted or not len(pdf.pages):
            raise ValueError()
        root = pdf.trailer["/Root"]
        if any(k in root for k in ("/AA", "/OpenAction")) or any(
            k in root.get("/Names", {}) for k in ("/JavaScript", "/EmbeddedFiles")
        ):
            raise ValueError()
        return len(pdf.pages)
    except Exception:
        raise HTTPException(
            422, "Choose a valid, unencrypted PDF with at least one page."
        )


async def read_resume(item):
    if item.get("provider") != "mongodb":
        return await app.state.storage.read(item)
    stored = await db().resume_files.find_one({"_id": item["id"]})
    if not stored or len(stored["pdf"]) != item["size"]:
        raise HTTPException(502, "Resume unavailable")
    return stored["pdf"]


async def delete_resume(item):
    if item.get("provider") == "mongodb":
        await db().resume_files.delete_one({"_id": item["id"]})
    else:
        await app.state.storage.delete(item["public_id"])


async def publish(data, filename):
    if not filename.lower().endswith(".pdf"):
        raise HTTPException(415)
    pages = await asyncio.to_thread(validate, data)
    version = str(uuid4())
    storage = app.state.storage
    try:
        asset = await storage.put(data, f"ksf/resumes/{version}.pdf")
        asset["provider"] = "cloudinary"
    except NotAllowed:
        # Keep each bounded PDF separate from the version metadata document.
        await db().resume_files.insert_one({"_id": version, "pdf": data})
        asset = {"provider": "mongodb"}
    record = {
        **asset,
        "id": version,
        "filename": filename[:250],
        "created": datetime.now(UTC),
        "downloads": 0,
        "size": len(data),
        "pages": pages,
        "deleting": False,
    }
    try:
        if await read_resume(record) != data:
            raise HTTPException(502, "PDF verification failed")
    except Exception:
        await delete_resume(record)
        raise
    await db().portfolio.update_one(
        RESUME,
        {
            "$push": {"versions": {"$each": [record], "$position": 0}},
            "$set": {"active": version},
        },
    )
    return {"id": version}


@app.post("/api/admin/resume", dependencies=private)
async def upload(file: UploadFile):
    if file.content_type not in ("application/pdf", "application/octet-stream"):
        raise HTTPException(415)
    return await publish(await file.read(LIMIT + 1), file.filename or "")


@app.put("/api/admin/resume/active", dependencies=private)
async def activate(body: Selection):
    query = RESUME.copy()
    version = str(body.id) if body.id else None
    if version:
        query["versions"] = {"$elemMatch": {"id": version, "deleting": False}}
    result = await db().portfolio.update_one(query, {"$set": {"active": version}})
    if not result.matched_count:
        raise HTTPException(404)
    return {}


@app.delete("/api/admin/resume/{version}", dependencies=private)
async def remove(version: UUID):
    uid = str(version)
    # Reserve the version and clear its active pointer in one atomic write.
    previous = await db().portfolio.find_one_and_update(
        {**RESUME, "versions.id": uid},
        [
            {
                "$set": {
                    "active": {"$cond": [{"$eq": ["$active", uid]}, None, "$active"]},
                    "versions": {
                        "$map": {
                            "input": "$versions",
                            "in": {
                                "$cond": [
                                    {"$eq": ["$$this.id", uid]},
                                    {"$mergeObjects": ["$$this", {"deleting": True}]},
                                    "$$this",
                                ]
                            },
                        }
                    },
                }
            }
        ],
    )
    if not previous:
        raise HTTPException(404)
    item = next(v for v in previous["versions"] if v["id"] == uid)
    await delete_resume(item)
    await db().portfolio.update_one(RESUME, {"$pull": {"versions": {"id": uid}}})
    return {}


async def deliver(uid=None):
    doc = await db().portfolio.find_one(RESUME, {"versions": 1, "active": 1})
    target = uid or doc["active"]
    item = next(
        (v for v in doc["versions"] if v["id"] == target and not v["deleting"]), None
    )
    if not item:
        raise HTTPException(404)
    data = await read_resume(item)
    if not uid:
        result = await db().portfolio.update_one(
            {**RESUME, "active": target, "versions.id": target},
            {"$inc": {"versions.$.downloads": 1, "total": 1}},
        )
        if not result.matched_count:
            raise HTTPException(409, "Resume changed. Retry download.")
    disposition = "inline" if uid else "attachment"
    return Response(
        data,
        media_type="application/pdf",
        headers={"Content-Disposition": disposition + '; filename="Kasif-Resume.pdf"'},
    )


@app.get("/api/admin/resume/{version}/preview", dependencies=private)
async def preview(version: UUID):
    return await deliver(str(version))


@app.get("/api/resume/download")
async def download():
    return await deliver()


@app.get("/api/admin/site", dependencies=private)
async def site():
    doc = await db().portfolio.find_one({"_id": "site"})
    return {**doc["content"], "revision": doc.get("revision", 0)} if doc else None


@app.get("/api/site")
async def public():
    doc = await site()
    if doc:
        doc["media"] = []
        doc["entries"] = [
            e
            for e in doc["entries"]
            if e["published"] and e["kind"] not in doc["hidden"]
        ]
    return doc


@app.put("/api/admin/site", dependencies=private)
async def save(doc: Site):
    query = {"_id": "site", "revision": doc.revision or {"$in": [0, None]}}
    try:
        result = await db().portfolio.update_one(
            query,
            {
                "$set": {"content": doc.model_dump(exclude={"revision"})},
                "$inc": {"revision": 1},
            },
            upsert=doc.revision == 0,
        )
    except DuplicateKeyError:
        raise HTTPException(409, "Content changed. Reload the editor.")
    if not result.matched_count and not result.upserted_id:
        raise HTTPException(409, "Content changed. Reload the editor.")
    return {"revision": doc.revision + 1}


@app.post("/api/admin/media", dependencies=private)
async def media(file: UploadFile):
    if file.content_type not in {
        "image/png",
        "image/jpeg",
        "image/webp",
        "image/gif",
        "video/mp4",
        "video/webm",
        "application/pdf",
    }:
        raise HTTPException(415)
    data = await file.read(100 * 1024 * 1024 + 1)
    if not data or len(data) > 100 * 1024 * 1024:
        raise HTTPException(413)
    kind = file.content_type.split("/")[0]
    key = f"ksf/media/{uuid4()}"
    if kind == "image":
        await asyncio.to_thread(image_check, data, file.content_type)
    if kind == "video":
        await asyncio.to_thread(video_check, data, file.content_type)
    if kind == "application":
        await asyncio.to_thread(validate, data)
        key += ".pdf"
        kind = "raw"
    asset = await app.state.storage.put(data, key, kind, False)
    await db().media.insert_one(asset)
    return {"url": asset["url"]}


app.include_router(contact.routes(admin))


@app.get("/api/admin/analytics", dependencies=private)
async def analytics():
    return [{"Resume downloads": str((await state(True))["total"])}]


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(
        description="Publish a new resume using backend environment credentials"
    )
    parser.add_argument("pdf", type=Path)

    async def import_resume(path):
        async with lifespan(app):
            with path.open("rb") as stream:
                print(await publish(stream.read(LIMIT + 1), path.name))

    asyncio.run(import_resume(parser.parse_args().pdf))
