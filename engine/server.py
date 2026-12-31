# -*- coding: utf-8 -*-
"""职达 · 本地服务（静态页面 + 投递引擎 API + 离线演练模拟站）

只监听 127.0.0.1，不对外网开放。默认端口 8765。
用法：
    python engine/server.py            # 启动并打开浏览器
    python engine/server.py --no-open  # 只启动服务
    python engine/server.py --check    # 自检：依赖 / 端口 / 模拟站
"""
from __future__ import annotations

import argparse
import json
import mimetypes
import os
import secrets
import sys
import threading
import time
import urllib.parse
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ENGINE_DIR = Path(__file__).resolve().parent
ROOT = ENGINE_DIR.parent
sys.path.insert(0, str(ENGINE_DIR))

import mock_site  # noqa: E402
from boss_engine import EngineRunner, VERSION  # noqa: E402

RUNNER = EngineRunner()
SERVER_PORT = 8765
TOKEN = secrets.token_hex(16)
ALLOWED_ORIGINS = {"http://127.0.0.1:8765", "http://localhost:8765"}


class Handler(BaseHTTPRequestHandler):
    server_version = "ZhiDaLocal/" + VERSION
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):  # 静默访问日志
        pass

    # ---------------- 基础响应 ----------------
    def _cors(self):
        origin = self.headers.get("Origin") or ""
        if origin in ALLOWED_ORIGINS:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, X-Zhida-Token")
            self.send_header("Access-Control-Max-Age", "600")

    def _token_ok(self):
        # 所有会触发引擎动作或读取状态的接口都要求启动时随机生成的令牌，
        # 防止其他网页通过 localhost 向本机服务发起跨站请求。
        return (self.headers.get("X-Zhida-Token") or "") == TOKEN

    def _json(self, obj, status=200):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self._cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _html(self, html: str, status=200):
        body = html.encode("utf-8")
        self.send_response(status)
        self._cors()
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _file(self, path: Path):
        if not path.exists() or not path.is_file():
            self._html("<h1>404</h1><p>Not found</p>", 404)
            return
        ctype = mimetypes.guess_type(str(path))[0] or "application/octet-stream"
        if path.suffix == ".js":
            ctype = "text/javascript; charset=utf-8"
        elif path.suffix == ".css":
            ctype = "text/css; charset=utf-8"
        elif path.suffix in (".html", ".htm"):
            ctype = "text/html; charset=utf-8"
        body = path.read_bytes()
        self.send_response(200)
        self._cors()
        self.send_header("Content-Type", ctype)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _read_json(self):
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            length = 0
        if length <= 0 or length > 4 * 1024 * 1024:
            return {}
        try:
            return json.loads(self.rfile.read(length).decode("utf-8"))
        except Exception:
            return {}

    # ---------------- 路由 ----------------
    def do_OPTIONS(self):
        origin = self.headers.get("Origin") or ""
        if origin not in ALLOWED_ORIGINS:
            self.send_response(403)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        self.send_response(204)
        self._cors()
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        qs = urllib.parse.parse_qs(parsed.query)
        if path in ("/", "/index.html"):
            self._file(ROOT / "index.html")
            return
        if path == "/favicon.ico":
            self.send_response(204)
            self._cors()
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        if path.startswith("/assets/"):
            target = (ROOT / path.lstrip("/")).resolve()
            if ROOT.resolve() in target.parents:
                self._file(target)
            else:
                self._json({"ok": False, "error": "forbidden"}, 403)
            return
        if path == "/api/health":
            try:
                import playwright  # noqa: F401
                pw_ok = True
            except Exception:
                pw_ok = False
            self._json({"ok": True, "name": "zhida-local-engine", "version": VERSION, "playwright": pw_ok, "port": SERVER_PORT, "token": TOKEN})
            return
        if path == "/api/status":
            if not self._token_ok():
                self._json({"ok": False, "error": "missing or invalid token"}, 403)
                return
            self._json(RUNNER.status())
            return
        if path == "/mock/jobs":
            query = (qs.get("query") or [""])[0]
            city = (qs.get("city") or [""])[0]
            self._html(mock_site.render_jobs(query, city))
            return
        if path.startswith("/mock/job_detail/"):
            name = path[len("/mock/job_detail/"):]
            job_id = name[:-5] if name.endswith(".html") else name
            self._html(mock_site.render_detail(job_id))
            return
        if path == "/mock/chat":
            job_id = (qs.get("job") or ["J001"])[0]
            self._html(mock_site.render_chat(job_id))
            return
        self._json({"ok": False, "error": "not found", "path": path}, 404)

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        if path in ("/api/run", "/api/stop", "/api/resume") and not self._token_ok():
            self._json({"ok": False, "error": "missing or invalid token"}, 403)
            return
        if path == "/api/run":
            try:
                import playwright  # noqa: F401
            except Exception:
                self._json({"ok": False, "error": "缺少 Playwright 依赖。请先运行：python -m pip install playwright；若没有 Chrome/Edge，再运行：python -m playwright install chromium"}, 400)
                return
            payload = self._read_json()
            if not isinstance(payload, dict):
                self._json({"ok": False, "error": "invalid payload"}, 400)
                return
            payload["localBase"] = f"http://127.0.0.1:{SERVER_PORT}"
            try:
                run_id = RUNNER.start(payload)
            except RuntimeError as e:
                self._json({"ok": False, "error": str(e)}, 409)
                return
            except Exception as e:  # noqa: BLE001
                self._json({"ok": False, "error": f"启动失败：{e}"}, 500)
                return
            self._json({"ok": True, "runId": run_id, "mode": payload.get("mode", "boss")})
            return
        if path == "/api/stop":
            self._read_json()
            RUNNER.stop()
            self._json({"ok": True})
            return
        if path == "/api/resume":
            body = self._read_json()
            ok = RUNNER.resume(body.get("action") or "continue")
            self._json({"ok": ok, "error": "" if ok else "当前没有处于暂停状态的任务"})
            return
        self._json({"ok": False, "error": "not found"}, 404)


