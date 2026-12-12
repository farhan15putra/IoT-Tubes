import hashlib
import json
import math
import os
import re
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from threading import Event, Lock, Thread
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen
from urllib.error import HTTPError

from settings import ROOT

RUNTIME = ROOT / "broker" / "runtime"


class Supabase:
    def __init__(self):
        path = Path(os.environ.get("SUPABASE_ENV_FILE", RUNTIME / "supabase.env"))
        values = {}
        if path.exists():
            values = dict(line.strip().split("=", 1) for line in path.read_text(encoding="utf-8-sig").splitlines()
                          if line.strip() and not line.lstrip().startswith("#"))
        values.update({key: value for key, value in os.environ.items() if key.startswith("SUPABASE_")})
        self.url = values.get("SUPABASE_URL", "").rstrip("/")
        parsed = urlsplit(self.url)
        if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password or parsed.path or parsed.query or parsed.fragment:
            raise ValueError("SUPABASE_URL must be an HTTPS project origin.")
        self.key = values.get("SUPABASE_SECRET_KEY", "")
        if not self.key.startswith("sb_secret_") or not self.key.isascii() or any(c.isspace() for c in self.key):
            raise ValueError("Set complete SUPABASE_SECRET_KEY in broker/runtime/supabase.env; never use publishable key for worker.")

    def request(self, route, data=None):
        body = json.dumps(data, allow_nan=False).encode() if data is not None else None
        request = Request(f"{self.url}/rest/v1/{route}", data=body,
                          headers={"apikey": self.key, "Content-Type": "application/json"})
        try:
            with urlopen(request, timeout=15) as response:
                content = response.read()
                return json.loads(content) if content else None
        except HTTPError as exc:
            # Do not log request headers, credentials, or server response bodies.
            exc.close()
            raise RuntimeError(f"Supabase HTTP {exc.code}; check schema, grants and key") from None

    def save(self, sensor, result):
        self.request("rpc/archive_sample", {"p_sensor": sensor, "p_result": result})

    def read(self, table, sample_id):
        if table not in ("sensor_raw", "ml_results") or not re.fullmatch(r"[a-f0-9]{64}", sample_id):
            raise ValueError("Invalid archive lookup")
        return self.request(f"{table}?" + urlencode({"sample_id": f"eq.{sample_id}", "select": "*"}))


class Archive:
    def __init__(self, path=None):
        RUNTIME.mkdir(parents=True, exist_ok=True)
        self.lock = Lock()
        target = Path(path) if path is not None else RUNTIME / "telemetry-outbox.sqlite3"
        self.db = sqlite3.connect(target, check_same_thread=False)
        self.db.execute("PRAGMA journal_mode=WAL")
        self.db.execute("PRAGMA synchronous=FULL")
        self.db.execute("""CREATE TABLE IF NOT EXISTS samples (
            id TEXT PRIMARY KEY, raw TEXT NOT NULL, received_at TEXT NOT NULL,
            state TEXT NOT NULL DEFAULT 'pending', result TEXT, error TEXT,
            synced INTEGER NOT NULL DEFAULT 0)""")
        if "supabase_synced" not in {row[1] for row in self.db.execute("PRAGMA table_info(samples)")}:
            self.db.execute("ALTER TABLE samples ADD COLUMN supabase_synced INTEGER NOT NULL DEFAULT 0")
        self.db.commit()
        self.stop = Event()
        self.thread = None

    def ingest(self, raw):
        sample_id = hashlib.sha256(raw.encode("utf-8")).hexdigest()
        with self.lock, self.db:
            cursor = self.db.execute("INSERT OR IGNORE INTO samples (id, raw, received_at) VALUES (?, ?, ?)",
                                     (sample_id, raw, datetime.now(timezone.utc).isoformat()))
        return sample_id, cursor.rowcount == 1

    def pending(self):
        with self.lock:
            return self.db.execute("SELECT id, raw FROM samples WHERE state='pending' ORDER BY rowid").fetchall()

    def finish(self, sample_id, state, result=None, error=None):
        encoded = json.dumps(result, allow_nan=False) if result is not None else None
        with self.lock, self.db:
            self.db.execute("UPDATE samples SET state=?, result=?, error=? WHERE id=?", (state, encoded, error, sample_id))

    def flush_one(self, client):
        with self.lock:
            row = self.db.execute("SELECT id, raw, received_at, state, result, error FROM samples WHERE supabase_synced=0 AND state!='pending' ORDER BY rowid LIMIT 1").fetchone()
        if row is None:
            return False
        sample_id, raw, received_at, state, result, error = row
        document = {"sample_id": sample_id, "topic": "mbg/sensor", "raw_json": raw,
                    "received_at": received_at, "processing_state": state, "processing_error": error}
        try:
            payload = json.loads(raw, parse_constant=lambda value: None)
        except (ValueError, TypeError, RecursionError):
            payload = None
        if isinstance(payload, dict):
            # Keep original bytes as raw_json; only project validated IDs into indexed fields.
            for key in ("device_id", "session_id"):
                value = payload.get(key)
                if isinstance(value, str) and re.fullmatch(r"[\w-]{1,64}", value, re.ASCII):
                    document[key] = value
            document["simulated"] = payload.get("simulated") is True
            if state not in ("rejected", "inference_error"):
                keys = ("timestamp", "session_state", "gas_current", "gas_baseline", "gas_delta",
                        "temp_food", "temp_air", "humidity", "food_type", "minutes_since_cooked", "simulated")
                for key in keys:
                    value = payload.get(key)
                    if key in ("session_state", "food_type"):
                        if isinstance(value, str):
                            document[key] = value
                    elif isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value):
                        document[key] = value
        output = dict(json.loads(result), sample_id=sample_id, received_at=received_at) if result is not None else None
        client.save(document, output)
        with self.lock, self.db:
            # ponytail: synced rows retained for deduplication; add archival cleanup when disk usage requires retention limits.
            self.db.execute("UPDATE samples SET supabase_synced=1 WHERE id=?", (sample_id,))
        print(f"Supabase saved: {sample_id[:12]} ({state})", flush=True)
        return True

    def start(self, client):
        def upload():
            delay = 1
            while not self.stop.is_set():
                try:
                    if not self.flush_one(client):
                        self.stop.wait(1)
                    delay = 1
                except Exception as exc:
                    print(f"Supabase retry in {delay}s: {type(exc).__name__}; data remains on disk", flush=True)
                    self.stop.wait(delay)
                    delay = min(delay * 2, 60)

        self.thread = Thread(target=upload, name="supabase-upload", daemon=True)
        self.thread.start()

    def close(self):
        self.stop.set()
        if self.thread:
            self.thread.join()
        self.db.close()
