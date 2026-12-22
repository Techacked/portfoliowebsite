"""Production regression checks. Use isolated databases and an in-memory media sink."""

import os
from io import BytesIO
from pathlib import Path
from uuid import uuid4

import av
import pytest
from fastapi.testclient import TestClient

import main
from test_resume import TestStorage, backend, pdf


def video(container, count=1):
    dest = BytesIO()
    with av.open(dest, "w", format=container) as out:
        stream = out.add_stream(
            "libvpx-vp9" if container == "webm" else "libx264", rate=24
        )
        stream.cctx.width = stream.cctx.height = 64
        stream.cctx.pix_fmt = "yuv420p"
        frame = av.VideoFrame(64, 64, "yuv420p")
        for plane in frame.planes:
            plane.update(bytes(plane.buffer_size))
        for index in range(count):
            frame.pts = index
            for packet in stream.encode(frame):
                out.mux(packet)
        for packet in stream.encode():
            out.mux(packet)
    return dest.getvalue()


def sign_in(c):
    return c.post(
        "/api/login", json={"email": "local@example.org", "password": "preview"}
    )


@pytest.fixture
def api(backend):
    with TestClient(main.app, headers={"Origin": os.environ["APP_ORIGIN"]}) as c:
        yield c


def test_access(api):
    assert api.get("/api/health").json() == {"status": "ok"}
    assert api.get("/api/session").json() == {"admin": False}
    for endpoint in [
        "analytics",
        "inbox",
        "site",
        "resume",
        "resume/" + str(uuid4()) + "/preview",
    ]:
        assert api.get("/api/admin/" + endpoint).status_code == 401
    for endpoint in ["site", "resume/active", "resume"]:
        assert api.put("/api/admin/" + endpoint, json={}).status_code == 401
    for endpoint in ["resume", "media"]:
        assert (
            api.post(
                "/api/admin/" + endpoint, files={"file": ("test.png", b"not an image")}
            ).status_code
            == 401
        )
    assert (
        api.post("/api/login", json={"email": "bad", "password": "bad"}).status_code
        == 401
    )
    assert (
        api.post("/api/login", json={"email": {}, "password": "bad"}).status_code == 422
    )
    assert sign_in(api).is_success
    assert api.get("/api/session").json()["admin"]
    assert api.get("/api/admin/analytics").json() == [{"Resume downloads": "0"}]
    for origin in ["https://invalid.example", "null"]:
        assert (
            api.post("/api/logout", json={}, headers={"Origin": origin}).status_code
            == 403
        )
        assert (
            "access-control-allow-origin"
            not in api.options("/api/admin/site", headers={"Origin": origin}).headers
        )
    assert api.post("/api/logout", json={}).is_success
    assert not api.get("/api/session").json()["admin"]


def test_content(api):
    assert sign_in(api).is_success
    route = "/api/admin/site"
    profile = dict.fromkeys(
        "name status role intro photo github linkedin email year program availability about".split(),
        "",
    )
    profile["name"] = "Test"
    site = {"profile": profile, "hidden": [], "media": [], "entries": []}

    def save():
        result = api.put(route, json=site)
        assert result.status_code == 200, result.text
        site.update(result.json())
        assert api.get(route).json() == site

    save()
    assert api.put(route, json=site | {"revision": 0}).status_code == 409
    for kind in [
        "Education",
        "Experience",
        "Projects",
        "Certifications",
        "Skills",
        "Blog",
    ]:
        a = {
            "id": str(uuid4()),
            "published": False,
            "kind": kind,
            "fields": {"title": "First"},
        }
        b = {**a, "id": str(uuid4()), "published": True, "fields": {"title": "Second"}}
        site["entries"] = [a, b]
        save()
        assert api.get("/api/site").json()["entries"] == [b]
        a["published"] = True
        a["fields"]["title"] = "Updated"
        site["entries"].reverse()
        save()
        assert api.get("/api/site").json()["entries"] == [b, a]
        site["hidden"] = [kind]
        save()
        assert api.get("/api/site").json()["entries"] == []
        site.update(hidden=[], entries=[])
        save()
    assert (
        api.put(
            route, json=site | {"profile": profile | {"github": "invalid"}}
        ).status_code
        == 422
    )
    assert (
        api.put(route, json=site | {"entries": [{"kind": "Other"}]}).status_code == 422
    )
    assert (
        api.put(route, json=site | {"profile": profile | {"email": {}}}).status_code
        == 422
    )
    assert api.get(route).json() == site


