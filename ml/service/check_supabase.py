import argparse
import json
import tempfile
import time
import uuid
from pathlib import Path
from threading import Event
from unittest.mock import patch

import paho.mqtt.client as mqtt

import supabase_store
from supabase_store import Archive, Supabase
from settings import connect, settings


def local_check():
    class Cloud:
        def __init__(self):
            self.fail = True
            self.writes = []

        def save(self, sensor, result):
            if self.fail:
                raise ConnectionError("Test offline")
            self.writes.append((sensor, result))

    with tempfile.TemporaryDirectory() as directory:
        path = Path(directory) / "outbox.sqlite3"
        archive = Archive(path)
        raw = json.dumps({"device_id": "SIM-ARCHIVE", "gas_current": 180})
        sample_id, fresh = archive.ingest(raw)
        assert fresh and archive.ingest(raw) == (sample_id, False)
        archive.close()
        archive = Archive(path)
        assert archive.pending() == [(sample_id, raw)]
        archive.finish(sample_id, "ready", {"sample_id": sample_id, "status": "AMAN"})
        cloud = Cloud()
        try:
            archive.flush_one(cloud)
        except ConnectionError:
            pass
        else:
            raise AssertionError("Expected offline failure")
        assert archive.db.execute("SELECT supabase_synced FROM samples").fetchone()[0] == 0
        archive.close()
        archive = Archive(path)
        cloud.fail = False
        assert archive.flush_one(cloud)
        sensor, result = cloud.writes[-1]
        assert sensor["sample_id"] == result["sample_id"] == sample_id
        assert sensor["raw_json"] == raw and sensor["gas_current"] == 180
        assert not archive.flush_one(cloud)
        bad_id, _ = archive.ingest("invalid json")
        archive.finish(bad_id, "rejected", error="JSONDecodeError")
        assert archive.flush_one(cloud) and cloud.writes[-1][1] is None
        archive.close()
    print("PASS durable raw, restart recovery, offline retry, paired RPC payload, deduplication, rejected raw")
    class Response:
        def __enter__(self):
            return self

        def __exit__(self, *args):
            pass

        def read(self):
            return b"null"

    with patch.dict("os.environ", {"SUPABASE_URL": "https://example.supabase.co", "SUPABASE_SECRET_KEY": "sb_secret_test"}), \
            patch.object(supabase_store, "urlopen", return_value=Response()) as send:
        Supabase().save(sensor, result)
        request = send.call_args.args[0]
        assert request.full_url == "https://example.supabase.co/rest/v1/rpc/archive_sample"
        assert request.get_header("Apikey") == "sb_secret_test" and request.get_header("Authorization") is None
        assert json.loads(request.data) == {"p_sensor": sensor, "p_result": result}
    print("PASS HTTPS RPC, apikey secret header, paired request body")


def live_check():
    db = Supabase()
    client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id=f"supabase-check-{uuid.uuid4().hex[:8]}")
    ready = Event()
    received = Event()
    results = []
    session = f"supabase-check-{uuid.uuid4().hex}"
    payload = {"device_id": "SIM-SUPABASE-CHECK", "session_id": session, "timestamp": 0, "session_state": "sampling",
               "gas_current": 180, "gas_baseline": 120, "gas_delta": 60, "temp_food": 32,
               "temp_air": 28, "humidity": 62, "food_type": "ayam", "minutes_since_cooked": 30, "simulated": True}

    def on_connect(client, userdata, flags, code, properties):
        if not code.is_failure:
            client.subscribe("mbg/hasil-ml", qos=1)

    def on_message(client, userdata, message):
        output = json.loads(message.payload)
        if output.get("session_id") == session:
            results.append(output)
            received.set()

    client.on_connect = on_connect
    client.on_subscribe = lambda *args: ready.set()
    client.on_message = on_message
    connect(client, settings("device"))
    client.loop_start()
    try:
        assert ready.wait(5), "MQTT connect/subscription timed out"
        raw = json.dumps(payload)
        client.publish("mbg/sensor", raw, qos=1).wait_for_publish(5)
        assert received.wait(15), "ML worker did not return result"
        sample_id = results[0]["sample_id"]
        deadline = time.monotonic() + 30
        while time.monotonic() < deadline:
            sensor = db.read("sensor_raw", sample_id)
            result = db.read("ml_results", sample_id)
            if sensor and result:
                assert len(sensor) == len(result) == 1
                assert sensor[0]["raw_json"] == raw
                assert all(sensor[0][key] == value for key, value in payload.items())
                assert result[0]["sample_id"] == sample_id
                assert result[0]["status"] == results[0]["status"]
                db.save(sensor[0], result[0])
                assert len(db.read("sensor_raw", sample_id)) == len(db.read("ml_results", sample_id)) == 1
                failed_id = uuid.uuid4().hex * 2
                try:
                    db.save(dict(sensor[0], sample_id=failed_id), dict(result[0], sample_id=failed_id, status="INVALID"))
                except RuntimeError:
                    pass
                else:
                    raise AssertionError("Invalid result should roll back raw insert")
                assert db.read("sensor_raw", failed_id) == [] and db.read("ml_results", failed_id) == []
                print(f"PASS live MQTT -> raw + ML -> Supabase read-back, deduplication, atomic rollback: {sample_id}")
                print("Simulated test records kept in sensor_raw and ml_results, device SIM-SUPABASE-CHECK")
                return
            time.sleep(1)
        raise AssertionError("Supabase rows not found before timeout")
    finally:
        client.disconnect()
        client.loop_stop()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--live", action="store_true", help="Requires active broker/worker; writes SIM-SUPABASE-CHECK to real Supabase")
    args = parser.parse_args()
    local_check()
    if args.live:
        live_check()
