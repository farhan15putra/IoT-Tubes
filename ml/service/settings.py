import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def settings(role):
    path = Path(os.environ.get("MQTT_ENV_FILE", ROOT / "broker" / "runtime" / f"{role}.env"))
    values = {}
    if path.exists():
        values = dict(line.split("=", 1) for line in path.read_text().splitlines() if line and not line.startswith("#"))
    if role == "dashboard":
        values = {key.removeprefix("VITE_"): value for key, value in values.items()}
    values.update({key: value for key, value in os.environ.items() if key.startswith("MQTT_")})
    if not values.get("MQTT_USERNAME") or not values.get("MQTT_PASSWORD"):
        raise ValueError("MQTT credentials missing. Run broker/setup.ps1 or set MQTT_USERNAME and MQTT_PASSWORD.")
    return values


def connect(client, config):
    client.username_pw_set(config["MQTT_USERNAME"], config["MQTT_PASSWORD"])
    client.reconnect_delay_set(min_delay=1, max_delay=10)
    client.connect(config.get("MQTT_HOST", "127.0.0.1"), int(config.get("MQTT_PORT", "1884")), 30)
