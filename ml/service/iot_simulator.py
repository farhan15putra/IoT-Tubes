import argparse
import json
import time
import uuid
from threading import Event

import paho.mqtt.client as mqtt

from settings import connect, settings


def main():
    parser = argparse.ArgumentParser(description="Simulated firmware. Not real food measurements.")
    parser.add_argument("--count", type=int, default=0, help="0 = keep running")
    args = parser.parse_args()
    if args.count < 0:
        parser.error("--count must be >=0")
    device = "SIM-MBG-001"
    session = f"sim-{uuid.uuid4().hex}"
    topic = f"mbg/{device}/status"
    ready = Event()
    client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id=f"mbg-simulator-{uuid.uuid4().hex[:8]}")
    offline = json.dumps({"device_id": device, "status": "offline", "simulated": True})
    client.will_set(topic, offline, qos=1, retain=True)

    def on_connect(client, userdata, flags, reason_code, properties):
        if reason_code.is_failure:
            return
        client.subscribe("mbg/hasil-ml", qos=1)
        ready.set()

    def on_message(client, userdata, message):
        result = json.loads(message.payload)
        if result.get("device_id") == device and result.get("session_id") == session:
            print(f"Result received by simulated firmware: {result.get('status')}", flush=True)

    client.on_connect = on_connect
    client.on_message = on_message
    connect(client, settings("device"))
    client.loop_start()
    start = time.monotonic()
    try:
        if not ready.wait(5):
            raise RuntimeError("Simulator MQTT authentication timed out")
        print(f"SIMULATION {device}, Ctrl+C to stop", flush=True)
        index = 0
        while not args.count or index < args.count:
            uptime = int((time.monotonic() - start) * 1000)
            heartbeat = {"device_id": device, "device_name": "SIMULASI, bukan hardware", "firmware_version": "simulator-v1", "status": "online", "uptime_ms": uptime, "simulated": True}
            client.publish(topic, json.dumps(heartbeat), qos=1, retain=True).wait_for_publish(5)
            gas = 180 + index % 20
            payload = {"device_id": device, "session_id": session, "timestamp": uptime, "session_state": "sampling",
                       "gas_baseline": 120, "gas_current": gas, "gas_delta": gas - 120,
                       "temp_food": 31.8, "temp_air": 28.4, "humidity": 62.1,
                       "food_type": "ayam", "minutes_since_cooked": 30 + uptime / 60000, "simulated": True}
            client.publish("mbg/sensor", json.dumps(payload), qos=1).wait_for_publish(5)
            print(f"Sensor sent: {index + 1}", flush=True)
            index += 1
            time.sleep(5)
    except KeyboardInterrupt:
        pass
    finally:
        if client.is_connected():
            client.publish(topic, offline, qos=1, retain=True).wait_for_publish(5)
        client.disconnect()
        client.loop_stop()


if __name__ == "__main__":
    main()
