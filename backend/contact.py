import asyncio
import logging
import os
import re
import secrets
from contextlib import asynccontextmanager, suppress
from datetime import UTC, datetime, timedelta
from email.message import EmailMessage
from email.utils import format_datetime
from typing import Literal

import aiosmtplib
from bson import ObjectId
from email_validator import EmailNotValidError, validate_email
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field, field_validator
from pymongo import ReturnDocument


def now():
    return datetime.now(UTC)


def address(value):
    return validate_email(
        value, check_deliverability=False, allow_smtputf8=False
    ).ascii_email


class Contact(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, strict=True)
    Name: str = Field(min_length=1, max_length=100)
    Email: str = Field(min_length=3, max_length=254)
    Company: str = Field(default="", max_length=120)
    Subject: str = Field(min_length=1, max_length=160)
    Message: str = Field(min_length=1, max_length=5000)
    Website: str = Field(default="", max_length=0)

    @field_validator("Email")
    @classmethod
    def email(cls, value):
        return address(value)

    @field_validator("*", mode="before")
    @classmethod
    def safe_text(cls, value, info):
        if isinstance(value, str):
            pattern = (
                r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]"
                if info.field_name == "Message"
                else r"[\x00-\x1f\x7f\u2028\u2029]"
            )
            if re.search(pattern, value):
                raise ValueError("Invalid control characters")
            if (
                info.field_name == "Message"
                and len(re.findall(r"https?://", value, re.I)) > 5
            ):
                raise ValueError("Too many links")
        return value


class Change(BaseModel):
    action: Literal["read", "unread", "archive", "restore", "delete", "retry"]


def config():
    password = os.getenv("GMAIL_APP_PASSWORD", "").replace(" ", "").strip()
    try:
        sender = address(os.getenv("GMAIL_USER", "").strip())
        receiver = address(os.getenv("CONTACT_RECEIVER_EMAIL", "").strip() or sender)
    except EmailNotValidError:
        return None
    if len(password) == 16 and password.isascii() and password.isalnum():
        return password, sender, receiver


async def limit(db, identity, maximum):
    timestamp = now()
    bucket = int(timestamp.timestamp()) // 600
    result = await db.contact_limits.find_one_and_update(
        {"_id": f"{bucket}:{identity}"},
        {
            "$inc": {"count": 1},
            "$setOnInsert": {"expires": timestamp + timedelta(minutes=20)},
        },
        upsert=True,
        return_document=ReturnDocument.AFTER,
    )
    if result["count"] > maximum:
        raise HTTPException(
            429,
            "Please try again later",
            headers={"Retry-After": str(600 - int(timestamp.timestamp()) % 600)},
        )


def notification(doc, sender, receiver):
    b = doc["body"]
    msg = EmailMessage()
    msg["From"] = sender
    msg["To"] = receiver
    msg["Reply-To"] = b["Email"]
    msg["Subject"] = "[ksf.dev] " + b["Subject"]
    msg["Message-ID"] = f"<contact-{doc['_id']}@{sender.rsplit('@', 1)[1]}>"
    msg["Date"] = format_datetime(doc["created"].astimezone(UTC))
    msg.set_content(f"""New portfolio contact

Name: {b["Name"]}
Email: {b["Email"]}
Company: {b.get("Company") or "Not provided"}
Subject: {b["Subject"]}
Submitted: {doc["created"].astimezone(UTC).isoformat(timespec="seconds")}

{b["Message"]}""")
    return msg


def smtp_client(port=587):
    return aiosmtplib.SMTP(
        hostname="smtp.gmail.com",
        port=port,
        use_tls=port == 465,
        start_tls=port == 587,
        validate_certs=True,
        timeout=12,
    )


async def send(doc, settings):
    password, sender, receiver = settings
    msg = notification(doc, sender, receiver)
    client = smtp_client()
    try:
        async with asyncio.timeout(45):
            try:
                await client.connect()
            except (aiosmtplib.SMTPConnectError, OSError, TimeoutError) as exc:
                # Only retry before authentication and message submission.
                client.close()
                logging.warning(
                    "Gmail 587 connection failed (%s), trying 465", type(exc).__name__
                )
                client = smtp_client(465)
                await client.connect()
            if not client.get_transport_info("cipher"):
                raise aiosmtplib.SMTPException("TLS required")
            # Gmail closes the connection after rejected authentication.
            # Preserve its original response instead of retrying another mechanism.
            await client.ehlo()
            if "PLAIN" not in client.esmtp_extensions.get("auth", "").upper().split():
                raise aiosmtplib.SMTPException(
                    "Expected Gmail authentication unavailable"
                )
            await client.auth_plain(sender, password)
            await client.send_message(msg, sender=sender, recipients=[receiver])
    finally:
        # A disconnect during QUIT must not requeue an accepted notification.
        if client.is_connected:
            with suppress(aiosmtplib.SMTPException, OSError):
                await client.quit(timeout=3)
        client.close()


