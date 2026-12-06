import json, os, sys
from collections import defaultdict, deque
from datetime import datetime, timezone
from pathlib import Path
import pandas as pd
import paho.mqtt.client as mqtt

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "ML"))
from inference import predict

BROKER = "127.0.0.1"
PORT = 1883
INPUT = "mbg/chamber/+/telemetry"
WINDOWS = defaultdict(lambda: deque(maxlen=60))
ROOT = Path(__file__).resolve().parent.parent
MODEL = ROOT / "ML" / "model.pkl"


def to_frame(payload):
    return pd.DataFrame([{
        "timestamp": payload["timestamp"],
        "gas_mq135": float(payload["gas"]),
        "gas_baseline": float(payload.get("gas_baseline", 0)),
        "temp_food_c": float(payload["temp_food"]),
        "temp_air_c": float(payload["temp_air"]),
        "humidity_pct": float(payload["humidity"]),
        "tvoc_sgp30": float(payload.get("tvoc", 0)),
        "food_type": payload.get("food_type", "ayam"),
        "minutes_since_cooked": float(payload.get("minutes_since_cooked", 0)),
    }])


def on_connect(client, userdata, flags, reason_code, properties):
    print(f"Connected: {reason_code}")
    client.subscribe(INPUT, qos=1)


def on_message(client, userdata, message):
    try:
        payload = json.loads(message.payload)
        device = payload["device_id"]
        frame = to_frame(payload)
        WINDOWS[device].append(frame.iloc[0].to_dict())
        window = pd.DataFrame(WINDOWS[device])
        result = predict(window, model=userdata["model"])
        probabilities = {"aman": result["proba"].get("0", 0), "waspada": result["proba"].get("1", 0), "basi": result["proba"].get("2", 0)}
        output = {
            "device_id": device, "timestamp": datetime.now(timezone.utc).isoformat(),
            "status": result["name"], "probabilities": probabilities,
            "danger_minutes": result["danger_minutes"] if "danger_minutes" in result else float(result.get("warming_up", False)),
            "warming_up": result["warming_up"], "model_version": "v1",
        }
        out_topic = message.topic.replace("/telemetry", "/prediction")
        client.publish(out_topic, json.dumps(output), qos=1)
        print(f"{device}: {output['status']}")
    except (KeyError, TypeError, ValueError, json.JSONDecodeError) as exc:
        print(f"Rejected payload: {exc}")
    except Exception as exc:
        print(f"Inference error: {exc}")


client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id="mbg-ml-worker")
client.user_data_set({"model": __import__("joblib").load(MODEL)})
client.on_connect = on_connect
client.on_message = on_message
client.connect(BROKER, PORT, 60)
print("ML worker listening on", INPUT)
client.loop_forever()
