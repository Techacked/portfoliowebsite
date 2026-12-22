"""Process the contact queue on a host with outbound Gmail SMTP access."""

import asyncio
import os

from dotenv import load_dotenv
from pymongo import AsyncMongoClient

import contact


async def run():
    load_dotenv(encoding="utf-8-sig")
    if not contact.config():
        raise RuntimeError("Missing or invalid Gmail settings")
    async with AsyncMongoClient(
        os.environ["MONGODB_URI"], tz_aware=True, serverSelectionTimeoutMS=10000
    ) as client:
        db = client[os.environ["MONGODB_DATABASE"]]
        await db.command("ping")
        await contact.worker(db, asyncio.Event())


if __name__ == "__main__":
    asyncio.run(run())
