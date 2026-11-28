"""Compare the small inference engine with the original joblib implementation.

Run with requirements-reference.txt. CHURN_REFERENCE_CSV optionally checks an
entire original CSV without adding that dataset to the repository.
"""
from pathlib import Path
import hashlib
import json
import os
import unittest
import numpy as np
import pandas as pd
from api.predict import predict_client
from inference import load_runtime, vectorize
from reference.predict_joblib import load_artifacts, prepare_frame
from test_prediction import CLIENT

ROOT = Path(__file__).resolve().parent.parent

class EquivalenceTests(unittest.TestCase):
    def test_source_artifacts_unchanged(self):
        for filename, expected in load_runtime()["source_sha256"].items():
            self.assertEqual(hashlib.sha256((ROOT / "artifacts" / filename).read_bytes()).hexdigest(), expected)

    def check_rows(self, rows):
        state = load_runtime()
        reference = load_artifacts()
        frame = pd.DataFrame(rows)
        expected = prepare_frame(frame, reference)
        # Production receives one client per request. Compare missing-value
        # queries with the same single-row joblib call, avoiding batch BLAS
        # rounding differences when neighbor distances are nearly identical.
        for index in np.flatnonzero(frame["TotalCharges"].isna().to_numpy()):
            expected.iloc[index] = prepare_frame(frame.iloc[[index]], reference).iloc[0].to_numpy()
        actual = np.stack([vectorize(row, state) for row in rows])
        np.testing.assert_allclose(actual, expected.to_numpy(), rtol=1e-12, atol=1e-12)
        scores = actual @ state["coef"] + state["intercept"]
        from scipy.special import expit
        expected_probabilities = reference["model"].predict_proba(expected)[:, 1]
        np.testing.assert_allclose(expit(scores), expected_probabilities, rtol=1e-12, atol=1e-12)
        np.testing.assert_array_equal((scores > 0).astype(int), reference["model"].predict(expected))

    def test_reference_client_and_missing_total(self):
        for total in [340.0, None]:
            row = {**CLIENT, "TotalCharges": total}
            state = load_artifacts()
            frame = prepare_frame(pd.DataFrame([row]), state)
            probability = state["model"].predict_proba(frame)[0, 1]
            self.assertAlmostEqual(predict_client(row)["churn_probability"], probability, places=12)

    def test_random_clients_with_and_without_totals(self):
        rng = np.random.default_rng(42)
        state = load_runtime()
        rows = []
        for i in range(1000):
            row = {name: values[int(rng.integers(len(values)))]
                   for name, values in state["categories"].items()}
            row.update(tenure=int(rng.integers(0, 73)),
                       MonthlyCharges=float(rng.uniform(18, 119)),
                       TotalCharges=float(rng.uniform(0, 9000)) if i % 2 else np.nan)
            # Coherence is tested independently; this test covers numerical
            # equivalence even for arbitrary combinations of encoded categories.
            rows.append(row)
        self.check_rows(rows)

    @unittest.skipUnless(os.environ.get("CHURN_REFERENCE_CSV"), "Original CSV is not required in the repository")
    def test_original_dataset(self):
        frame = pd.read_csv(os.environ["CHURN_REFERENCE_CSV"])
        frame["TotalCharges"] = pd.to_numeric(frame["TotalCharges"], errors="coerce")
        frame = frame[load_runtime()["config"]["columnas_entrada"]]
        self.check_rows(frame.to_dict("records"))

if __name__ == "__main__":
    unittest.main()
