# MQTT contract

## Topics
- Telemetry: `mbg/chamber/{device_id}/telemetry`
- Prediction: `mbg/chamber/{device_id}/prediction`
- Health: `mbg/chamber/{device_id}/status`

## Telemetry payload
```json
{
  "device_id": "CH-2408-17",
  "timestamp": "2026-10-30T20:50:00Z",
  "gas": 184,
  "gas_baseline": 120,
  "temp_food": 31.8,
  "temp_air": 28.4,
  "humidity": 62.1,
  "tvoc": 148,
  "food_type": "ayam",
  "minutes_since_cooked": 138
}
```

## Prediction payload
```json
{
  "device_id": "CH-2408-17",
  "timestamp": "2026-10-30T20:50:01Z",
  "status": "Aman",
  "probabilities": {"aman": 0.92, "waspada": 0.06, "basi": 0.02},
  "danger_minutes": 86,
  "warming_up": false,
  "model_version": "v1"
}
```

Publish interval: 5 seconds. Timestamp: ISO-8601 UTC. Numeric values use SI units and must be finite.
# ML worker runs from project root:
# python mqtt-service/ml_worker.py
