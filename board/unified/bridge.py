"""统一单模式串口桥接服务（同时支持 64x64 外设联动与 A+B 串口动态加载/分支预测）。"""
import functools
import http.server as http
import json
import operator
import pathlib
import re
import sys
import threading
import time
import webbrowser

import serial
import serial.tools.list_ports

root = pathlib.Path(__file__).resolve().parent
repo_root = root.parent.parent if (root.parent.name == "board") else root

ports = [p.device for p in serial.tools.list_ports.comports() if (p.vid, p.pid) == (0x403, 0x6010)]
if len(ports) != 1:
    sys.exit("Expected one Digilent UART. Found " + str(ports))
port_name = ports[0]
port = serial.Serial(port_name, 115200, timeout=0.25)
lock = threading.Lock()
frame = (0.0, b"")


def poll_panel_loop():
    """后台按需轮询 C 组 panel_0 快照：发送单字节 '?' 取回一行 RV3 帧，不干扰串口菜单。"""
    global frame
    while True:
        time.sleep(0.08)
        if not lock.acquire(blocking=False):
            continue
        try:
            port.write(b"?")
            port.flush()
            t0 = time.monotonic()
            while time.monotonic() - t0 < 0.35:
                line = port.readline(4096).strip()
                if line.startswith(b"RV3 "):
                    frame = (time.monotonic(), line)
                    break
        except serial.SerialException:
            print("USB disconnected. Restart after reconnecting.", flush=True)
            break
        finally:
            lock.release()


def run_serial_menu(menu_code, steps):
    """持锁执行一次 A+B 串口菜单交互，完整采集至 Select a number: 提示。"""
    with lock:
        time.sleep(0.02)
        if port.in_waiting:
            port.read(port.in_waiting)

        def send_line(v):
            port.write((str(v) + "\r\n").encode("ascii"))
            port.flush()

        def read_until(pattern, timeout=10.0):
            buf = ""
            t0 = time.monotonic()
            while time.monotonic() - t0 < timeout:
                chunk = port.read(port.in_waiting or 1)
                if chunk:
                    buf += chunk.decode("utf-8", errors="replace")
                    if re.search(pattern, buf):
                        return buf
            raise TimeoutError(f"串口等待 {pattern} 超时")

        full = ""
        send_line(menu_code)
        if int(menu_code) == 0:
            full += read_until(r"Select a number:", timeout=3.0)
            return full
        for pat, val in steps:
            full += read_until(pat, timeout=8.0)
            send_line(val)
        full += read_until(r"Select a number:", timeout=12.0)
        return full


class Handler(http.BaseHTTPRequestHandler):
    def _cors_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors_headers()
        self.end_headers()

    def do_POST(self):
        if self.headers.get("Host") != "127.0.0.1:8765":
            return self.send_error(403)
        if self.path == "/mask":
            if (
                self.headers.get("Content-Type") != "application/octet-stream"
                or self.headers.get("Content-Length") != "684"
            ):
                return self.send_error(403)
            msg = self.rfile.read(684)
            if (
                len(msg) != 684
                or msg[:2] != bytes([165, 92])
                or msg[682] > 31
                or functools.reduce(operator.xor, msg[2:])
            ):
                return self.send_error(400)
            with lock:
                port.write(msg)
                port.flush()
            self.send_response(204)
            self._cors_headers()
            self.end_headers()
            return

        if self.path == "/serial":
            length = int(self.headers.get("Content-Length") or 0)
            raw = self.rfile.read(length)
            try:
                req = json.loads(raw.decode("utf-8"))
                text = run_serial_menu(req["menu"], req.get("steps", []))
                data = json.dumps({"ok": True, "text": text}).encode("utf-8")
                code = 200
            except Exception as exc:
                data = json.dumps({"ok": False, "error": str(exc)}).encode("utf-8")
                code = 500
            self.send_response(code)
            self._cors_headers()
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return

        self.send_error(404)

    def do_GET(self):
        if self.headers.get("Host") != "127.0.0.1:8765":
            return self.send_error(403)
        if self.path == "/":
            html_path = root / "Live.html"
            if not html_path.exists():
                html_path = repo_root / "RV32-Photo64.html"
            data = html_path.read_bytes()
            mime = "text/html; charset=utf-8"
        elif self.path == "/image":
            data = (repo_root / "RV32-Image.html").read_bytes()
            mime = "text/html; charset=utf-8"
        elif self.path == "/lab":
            data = (repo_root / "RV32-Lab.html").read_bytes()
            mime = "text/html; charset=utf-8"
        elif self.path == "/bridge":
            data = json.dumps({"ok": True, "port": port_name, "mode": "unified"}).encode("utf-8")
            mime = "application/json; charset=utf-8"
        elif self.path == "/frame":
            stamp, line = frame
            data = line if time.monotonic() - stamp < 0.8 else b""
            mime = "text/plain"
        else:
            return self.send_error(404)
        self.send_response(200)
        self._cors_headers()
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *args):
        pass


server = http.ThreadingHTTPServer(("127.0.0.1", 8765), Handler)
threading.Thread(target=poll_panel_loop, daemon=True).start()
print(port_name, "http://127.0.0.1:8765  (Unified A+B+C Bridge, Ctrl+C to close)", flush=True)
if "--quiet" not in sys.argv:
    webbrowser.open("http://127.0.0.1:8765")
try:
    server.serve_forever()
finally:
    port.close()
