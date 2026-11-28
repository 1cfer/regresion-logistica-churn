import copy
import json
import os
from pathlib import Path
import unittest
import urllib.error
import urllib.request

BASE = os.environ.get("TEST_BASE_URL", "http://127.0.0.1:8765")
CLIENT = {
    "gender": "Female", "SeniorCitizen": 0, "Partner": "No", "Dependents": "No",
    "tenure": 4, "PhoneService": "Yes", "MultipleLines": "No",
    "InternetService": "Fiber optic", "OnlineSecurity": "No", "OnlineBackup": "No",
    "DeviceProtection": "No", "TechSupport": "No", "StreamingTV": "Yes",
    "StreamingMovies": "Yes", "Contract": "Month-to-month", "PaperlessBilling": "Yes",
    "PaymentMethod": "Electronic check", "MonthlyCharges": 85.0, "TotalCharges": 340.0,
}


def post(data):
    request = urllib.request.Request(BASE + "/api/predict", data=json.dumps(data).encode(), headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            return response.status, json.load(response)
    except urllib.error.HTTPError as exc:
        return exc.code, json.load(exc)


class PredictionTests(unittest.TestCase):
    def test_colab_reference(self):
        status, result = post(CLIENT)
        self.assertEqual(status, 200)
        self.assertEqual(result["prediction"], "Yes")
        # The original notebook prints 91.3% for this exact raw client.
        self.assertAlmostEqual(result["churn_probability"], 0.913, delta=0.0005)
        self.assertAlmostEqual(result["churn_probability"] + result["retention_probability"], 1)

    def test_missing_total_imputed(self):
        data = {**CLIENT, "TotalCharges": None}
        status, result = post(data)
        self.assertEqual(status, 200)
        self.assertTrue(result["imputed_total"])
        self.assertTrue(0 <= result["churn_probability"] <= 1)

    def test_invalid_category_rejected(self):
        status, result = post({**CLIENT, "Contract": "bad"})
        self.assertEqual(status, 422)
        self.assertIn("Contract", result["fields"])

    def test_negative_value_rejected(self):
        status, result = post({**CLIENT, "MonthlyCharges": -10})
        self.assertEqual(status, 422)
        self.assertIn("MonthlyCharges", result["fields"])

    def test_fractional_tenure_rejected(self):
        status, result = post({**CLIENT, "tenure": 1.5})
        self.assertEqual(status, 422)
        self.assertIn("tenure", result["fields"])

    def test_phone_incoherence_rejected(self):
        status, result = post({**CLIENT, "PhoneService": "No"})
        self.assertEqual(status, 422)
        self.assertIn("MultipleLines", result["fields"])

    def test_internet_incoherence_rejected(self):
        status, result = post({**CLIENT, "InternetService": "No"})
        self.assertEqual(status, 422)
        self.assertIn("StreamingTV", result["fields"])

    def test_unknown_field_rejected(self):
        status, result = post({**CLIENT, "Churn": "Yes"})
        self.assertEqual(status, 422)

    def test_no_artifacts_publicly_served(self):
        for filename in ["imputador_knn.joblib", "model_runtime.json"]:
            with self.assertRaises(urllib.error.HTTPError) as context:
                urllib.request.urlopen(BASE + "/artifacts/" + filename)
            self.assertEqual(context.exception.code, 404)


if __name__ == "__main__":
    unittest.main()
