"""NumPy-only inference from the original fitted model and preprocessor states."""
from functools import lru_cache
from pathlib import Path
import json
import math
import numpy as np

@lru_cache(maxsize=1)
def load_runtime():
    path = Path(__file__).resolve().parent / "artifacts" / "model_runtime.json"
    state = json.loads(path.read_text(encoding="utf-8"))
    assert state["format_version"] == 1
    assert state["config"]["orden_numerico"] == ["estandarizar", "imputar"]
    for key in ["scaler_mean", "scaler_scale", "imputer_training", "coef"]:
        state[key] = np.asarray(state[key], dtype=np.float64)
    state["imputer_training"] = np.array(state["imputer_training"], order=state["imputer_order"], copy=True)
    state["fit_missing"] = np.isnan(state["imputer_training"])
    state["fit_filled"] = np.nan_to_num(state["imputer_training"], nan=0.0)
    state["fit_squared"] = state["fit_filled"] ** 2
    state["fit_norms"] = np.einsum("ij,ij->i", state["fit_filled"], state["fit_filled"])
    return state

def impute_numeric(row, state):
    row = np.asarray(row, dtype=np.float64).reshape(1, -1).copy()
    missing = np.isnan(row)
    if not missing.any():
        return row[0]
    filled = np.nan_to_num(row, nan=0.0)
    fit = state["fit_filled"]
    # Match sklearn's nan-euclidean arithmetic and NumPy donor selection.
    distances = -2 * np.dot(filled, fit.T)
    distances += np.einsum("ij,ij->i", filled, filled)[:, None]
    distances += state["fit_norms"][None, :]
    np.maximum(distances, 0, out=distances)
    distances -= np.dot(filled * filled, state["fit_missing"].T)
    distances -= np.dot(missing, state["fit_squared"].T)
    np.clip(distances, 0, None, out=distances)
    counts = np.dot(1 - missing, (~state["fit_missing"]).T)
    distances[counts == 0] = np.nan
    np.maximum(1, counts, out=counts)
    distances /= counts
    distances *= row.shape[1]
    np.sqrt(distances, out=distances)
    for column in np.flatnonzero(missing[0]):
        donors = np.flatnonzero(~state["fit_missing"][:, column])
        potential = distances[:, donors]
        if np.isnan(potential).all():
            row[0, column] = np.nanmean(state["imputer_training"][:, column])
            continue
        count = min(state["n_neighbors"], len(donors))
        selected = np.argpartition(potential, count - 1, axis=1)[:, :count]
        selected_distances = np.take_along_axis(potential, selected, axis=1)
        with np.errstate(divide="ignore", invalid="ignore"):
            weights = 1.0 / selected_distances
        infinite = np.isinf(weights)
        weights[np.any(infinite, axis=1)] = infinite[np.any(infinite, axis=1)]
        weights[np.isnan(weights)] = 0
        values = state["imputer_training"][donors, column].take(selected)
        row[0, column] = np.ma.average(np.ma.array(values, mask=np.isnan(values)),
                                      axis=1, weights=weights).data[0]
    return row[0]

def vectorize(clean, state):
    cfg = state["config"]
    numeric = np.array([clean[name] for name in cfg["numericas"]], dtype=np.float64)
    numeric -= state["scaler_mean"]
    numeric /= state["scaler_scale"]
    numeric = impute_numeric(numeric, state)
    features = dict(zip(cfg["numericas"], numeric))
    encoded = []
    for name in cfg["categoricas"]:
        encoded.extend(float(clean[name] == value) for value in state["categories"][name][1:])
    features.update(zip(state["encoded_columns"], encoded))
    return np.array([features[name] for name in cfg["columnas_modelo"]], dtype=np.float64)

def score_client(clean, state):
    vector = vectorize(clean, state)
    score = float(np.dot(vector.reshape(1, -1), state["coef"].reshape(-1, 1))[0, 0] + state["intercept"])
    if score >= 0:
        probability = 1 / (1 + math.exp(-score))
    else:
        exp_score = math.exp(score)
        probability = exp_score / (1 + exp_score)
    class_index = 1 if score > 0 else 0
    return {
        "prediction": state["target_labels"][state["classes"][class_index]],
        "churn_probability": probability,
        "retention_probability": 1 - probability,
        "model": "Regresión logística",
        "imputed_total": bool(np.isnan(clean["TotalCharges"])),
    }