async def process(db):
    stamp = now()
    lease = secrets.token_hex(12)
    doc = await db.messages.find_one_and_update(
        {
            "due": {"$lte": stamp},
            "delivery": {"$in": ["queued", "retrying", "sending"]},
            "deleted": {"$ne": True},
        },
        {
            "$set": {
                "due": stamp + timedelta(seconds=90),
                "lease": lease,
                "delivery": "sending",
            }
        },
        sort=[("due", 1)],
    )
    if not doc:
        return False
    settings = config()
    updates = {"error": None, "due": None}
    if not settings:
        updates.update(delivery="failed", error="Gmail settings missing or invalid")
    else:
        attempt = doc.get("attempts", 0) + 1
        updates.update(attempts=attempt, last_attempt=stamp)
        try:
            await send(doc, settings)
            updates.update(delivery="accepted", accepted_at=now())
        except (aiosmtplib.SMTPException, OSError, ValueError) as exc:
            code = getattr(exc, "code", None)
            if isinstance(exc, aiosmtplib.SMTPRecipientsRefused) and exc.recipients:
                code = exc.recipients[0].code
            retry = attempt < 4 and (code is None or 400 <= code < 500)
            reason = f"Gmail SMTP {code}" if code else "Gmail connection or TLS failure"
            if isinstance(exc, aiosmtplib.SMTPAuthenticationError):
                reason = (
                    "Gmail authentication failed. Check the account and app password."
                )
            updates.update(delivery="retrying" if retry else "failed", error=reason)
            if retry:
                updates["due"] = now() + timedelta(seconds=[30, 120, 600][attempt - 1])
    await db.messages.update_one(
        {"_id": doc["_id"], "lease": lease}, {"$set": updates, "$unset": {"lease": ""}}
    )
    return True


async def worker(db, wake):
    while True:
        wake.clear()
        try:
            if await process(db):
                await asyncio.sleep(0.6)
                continue
        except Exception as exc:
            logging.warning("Contact notification worker error: %s", type(exc).__name__)
        with suppress(TimeoutError):
            await asyncio.wait_for(wake.wait(), timeout=5)


@asynccontextmanager
async def notifications(app, db):
    await db.contact_limits.create_index("expires", expireAfterSeconds=0)
    await db.messages.create_index("due")
    await db.messages.create_index("created")
    wake = app.state.contact_wake = asyncio.Event()
    if os.getenv("GMAIL_WORKER_MODE") == "external":
        yield
        return
    task = asyncio.create_task(worker(db, wake))
    try:
        yield
    finally:
        task.cancel()
        with suppress(asyncio.CancelledError):
            await task


def routes(admin):
    router = APIRouter(prefix="/api")

    @router.post("/contact", status_code=201)
    async def submit(body: Contact, request: Request):
        db = request.app.state.db
        await limit(
            db, "ip:" + (request.client.host if request.client else "unknown"), 5
        )
        await limit(db, "email:" + body.Email.casefold(), 3)
        stamp = now()
        await db.messages.insert_one(
            {
                "created": stamp,
                "body": body.model_dump(exclude={"Website"}),
                "read": False,
                "archived": False,
                "deleted": False,
                "delivery": "queued",
                "attempts": 0,
                "due": stamp,
            }
        )
        request.app.state.contact_wake.set()
        return {"saved": True}

    @router.get("/admin/inbox", dependencies=[Depends(admin)])
    async def inbox(request: Request):
        messages = request.app.state.db.messages
        rows = []
        async for doc in messages.find({}, {"lease": 0, "provider_id": 0}).sort(
            "created", -1
        ):
            doc["id"] = str(doc.pop("_id"))
            doc.setdefault("delivery", "legacy")
            rows.append(doc)
        return rows

    @router.patch("/admin/inbox/{uid}", dependencies=[Depends(admin)])
    async def change(uid: str, body: Change, request: Request):
        if not ObjectId.is_valid(uid):
            raise HTTPException(404)
        query = {"_id": ObjectId(uid)}
        edits = {
            "read": {"read": True},
            "unread": {"read": False},
            "archive": {"archived": True},
            "restore": {"archived": False, "deleted": False},
            "delete": {"deleted": True},
        }
        if body.action == "retry":
            query.update(
                deleted={"$ne": True},
                delivery={"$in": ["failed", "retrying", "bounced"]},
            )
            change = {
                "$set": {
                    "attempts": 0,
                    "delivery": "queued",
                    "due": now(),
                    "error": None,
                },
                "$unset": {"provider_id": "", "lease": "", "event_at": ""},
            }
        else:
            change = {"$set": edits[body.action]}
        result = await request.app.state.db.messages.update_one(query, change)
        if not result.matched_count:
            raise HTTPException(409)
        request.app.state.contact_wake.set()
        return {"updated": True}

    return router
