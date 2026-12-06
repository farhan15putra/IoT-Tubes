import json, math, random, time
from datetime import datetime, timezone
import paho.mqtt.client as mqtt

BROKER = "127.0.0.1"
PORT = 1883
DEVICE = "CH-2408-17"
TOPIC = f"mbg/chamber/{DEVICE}/telemetry"

client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id="mbg-simulator")
client.connect(BROKER, PORT, 60)
client.loop_start()
print(f"Publishing {TOPIC}; Ctrl+C to stop")

gas, temp_food, temp_air, humidity, tvoc, minutes = 184.0, 31.8, 28.4, 62.1, 148.0, 138
try:
    while True:
        gas += random.uniform(-3, 3)
        temp_food += random.uniform(-0.15, 0.15)
        temp_air += random.uniform(-0.08, 0.08)
        humidity += random.uniform(-0.4, 0.4)
        tvoc += random.uniform(-2, 2)
        minutes += 5
        payload = {
            "device_id": DEVICE, "timestamp": datetime.now(timezone.utc).isoformat(),
            "gas": round(gas, 2), "gas_baseline": 120.0,
            "temp_food": round(temp_food, 2), "temp_air": round(temp_air, 2),
            "humidity": round(humidity, 2), "tvoc": round(tvoc, 2),
            "food_type": "ayam", "minutes_since_cooked": minutes,
        }
        client.publish(TOPIC, json.dumps(payload), qos=1)
        print(payload)
        time.sleep(5)
except KeyboardInterrupt:
    pass
finally:
    client.loop_stop(); client.disconnect()
