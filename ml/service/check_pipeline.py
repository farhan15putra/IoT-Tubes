"""Run from repo root: .venv/Scripts/python ml/service/check_pipeline.py"""
import json
import time
import uuid
from queue import Empty, Queue
from threading import Event

import joblib
import paho.mqtt.client as mqtt

from ml_worker import MODEL, Worker
from settings import connect, settings


def main():
    payload = {"device_id": "SIM-CHECK", "session_id": uuid.uuid4().hex, "timestamp": 0,
               "session_state": "sampling", "gas_current": 180, "gas_baseline": 120,
               "temp_food": 32, "temp_air": 28, "humidity": 62, "food_type": "ayam",
               "minutes_since_cooked": 30, "simulated": True}
    worker = Worker(joblib.load(MODEL))
    assert worker.process(payload)["danger_minutes"] == 0
    second = dict(payload, timestamp=5000, minutes_since_cooked=30 + 5 / 60)
    assert abs(worker.process(second)["danger_minutes"] - 5 / 60) < 1e-9
    assert worker.process(second) is None
    assert worker.process(dict(payload, session_id="new"))["danger_minutes"] == 0
    assert worker.process({k: v for k, v in payload.items() if k != "food_type"})["inference_state"] == "waiting_metadata"
    for bad in ({**payload, "gas_current": float("nan")}, {**payload, "humidity": 101}, {**payload, "device_id": "bad/id"}, {**payload, "temp_food": True}):
        try:
            worker.process(bad)
        except ValueError:
            pass
        else:
            raise AssertionError("Invalid payload accepted")
    print("PASS validation, session reset, duplicate handling, real 5-second danger timer")

    messages = Queue()
    connections = []
    device_results = Queue()
    clients = []
    try:
        for role, transport, port, subscriptions in (
            ("dashboard", "websockets", 9001, ["mbg/sensor", "mbg/hasil-ml", "mbg/+/status"]),
            ("device", "tcp", 1884, ["mbg/hasil-ml"]),
        ):
            ready = Event()
            client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id=f"check-{role}-{uuid.uuid4().hex[:8]}", transport=transport)

            def on_connect(client, userdata, flags, reason_code, properties, topics=subscriptions):
                assert not reason_code.is_failure, str(reason_code)
                for topic in topics:
                    client.subscribe(topic, qos=1)

            client.on_connect = on_connect
            client.on_subscribe = lambda client, userdata, mid, codes, properties, event=ready: event.set()
            target = messages if role == "dashboard" else device_results
            client.on_message = lambda client, userdata, message, queue=target: queue.put((message.topic, json.loads(message.payload))) if message.payload else None
            config = settings(role)
            config["MQTT_PORT"] = str(port)
            connect(client, config)
            client.loop_start()
            clients.append(client)
            assert ready.wait(5), f"{role} subscription timed out"
            connections.append(client)
        dashboard, device = connections
        status_topic = "mbg/SIM-CHECK/status"
        device.publish(status_topic, json.dumps({"device_id": "SIM-CHECK", "status": "online", "simulated": True}), qos=1).wait_for_publish(5)
        device.publish("mbg/sensor", json.dumps(payload), qos=1).wait_for_publish(5)
        seen = set()
        deadline = time.monotonic() + 10
        while time.monotonic() < deadline and len(seen) < 3:
            topic, data = messages.get(timeout=10)
            if data.get("device_id") != "SIM-CHECK":
                continue
            seen.add(topic)
            if topic == "mbg/hasil-ml":
                assert data["session_id"] == payload["session_id"]
                assert data["source"] == "ml-worker"
                assert abs(sum(data["probabilities"].values()) - 1) < 0.001
        assert seen == {status_topic, "mbg/sensor", "mbg/hasil-ml"}, seen
        _, result = device_results.get(timeout=10)
        assert result["session_id"] == payload["session_id"]
        print("PASS TCP device sensor -> ML worker -> WebSocket dashboard, heartbeat, result returned to device")
        device.publish("mbg/hasil-ml", json.dumps(dict(payload, status="FORGED")), qos=1).wait_for_publish(5)
        dashboard.publish("mbg/sensor", json.dumps(dict(payload, device_id="FORGED")), qos=1).wait_for_publish(5)
        time.sleep(0.3)
        while not messages.empty():
            _, data = messages.get_nowait()
            assert data.get("status") != "FORGED" and data.get("device_id") != "FORGED"
        print("PASS ACL blocks device result writes and dashboard sensor writes")
        denied = Event()
        anonymous = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id=f"check-anon-{uuid.uuid4().hex[:8]}")
        anonymous.on_connect = lambda client, userdata, flags, code, properties: denied.set() if code.is_failure else None
        config = settings("device")
        anonymous.connect(config.get("MQTT_HOST", "127.0.0.1"), 1884)
        anonymous.loop_start()
        clients.append(anonymous)
        assert denied.wait(5), "Anonymous connection was not rejected"
        print("PASS anonymous connections rejected")
    except Empty as exc:
        raise AssertionError("Pipeline timed out. Start broker and ML worker first.") from exc
    finally:
        if connections:
            connections[-1].publish("mbg/SIM-CHECK/status", b"", qos=1, retain=True).wait_for_publish(3)
        for client in clients:
            client.disconnect()
            client.loop_stop()


if __name__ == "__main__":
    main()
