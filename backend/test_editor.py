import subprocess
import threading
import time
from pathlib import Path

import uvicorn

import main
from test_audit import video
from test_resume import TestStorage, backend


def test_editor(backend, monkeypatch, tmp_path):
    async def put(self, data, key, kind, private):
        return {
            "url": "https://example.org/clip.webm"
            if kind == "video"
            else "/kasif-profile.jpeg"
        }

    monkeypatch.setattr(TestStorage, "put", put)
    clip = tmp_path / "test.webm"
    clip.write_bytes(video("webm", 96))
    server = uvicorn.Server(
        uvicorn.Config(main.app, host="127.0.0.1", port=58010, log_level="error")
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
            ["node", "tests/editor.mjs", str(clip)],
            cwd=Path(__file__).resolve().parent.parent / "frontend",
            check=True,
            timeout=140,
        )
    finally:
        server.should_exit = True
        thread.join(5)
