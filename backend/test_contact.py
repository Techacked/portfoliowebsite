import os
import socket
import ssl
import time
from email import policy
from email.parser import BytesParser

import pytest
import trustme
from aiosmtpd.controller import Controller
from aiosmtpd.smtp import AuthResult
from fastapi.testclient import TestClient

import contact
import main
from test_resume import backend

body = {
    "Name": "Visitor",
    "Email": "visitor@example.com",
    "Company": "Studio",
    "Subject": "Project inquiry",
    "Message": "Can we discuss this project?",
}


@pytest.fixture
def smtp(monkeypatch):
    ca = trustme.CA()
    server_tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ca.issue_cert("127.0.0.1").configure_cert(server_tls)
    client_tls = ssl.create_default_context()
    ca.configure_trust(client_tls)
    calls = []

    class Handler:
        async def handle_DATA(self, server, session, envelope):
            assert session.ssl and session.authenticated
            assert envelope.mail_from == "sender@example.com"
            assert envelope.rcpt_tos == ["owner@example.com"]
            calls.append(
                BytesParser(policy=policy.default).parsebytes(envelope.content)
            )
            return "451 Please retry" if len(calls) == 1 else "250 Accepted"

    def auth(server, session, envelope, mechanism, data):
        return AuthResult(
            success=session.ssl is not None
            and data.login == b"sender@example.com"
            and data.password == b"testpasswordonly",
            handled=False,
        )

    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    server = Controller(
        Handler(),
        hostname="127.0.0.1",
        port=port,
        tls_context=server_tls,
        require_starttls=True,
        auth_required=True,
        auth_require_tls=True,
        authenticator=auth,
    )
    server.start()
    try:
        monkeypatch.setattr(
            contact,
            "smtp_client",
            lambda: contact.aiosmtplib.SMTP(
                hostname="127.0.0.1",
                port=port,
                tls_context=client_tls,
                start_tls=True,
                validate_certs=True,
            ),
        )
        monkeypatch.setenv("GMAIL_USER", "sender@example.com")
        monkeypatch.setenv("GMAIL_APP_PASSWORD", "testpasswordonly")
        monkeypatch.setenv("CONTACT_RECEIVER_EMAIL", "owner@example.com")
        yield calls
    finally:
        server.stop()


def test_contact(backend, smtp):
    with TestClient(main.app, headers={"Origin": os.environ["APP_ORIGIN"]}) as c:
        inbox = "/api/admin/inbox"
        assert c.get(inbox).status_code == 401
        for invalid in [
            {"Name": " "},
            {"Email": "bad"},
            {"Message": "x" * 5001},
            {"Subject": "a\r\nb"},
            {"Company": "x" * 121},
            {"Website": "spam"},
            {"extra": "bad"},
        ]:
            assert c.post("/api/contact", json=body | invalid).status_code == 422
        assert c.post("/api/contact", json=body).status_code == 201
        assert c.post(
            "/api/login", json={"email": "local@example.org", "password": "preview"}
        ).is_success

        def wait_for(status):
            for _ in range(100):
                row = c.get(inbox).json()[0]
                if row["delivery"] == status:
                    return row
                time.sleep(0.05)
            pytest.fail(str(row))

        row = wait_for("retrying")
        assert row["body"] == body
        route = inbox + "/" + row["id"]
        assert c.patch(route, json={"action": "retry"}).is_success
        wait_for("accepted")
        assert len(smtp) == 2
        assert smtp[0]["Message-ID"] == smtp[1]["Message-ID"]
        email = smtp[1]
        assert email["Reply-To"] == body["Email"]
        assert email["From"] == "sender@example.com"
        assert email["To"] == "owner@example.com"
        assert body["Subject"] in email["Subject"]
        assert all(v in email.get_content() for v in body.values())
        assert "+00:00" in email.get_content()
        for action, key, value in [
            ("read", "read", True),
            ("unread", "read", False),
            ("archive", "archived", True),
            ("restore", "archived", False),
            ("delete", "deleted", True),
            ("restore", "deleted", False),
        ]:
            assert c.patch(route, json={"action": action}).is_success
            assert c.get(inbox).json()[0][key] == value
        assert c.patch(route, json={"action": "retry"}).status_code == 409
        for _ in range(2):
            assert c.post("/api/contact", json=body).is_success
        assert c.post("/api/contact", json=body).status_code == 429
        assert c.post(
            "/api/contact", json=body | {"Email": "different@example.com"}
        ).is_success
        assert (
            c.post(
                "/api/contact", json=body | {"Email": "last@example.com"}
            ).status_code
            == 429
        )
        c.post("/api/logout")
        assert c.patch(route, json={"action": "delete"}).status_code == 401


def test_bad_login(backend, smtp, monkeypatch):
    monkeypatch.setenv("GMAIL_APP_PASSWORD", "wrongpassword123")
    with TestClient(main.app, headers={"Origin": os.environ["APP_ORIGIN"]}) as c:
        assert c.post("/api/contact", json=body).status_code == 201
        c.post("/api/login", json={"email": "local@example.org", "password": "preview"})
        for _ in range(60):
            row = c.get("/api/admin/inbox").json()[0]
            if row["delivery"] == "failed":
                break
            time.sleep(0.05)
        assert row["body"] == body and "authentication failed" in row["error"]
        assert not smtp and "wrongpassword" not in str(row)


def test_external_worker_and_connection_fallback(backend, smtp, monkeypatch):
    local = contact.smtp_client
    ports = []

    async def timeout():
        raise TimeoutError()

    def connect(port=587):
        ports.append(port)
        client = local()
        if port == 587:
            monkeypatch.setattr(client, "connect", timeout)
        return client

    monkeypatch.setattr(contact, "smtp_client", connect)
    monkeypatch.setenv("GMAIL_WORKER_MODE", "external")
    with TestClient(main.app, headers={"Origin": os.environ["APP_ORIGIN"]}) as c:
        assert c.post("/api/contact", json=body).status_code == 201

        async def deliver():
            db = main.db()
            assert (await db.messages.find_one())["delivery"] == "queued"
            assert await contact.process(db)
            assert (await db.messages.find_one())["delivery"] == "retrying"
            await db.messages.update_one({}, {"$set": {"due": contact.now()}})
            assert await contact.process(db)
            assert (await db.messages.find_one())["delivery"] == "accepted"
            assert not await contact.process(db)

        c.portal.call(deliver)
        assert ports == [587, 465, 587, 465]
        assert len(smtp) == 2


def test_contact_browser(backend, smtp):
    import subprocess
    import threading
    from pathlib import Path

    import uvicorn

    server = uvicorn.Server(
        uvicorn.Config(main.app, host="127.0.0.1", port=58008, log_level="error")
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
            ["node", "tests/contact.mjs"],
            cwd=Path(__file__).resolve().parent.parent / "frontend",
            check=True,
            timeout=100,
        )
        assert len(smtp) == 2 and smtp[-1]["Reply-To"] == "visitor@example.com"
    finally:
        server.should_exit = True
        thread.join(5)
