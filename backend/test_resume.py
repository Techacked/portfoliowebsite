import os
import subprocess
import threading
import time
from io import BytesIO
from pathlib import Path
from uuid import uuid4

import pytest
import uvicorn
from argon2 import PasswordHasher
from fastapi.testclient import TestClient
from pypdf import PdfWriter

import main


def pdf(width):
    doc = PdfWriter()
    doc.add_blank_page(width=width, height=100)
    out = BytesIO()
    doc.write(out)
    return out.getvalue()


class TestStorage:
    async def put(self, data, key):
        self.files[key] = data
        return {
            "url": "https://test.invalid/" + key,
            "public_id": key,
            "cloud_version": 1,
        }

    async def read(self, item):
        return self.files[item["public_id"]]

    async def delete(self, key):
        self.files.pop(key)

    files = {}


@pytest.fixture
def backend(monkeypatch):
    database = "ksf_test_" + uuid4().hex
    for k, v in dict(
        ENVIRONMENT="test",
        GMAIL_APP_PASSWORD="",
        GMAIL_WORKER_MODE="embedded",
        MONGODB_URI=os.environ["TEST_MONGODB_URI"],
        MONGODB_DATABASE=database,
        APP_ORIGIN="http://localhost:5181",
        CLOUDINARY_CLOUD_NAME="test",
        CLOUDINARY_API_KEY="test",
        CLOUDINARY_API_SECRET="test",
        ADMIN_EMAIL="local@example.org",
        ADMIN_PASSWORD_HASH=PasswordHasher().hash("preview"),
    ).items():
        monkeypatch.setenv(k, v)
    monkeypatch.setattr(main, "CloudStorage", TestStorage)
    yield
    import asyncio

    async def cleanup():
        async with main.AsyncMongoClient(os.environ["TEST_MONGODB_URI"]) as client:
            await client.drop_database(database)

    asyncio.run(cleanup())


@pytest.mark.parametrize("denied", [False, True])
def test_resume(backend, monkeypatch, denied):
    if denied:

        async def forbidden(*args):
            raise main.NotAllowed("create denied")

        monkeypatch.setattr(TestStorage, "put", forbidden)
    with TestClient(main.app, headers={"Origin": os.environ["APP_ORIGIN"]}) as c:
        route = "/api/admin/resume"
        download = "/api/resume/download"
        assert c.get(route).status_code == 401
        assert c.get(download).status_code == 404
        assert c.post(
            "/api/login", json={"email": "local@example.org", "password": "preview"}
        ).is_success
        assert (
            c.put(
                route, headers={"origin": "https://other.invalid"}, json={}
            ).status_code
            == 403
        )
        assert c.post(route, files={"file": ("bad.pdf", b"bad")}).status_code == 422
        first = c.post(route, files={"file": ("first.pdf", pdf(100))}).json()["id"]
        preview = route + "/" + first + "/preview"
        assert c.get(preview).content == pdf(100)
        assert c.get(route).json()["total"] == 0
        assert c.get(download).content == pdf(100)
        second = c.post(route, files={"file": ("second.pdf", pdf(200))}).json()["id"]
        assert c.get(download).content == pdf(200)
        assert c.put(
            route, json={"position": "middle-left", "enabled": False, "label": "My CV"}
        ).is_success
        assert not c.get("/api/resume").json()["enabled"]
        assert c.put(route + "/active", json={"id": first}).is_success
        assert c.get(download).content == pdf(100)
        assert c.get(route).json()["versions"][1]["downloads"] == 2
        assert c.delete(route + "/" + first).is_success
        assert c.get(download).status_code == 404
        assert c.put(route + "/active", json={"id": first}).status_code == 404
        assert c.get(route).json()["total"] == 3
        assert c.delete(route + "/" + second).is_success
        c.post("/api/logout")
        assert c.get(route).status_code == 401
        assert c.get(preview).status_code == 401


def test_browser(backend, tmp_path):
    clip = tmp_path / "resume.pdf"
    clip.write_bytes(pdf(250))
    server = uvicorn.Server(
        uvicorn.Config(main.app, host="127.0.0.1", port=58009, log_level="error")
    )
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()
    try:
        for _ in range(80):
            if server.started:
                break
            time.sleep(0.1)
        assert server.started
        subprocess.run(
            ["node", "tests/resume.mjs", os.getenv("TEST_PDF", str(clip))],
            cwd=Path(__file__).resolve().parent.parent / "frontend",
            check=True,
            timeout=120,
        )
    finally:
        server.should_exit = True
        thread.join(5)
