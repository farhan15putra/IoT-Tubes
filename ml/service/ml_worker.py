import json
import math
import re
import sys
from collections import OrderedDict, deque
from datetime import datetime, timezone

import joblib
import pandas as pd
import paho.mqtt.client as mqtt

from settings import ROOT, connect, settings
from supabase_store import Archive, Supabase

sys.path.insert(0, str(ROOT / "ml" / "basic"))
from inference import predict

MODEL = ROOT / "ml" / "basic" / "model.pkl"
INPUT = "mbg/sensor"
OUTPUT = "mbg/hasil-ml"


def number(payload, key, low, high):
    value = payload[key]
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or not low <= value <= high:
        raise ValueError(f"Invalid {key}")
    return float(value)


def validate(payload):
    if not isinstance(payload, dict):
        raise ValueError("Payload must be an object")
    for key in ("device_id", "session_id"):
        if not isinstance(payload.get(key), str) or not re.fullmatch(r"[\w-]{1,64}", payload[key], re.ASCII):
            raise ValueError(f"Invalid {key}")
    if payload.get("session_state") not in ("sampling", "result"):
        raise ValueError("Expected sampling/result")
    return {
        "timestamp": number(payload, "timestamp", 0, 4294967295),
        "gas_mq135": number(payload, "gas_current", 0, 4095),
        "gas_baseline": number(payload, "gas_baseline", 0, 4095),
        "temp_food_c": number(payload, "temp_food", -55, 125),
        "temp_air_c": number(payload, "temp_air", -40, 85),
        "humidity_pct": number(payload, "humidity", 0, 100),
    }


class Worker:
    def __init__(self, model):
        self.model = model
        self.sessions = OrderedDict()

    def process(self, payload):
        row = validate(payload)
        device = payload["device_id"]
        output = {key: payload[key] for key in ("device_id", "session_id", "session_state")}
        output.update(timestamp=datetime.now(timezone.utc).isoformat(), source="ml-worker", model_version="basic-synthetic-v1", simulated=payload.get("simulated") is True)
        if payload.get("food_type") not in ("ayam", "nasi", "sayur") or "minutes_since_cooked" not in payload:
            self.sessions.pop(device, None)
            return dict(output, status=None, inference_state="waiting_metadata", probabilities=None)
        row["food_type"] = payload["food_type"]
        row["minutes_since_cooked"] = number(payload, "minutes_since_cooked", 0, 5256000)
        previous = self.sessions.get(device)
        if previous and (previous["session"] != payload["session_id"] or row["timestamp"] < previous["rows"][-1]["timestamp"]):
            previous = None
        if previous and row["timestamp"] == previous["rows"][-1]["timestamp"]:
            return None
        if previous and (row["food_type"] != previous["rows"][-1]["food_type"] or row["minutes_since_cooked"] < previous["rows"][-1]["minutes_since_cooked"]):
            raise ValueError("Food metadata changed within session")
        state = previous or {"session": payload["session_id"], "rows": deque(maxlen=60), "danger": 0.0}
        if state["rows"]:
            last = state["rows"][-1]
            # ponytail: only observed gaps <=15s count; persist history when monitoring must survive worker restarts.
            seconds = (row["timestamp"] - last["timestamp"]) / 1000
            if seconds <= 15 and 5 <= last["temp_food_c"] <= 60:
                state["danger"] += seconds / 60
        row["minutes_in_danger_zone"] = state["danger"]
        state["rows"].append(row)
        self.sessions[device] = state
        self.sessions.move_to_end(device)
        # ponytail: 100 active devices, 60 rows each; use durable storage for larger fleets.
        while len(self.sessions) > 100:
            self.sessions.popitem(last=False)
        result = predict(pd.DataFrame(state["rows"]), model=self.model)
        return dict(output, status=result["name"].upper(), inference_state="ready", warming_up=result["warming_up"],
                    probabilities={name: result["proba"].get(str(i), 0) for i, name in enumerate(("aman", "waspada", "basi"))},
                    danger_minutes=result["danger_minutes"], food_type=row["food_type"], minutes_since_cooked=row["minutes_since_cooked"])


def main():
    worker = Worker(joblib.load(MODEL))
    if any(name.startswith("tvoc_") for name in worker.model.feature_names_in_):
        raise ValueError("Model requires TVOC sensor absent from firmware; use MQ135-only model.")
    cloud = Supabase()
    archive = Archive()
    archive.start(cloud)
    client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id="mbg-ml-worker", manual_ack=True)

    def process(sample_id, raw):
        try:
            output = worker.process(json.loads(raw))
        except (KeyError, TypeError, ValueError) as exc:
            archive.finish(sample_id, "rejected", error=type(exc).__name__)
            print(f"Rejected payload: {exc}", flush=True)
            return
        except Exception as exc:
            archive.finish(sample_id, "inference_error", error=type(exc).__name__)
            print(f"Inference error: {type(exc).__name__}; raw archived", flush=True)
            return
        if output is not None:
            output["sample_id"] = sample_id
        archive.finish(sample_id, output["inference_state"] if output else "duplicate", output)
        if output is not None:
            client.publish(OUTPUT, json.dumps(output, allow_nan=False), qos=1)
            print(f"{output['device_id']}: {output.get('status') or output['inference_state']}", flush=True)

    def on_connect(client, userdata, flags, reason_code, properties):
        if reason_code.is_failure:
            print(f"MQTT rejected: {reason_code}", flush=True)
            return
        client.subscribe(INPUT, qos=1)
        print(f"ML listening: {INPUT}", flush=True)

    def on_message(client, userdata, message):
        try:
            if len(message.payload) > 4096 or message.retain:
                raise ValueError("Oversized or retained telemetry")
            raw = message.payload.decode("utf-8")
        except (ValueError, UnicodeDecodeError) as exc:
            print(f"Rejected payload: {exc}", flush=True)
            if message.qos:
                client.ack(message.mid, message.qos)
            return
        # Commit raw before inference or MQTT ACK; disk failures stop ingestion, never silently drop data.
        sample_id, fresh = archive.ingest(raw)
        if fresh:
            process(sample_id, raw)
        if message.qos:
            client.ack(message.mid, message.qos)

    client.on_connect = on_connect
    client.on_message = on_message
    try:
        connect(client, settings("ml"))
        for sample_id, raw in archive.pending():
            process(sample_id, raw)
        client.loop_forever(retry_first_connection=True)
    except KeyboardInterrupt:
        pass
    finally:
        client.disconnect()
        archive.close()


if __name__ == "__main__":
    main()
