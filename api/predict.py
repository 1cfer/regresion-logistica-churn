"""Inference from a lightweight export of the original fitted artifacts."""
from http.server import BaseHTTPRequestHandler
import json
import logging
import math

import numpy as np
from inference import load_runtime, score_client

MAX_BODY = 16_384
INTERNET_ADDONS = ["OnlineSecurity", "OnlineBackup", "DeviceProtection", "TechSupport", "StreamingTV", "StreamingMovies"]


def load_artifacts():
    return load_runtime()

class InputError(ValueError):
    def __init__(self, errors):
        self.errors = errors
        super().__init__("Revisa los campos señalados.")


def validate(payload, artifacts):
    config = artifacts["config"]
    if not isinstance(payload, dict):
        raise InputError({"form": "Envía un perfil de cliente válido."})
    expected = set(config["columnas_entrada"])
    errors = {}
    clean = {}
    if set(payload) - expected:
        errors["form"] = "El perfil contiene campos no reconocidos."
    limits = {"tenure": 1200, "MonthlyCharges": 1_000_000, "TotalCharges": 1_000_000_000}
    for name in config["numericas"]:
        value = payload.get(name)
        if name == "TotalCharges" and (value is None or (isinstance(value, str) and not value.strip())):
            clean[name] = np.nan
            continue
        try:
            if isinstance(value, bool) or value is None or (isinstance(value, str) and not value.strip()):
                raise ValueError()
            value = float(value)
            if not math.isfinite(value) or value < 0 or value > limits[name]:
                raise ValueError()
            if name == "tenure" and not value.is_integer():
                raise ValueError()
            clean[name] = value
        except (TypeError, ValueError, OverflowError):
            errors[name] = "Escribe un número válido, sin valores negativos." if name != "tenure" else "Escribe una cantidad válida de meses completos."
    for name, categories in artifacts["categories"].items():
        value = payload.get(name)
        if isinstance(value, (list, dict, bool)) or value not in categories:
            errors[name] = "Selecciona una opción válida."
        else:
            clean[name] = value
    if not errors:
        if (clean["PhoneService"] == "No") != (clean["MultipleLines"] == "No phone service"):
            errors["MultipleLines"] = "La selección debe coincidir con el servicio de teléfono."
        for name in INTERNET_ADDONS:
            if (clean["InternetService"] == "No") != (clean[name] == "No internet service"):
                errors[name] = "La selección debe coincidir con el servicio de internet."
    if errors:
        raise InputError(errors)
    return clean


def predict_client(payload):
    artifacts = load_artifacts()
    clean = validate(payload, artifacts)
    return score_client(clean, artifacts)


class handler(BaseHTTPRequestHandler):
    def respond(self, code, payload):
        body = json.dumps(payload, ensure_ascii=False, allow_nan=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        self.respond(405, {"error": "Utiliza el formulario para hacer una predicción."})

    def do_POST(self):
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= MAX_BODY:
                return self.respond(413, {"error": "El perfil enviado supera el tamaño permitido."})
            if self.headers.get("Content-Type", "").split(";")[0].strip() != "application/json":
                return self.respond(415, {"error": "El formato del perfil debe ser JSON."})
            payload = json.loads(self.rfile.read(length))
            self.respond(200, predict_client(payload))
        except InputError as exc:
            self.respond(422, {"error": str(exc), "fields": exc.errors})
        except (json.JSONDecodeError, UnicodeDecodeError, ValueError):
            self.respond(400, {"error": "El perfil enviado no tiene un formato válido."})
        except Exception:
            logging.exception("Prediction failed")
            self.respond(500, {"error": "No pudimos calcular la predicción. Inténtalo de nuevo."})

    def log_message(self, format, *args):
        # Do not persist client input or request bodies.
        pass
