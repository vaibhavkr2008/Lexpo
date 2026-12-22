"""Lexpo's local Python server and mathematical experiment engine."""

import argparse
import json
import math
import os
from pathlib import Path
import shutil
import subprocess
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.request import urlopen
import webbrowser

import experiments
import science
import labchem
from science import chemistry, formula, number, evaluate, expression, MATH, CONSTANTS, OPS
import phet_library

ROOT = Path(__file__).resolve().parent
ENGINE = ROOT / "target" / "release" / ("lexpo-engine.exe" if os.name == "nt" else "lexpo-engine")
WEB = ROOT / "web"


def rust(command):
    result = subprocess.run([str(ENGINE)], input=command, text=True, capture_output=True,
                            timeout=12, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    if result.returncode:
        raise ValueError(result.stderr.strip() or "Simulation failed")
    rows = [[float(value) for value in line.split()] for line in result.stdout.splitlines()]
    if any(not math.isfinite(value) for row in rows for value in row):
        raise ValueError("Simulation exceeded its numerical range")
    return rows


def optics(data):
    return science.optics(data, rust)


def mechanics(data):
    return science.mechanics(data, rust)


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(WEB), **kwargs)

    def log_message(self, format, *args):
        if self.command != "GET" or "404" in str(args):
            super().log_message(format, *args)

    def do_GET(self):
        if self.path in ('/api/experiments', '/api/phet', '/api/laboratory/catalog'):
            payload = experiments.catalog() if self.path == '/api/experiments' else labchem.catalog() if self.path == '/api/laboratory/catalog' else {'simulations':phet_library.CATALOG,'available':phet_library.available()}
            response = json.dumps(payload, ensure_ascii=False).encode('utf-8')
            self.send_response(200)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Content-Length', str(len(response)))
            self.end_headers()
            self.wfile.write(response)
            return
        super().do_GET()

    def do_POST(self):
        routes = {"/api/optics": optics, "/api/mechanics": mechanics,
                  "/api/formula": formula, "/api/chemistry": chemistry,
                  "/api/equations": science.resolve_equations,
                  "/api/laboratory/action": labchem.action,
                  "/api/laboratory/spectrum": labchem.spectrum,
                  "/api/experiment": experiments.run_experiment, "/api/sweep": experiments.sweep,
                  "/api/phet/download": lambda data:phet_library.download(data.get('id')),
                  "/api/phet/launch-java": lambda data:phet_library.launch_java(data.get('id'))}
        endpoint = routes.get(self.path)
        if endpoint is None:
            self.send_error(404)
            return
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 2_000_000:
                raise ValueError("Invalid request size")
            data = json.loads(self.rfile.read(size))
            response = json.dumps(endpoint(data), allow_nan=False).encode()
            status = 200
        except (ValueError, TypeError, KeyError, AttributeError, SyntaxError, ArithmeticError, subprocess.TimeoutExpired) as error:
            response = json.dumps({"error": str(error)}).encode()
            status = 400
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(response)))
        self.end_headers()
        self.wfile.write(response)


def build_engine():
    cargo = shutil.which("cargo") or str(Path.home() / ".cargo" / "bin" / ("cargo.exe" if os.name == "nt" else "cargo"))
    if not Path(cargo).exists() and not shutil.which(cargo):
        raise SystemExit("Rust is required. Install Rust from https://rustup.rs and run Lexpo again.")
    subprocess.run([cargo, "build", "--release", "--offline"], cwd=ROOT, check=True)


def main():
    parser = argparse.ArgumentParser(description="Lexpo local laboratory")
    parser.add_argument("--port", type=int, default=8118)
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()
    build_engine()
    url = f"http://127.0.0.1:{args.port}"
    def running_lexpo():
        try:
            with urlopen(url, timeout=2) as existing:
                return b"<title>Lexpo" in existing.read(2048)
        except OSError:
            return False

    if running_lexpo():
        print(f"Lexpo is already running at {url}", flush=True)
        if not args.no_browser:
            webbrowser.open(url)
        return
    try:
        server = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    except OSError:
        if not running_lexpo():
            raise SystemExit(f"Port {args.port} is unavailable. Try --port 8119.")
        print(f"Lexpo is already running at {url}", flush=True)
        if not args.no_browser:
            webbrowser.open(url)
        return
    print(f"Lexpo is running at {url}. Press Ctrl+C to stop.", flush=True)
    if not args.no_browser:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
