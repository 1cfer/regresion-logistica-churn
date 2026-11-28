"""Local server with the same prediction handler as Vercel. Run: python dev.py."""
from http.server import ThreadingHTTPServer
from urllib.parse import urlparse
from pathlib import Path
import mimetypes
from api.predict import handler as PredictionHandler

PUBLIC = Path(__file__).resolve().parent / "public"


class Handler(PredictionHandler):
    def do_GET(self):
        path = urlparse(self.path).path
        if path.startswith("/api/"):
            return super().do_GET()
        if path == "/":
            path = "/index.html"
        file = (PUBLIC / path.lstrip("/")).resolve()
        if not file.is_relative_to(PUBLIC) or not file.is_file():
            self.send_error(404)
            return
        data = file.read_bytes()
        self.send_response(200)
        content_type = mimetypes.guess_type(str(file))[0] or "application/octet-stream"
        if file.suffix in [".js", ".mjs"]:
            content_type = "text/javascript"
        self.send_header("Content-Type", content_type + "; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        if urlparse(self.path).path != "/api/predict":
            return self.respond(404, {"error": "Ruta no encontrada."})
        return super().do_POST()


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--host", default="127.0.0.1")
    args = parser.parse_args()
    server = ThreadingHTTPServer((args.host, args.port), Handler)
    print(f"Regresión logística: http://127.0.0.1:{args.port}", flush=True)
    server.serve_forever()
