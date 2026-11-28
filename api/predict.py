"""Inference with the six original Colab artifacts. No fitting or data storage."""
from functools import lru_cache
from http.server import BaseHTTPRequestHandler
from pathlib import Path
import json
import logging
import math

import joblib
import numpy as np
import pandas as pd

ARTIFACTS = Path(__file__).resolve().parent.parent / "artifacts"
MAX_BODY = 16_384
INTERNET_ADDONS = ["OnlineSecurity", "OnlineBackup", "DeviceProtection", "TechSupport", "StreamingTV", "StreamingMovies"]


@lru_cache(maxsize=1)
def load_artifacts():
    names = {
        "config": "configuracion", "encoder": "codificador_categoricas",
        "target": "codificador_churn", "scaler": "escalador",
        "imputer": "imputador_knn", "model": "modelo_logistico",
    }
    loaded = {key: joblib.load(ARTIFACTS / f"{name}.joblib") for key, name in names.items()}
    config = loaded["config"]
    assert config["orden_numerico"] == ["estandarizar", "imputar"]
    assert list(loaded["model"].feature_names_in_) == config["columnas_modelo"]
    return loaded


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
    for name, categories in zip(config["categoricas"], artifacts["encoder"].categories_):
        value = payload.get(name)
        if isinstance(value, (list, dict, bool)) or value not in categories.tolist():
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


def prepare_frame(frame, artifacts):
    """Same column ordering and transformations as preparar_cliente in Colab."""
    cfg = artifacts["config"]
    frame = frame[cfg["columnas_entrada"]].copy()
    for name in cfg["numericas"]:
        frame[name] = pd.to_numeric(frame[name], errors="coerce")
    frame[cfg["numericas"]] = artifacts["scaler"].transform(frame[cfg["numericas"]])
    frame[cfg["numericas"]] = artifacts["imputer"].transform(frame[cfg["numericas"]])
    encoded = pd.DataFrame(
        artifacts["encoder"].transform(frame[cfg["categoricas"]]),
        columns=artifacts["encoder"].get_feature_names_out(cfg["categoricas"]),
        index=frame.index,
    )
    return pd.concat([frame.drop(columns=cfg["categoricas"]), encoded], axis=1)[cfg["columnas_modelo"]]


def predict_client(payload):
    artifacts = load_artifacts()
    clean = validate(payload, artifacts)
    frame = prepare_frame(pd.DataFrame([clean]), artifacts)
    model = artifacts["model"]
    predicted = model.predict(frame)
    label = artifacts["target"].inverse_transform(predicted)[0]
    index = list(model.classes_).index(1)
    probability = float(model.predict_proba(frame)[0, index])
    return {
        "prediction": str(label),
        "churn_probability": probability,
        "retention_probability": 1 - probability,
        "model": "Regresión logística",
        "imputed_total": bool(pd.isna(clean["TotalCharges"])),
    }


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