class Server(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def self_check() -> int:
    print("职达本地服务自检")
    print("  项目根目录：", ROOT)
    try:
        import playwright  # noqa: F401
        print("  Playwright：已安装")
    except Exception:
        print("  Playwright：未安装（运行 pip install playwright && python -m playwright install chromium）")
        return 1
    try:
        with open(ROOT / "index.html", "r", encoding="utf-8") as f:
            head = f.read(200)
        print("  页面文件：", "正常" if "职达" in head else "异常")
    except Exception as e:  # noqa: BLE001
        print("  页面文件读取失败：", e)
        return 1
    print("  模拟岗位数：", len(mock_site.MOCK_JOBS))
    return 0


def main():
    global SERVER_PORT
    parser = argparse.ArgumentParser(description="职达本地服务")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--no-open", action="store_true")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    if args.check:
        sys.exit(self_check())
    SERVER_PORT = args.port
    try:
        httpd = Server(("127.0.0.1", SERVER_PORT), Handler)
    except OSError as e:
        print(f"端口 {SERVER_PORT} 无法监听：{e}\n请确认没有其他程序占用该端口后重试。")
        sys.exit(1)
    url = f"http://127.0.0.1:{SERVER_PORT}/"
    print("─" * 62)
    print("  职达 · AI 求职投递工作台（本地服务）")
    print(f"  页面地址：{url}")
    print("  接口：/api/health  /api/run  /api/status  /api/stop  /api/resume")
    print("  离线演练模拟站：/mock/jobs")
    print("  只监听 127.0.0.1，不会上传任何数据；按 Ctrl+C 结束。")
    print("─" * 62)
    if not args.no_open:
        threading.Timer(0.8, lambda: webbrowser.open(url)).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\n已停止本地服务。")
    finally:
        httpd.server_close()
        RUNNER.stop()


if __name__ == "__main__":
    main()