def test_media(api, monkeypatch):
    async def put(self, data, key, kind, private):
        assert not private
        return {"url": "https://example.org/" + key}

    monkeypatch.setattr(TestStorage, "put", put)
    assert sign_in(api).is_success

    def upload(name, data, mime):
        return api.post("/api/admin/media", files={"file": (name, data, mime)})

    for fmt in ["png", "jpeg"]:
        file = "institutions/dtu.png" if fmt == "png" else "kasif-profile.jpeg"
        raw = (Path("../frontend/public") / file).read_bytes()
        assert upload("photo." + fmt, raw, "image/" + fmt).status_code == 200
        assert upload("photo." + fmt, b"wrong", "image/" + fmt).status_code == 422
    for fmt in ["mp4", "webm"]:
        assert upload("project." + fmt, video(fmt), "video/" + fmt).status_code == 200
        assert upload("project." + fmt, b"wrong", "video/" + fmt).status_code == 422
    assert upload("certificate.pdf", pdf(180), "application/pdf").status_code == 200
    assert upload("certificate.pdf", b"wrong", "application/pdf").status_code == 422
    assert upload("wrong.txt", b"plain", "text/plain").status_code == 415
    assert upload("empty.png", b"", "image/png").status_code == 413


def test_production_session(backend, monkeypatch):
    from datetime import UTC, datetime, timedelta

    monkeypatch.setenv("ENVIRONMENT", "production")
    monkeypatch.setenv("APP_ORIGIN", "https://portfolio.example.org")
    monkeypatch.setenv("GMAIL_USER", "sender@example.org")
    monkeypatch.setenv("CONTACT_RECEIVER_EMAIL", "owner@example.org")
    monkeypatch.setenv("GMAIL_APP_PASSWORD", "testpasswordonly")
    with TestClient(
        main.app,
        base_url="https://portfolio.example.org",
        headers={"Origin": os.environ["APP_ORIGIN"]},
    ) as c:
        assert c.get("/api/health").status_code == 200
        cookie = sign_in(c).headers["set-cookie"].lower()
        assert all(flag in cookie for flag in ("httponly", "samesite=strict", "secure"))
        assert c.get("/api/session").json()["admin"]

        async def expire():
            await main.db().sessions.update_many(
                {}, {"$set": {"expires": datetime.now(UTC) - timedelta(hours=1)}}
            )

        c.portal.call(expire)
        assert c.get("/api/admin/inbox").status_code == 401
        assert not c.get("/api/session").json()["admin"]


def test_contact_origin_migration(backend, monkeypatch):
    retired = "https://portfolio-1-sigma-wheat.vercel.app"
    current = "https://ksf2-wheat.vercel.app"
    monkeypatch.setenv("APP_ORIGIN", retired + "/")
    with TestClient(main.app, base_url=current) as client:
        for origin in (retired, current + ".example.org", "null", ""):
            response = client.post("/api/contact", json={}, headers={"Origin": origin})
            assert response.status_code == 403
        # Empty JSON reaches validation without sending a notification.
        response = client.post("/api/contact", json={}, headers={"Origin": current})
        assert response.status_code == 422


def test_throttle(api):
    for _ in range(10):
        assert (
            api.post(
                "/api/login",
                json={"email": "test@example.org", "password": "incorrect"},
            ).status_code
            == 401
        )
    assert (
        api.post(
            "/api/login", json={"email": "test@example.org", "password": "incorrect"}
        ).status_code
        == 429
    )
