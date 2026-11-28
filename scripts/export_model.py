"""Export fitted parameters, without retraining. Uses requirements-reference.txt."""
from pathlib import Path
import hashlib
import json
import joblib
import numpy as np

ARTIFACTS = Path(__file__).resolve().parent.parent / "artifacts"

def plain(value):
    if isinstance(value, np.ndarray):
        return plain(value.tolist())
    if isinstance(value, np.generic):
        return plain(value.item())
    if isinstance(value, list):
        return [plain(item) for item in value]
    if isinstance(value, dict):
        return {key: plain(item) for key, item in value.items()}
    if isinstance(value, float) and not np.isfinite(value):
        return None
    return value

def export():
    cfg = joblib.load(ARTIFACTS / "configuracion.joblib")
    encoder = joblib.load(ARTIFACTS / "codificador_categoricas.joblib")
    target = joblib.load(ARTIFACTS / "codificador_churn.joblib")
    scaler = joblib.load(ARTIFACTS / "escalador.joblib")
    imputer = joblib.load(ARTIFACTS / "imputador_knn.joblib")
    model = joblib.load(ARTIFACTS / "modelo_logistico.joblib")
    assert encoder.drop == "first"
    assert imputer.weights == "distance" and imputer.metric == "nan_euclidean"
    assert not imputer.add_indicator and scaler.with_mean and scaler.with_std
    assert model.classes_.tolist() == [0, 1]
    assert cfg["orden_numerico"] == ["estandarizar", "imputar"]
    state = {
        "format_version": 1, "config": cfg,
        "categories": dict(zip(cfg["categoricas"], encoder.categories_)),
        "encoded_columns": encoder.get_feature_names_out(cfg["categoricas"]),
        "target_labels": target.classes_, "scaler_mean": scaler.mean_,
        "scaler_scale": scaler.scale_, "imputer_training": imputer._fit_X,
        "n_neighbors": imputer.n_neighbors, "coef": model.coef_[0],
        "imputer_order": "F" if imputer._fit_X.flags.f_contiguous else "C",
        "intercept": model.intercept_[0], "classes": model.classes_,
        "source_sha256": {p.name: hashlib.sha256(p.read_bytes()).hexdigest()
                          for p in sorted(ARTIFACTS.glob("*.joblib"))},
    }
    out = ARTIFACTS / "model_runtime.json"
    out.write_text(json.dumps(plain(state), ensure_ascii=False, allow_nan=False,
                             separators=(",", ":")), encoding="utf-8")
    print(f"Exported fitted parameters: {out.name}, {out.stat().st_size:,} bytes")

if __name__ == "__main__":
    export()
