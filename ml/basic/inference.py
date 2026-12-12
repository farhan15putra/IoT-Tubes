import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

LABEL_NAMES = {0: "Aman", 1: "Waspada", 2: "Basi"}
FEATURE_COLUMNS = [
    "gas_delta", "gas_slope_per_hour",
    "temp_food_c", "temp_air_c", "temp_diff",
    "humidity_pct", "minutes_in_danger_zone", "minutes_since_cooked",
    "food_type_ayam", "food_type_nasi", "food_type_sayur",
    "tvoc_delta", "tvoc_slope_per_hour",
]
SAMPLE_INTERVAL_MIN = 5


def _slope(values, minutes):
    """Hitung laju (per jam) melalui regresi linear pada array 1-D."""
    if len(values) < 2 or np.ptp(minutes) == 0:
        return 0.0
    return float(np.polyfit(minutes, values, 1)[0] * 60)


def compute_features(df: pd.DataFrame) -> pd.DataFrame:
    """Hitung fitur kausal dari satu window sesi (urut waktu, tanpa look-ahead).

    Parameters
    ----------
    df : DataFrame dengan kolom wajib sesuai skema MBG.

    Returns
    -------
    DataFrame fitur dengan urutan kolom sesuai FEATURE_COLUMNS.
    """
    x = df.sort_values("timestamp").copy().reset_index(drop=True)
    mins = x["minutes_since_cooked"].to_numpy(float)
    delta = x["gas_mq135"].to_numpy(float) - x["gas_baseline"].to_numpy(float)

    n = len(x)
    slopes_gas = [_slope(delta[max(0, i - 12):i + 1], mins[max(0, i - 12):i + 1]) for i in range(n)]
    danger_cumsum = (((x["temp_food_c"] >= 5) & (x["temp_food_c"] <= 60)).astype(int).cumsum() * SAMPLE_INTERVAL_MIN).to_numpy(float)
    if "minutes_in_danger_zone" in x.columns:
        danger_cumsum = x["minutes_in_danger_zone"].to_numpy(float)

    out = pd.DataFrame({
        "gas_delta": delta,
        "gas_slope_per_hour": slopes_gas,
        "temp_food_c": x["temp_food_c"].to_numpy(float),
        "temp_air_c": x["temp_air_c"].to_numpy(float),
        "temp_diff": (x["temp_food_c"] - x["temp_air_c"]).to_numpy(float),
        "humidity_pct": x["humidity_pct"].to_numpy(float),
        "minutes_in_danger_zone": danger_cumsum,
        "minutes_since_cooked": mins,
    })

    food_dummies = pd.get_dummies(x["food_type"], prefix="food_type", dtype=float)
    out = pd.concat([out, food_dummies], axis=1)

    if "tvoc_sgp30" in x.columns:
        tv = x["tvoc_sgp30"].fillna(0).to_numpy(float)
        tv_delta = tv - tv[0]
        out["tvoc_delta"] = tv_delta
        out["tvoc_slope_per_hour"] = [
            _slope(tv_delta[max(0, i - 12):i + 1], mins[max(0, i - 12):i + 1]) for i in range(n)
        ]

    return out.reindex(columns=FEATURE_COLUMNS, fill_value=0.0)


def load_model(path: str = "model.pkl"):
    """Muat model dari file .pkl (joblib)."""
    return joblib.load(path)


def predict(window_df: pd.DataFrame, model=None, model_path: str = "model.pkl") -> dict:
    """Prediksi status makanan dari window pembacaan terakhir satu sesi.

    Parameters
    ----------
    window_df  : DataFrame riwayat pembacaan (minimal 1 baris).
    model      : Objek model yang sudah dimuat; jika None, load dari model_path.
    model_path : Path ke file model.pkl.

    Returns
    -------
    dict { label: int, name: str, proba: dict, warming_up: bool }
    """
    model = model or load_model(model_path)
    features = compute_features(window_df)
    model_features = list(getattr(model, "feature_names_in_", FEATURE_COLUMNS))
    proba = model.predict_proba(features.reindex(columns=model_features, fill_value=0.0).tail(1))[0]
    label = int(model.classes_[int(np.argmax(proba))])

    danger = float(features.iloc[-1]["minutes_in_danger_zone"])
    if danger > 240:
        label = max(label, 1)

    return {
        "label": label,
        "name": LABEL_NAMES[label],
        "proba": {str(int(c)): float(p) for c, p in zip(model.classes_, proba)},
        "warming_up": len(window_df) < 13,
        "danger_minutes": danger,
    }



