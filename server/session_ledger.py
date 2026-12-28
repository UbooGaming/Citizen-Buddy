"""Persisted session profit ledger for Ops wallet / payout / repair / refuel."""
from __future__ import annotations

import json
import threading
import time
import uuid
from typing import Any, Dict, List, Optional

from .storage import SESSION_LEDGER_FILE

ALLOWED_KINDS = {"wallet", "payout", "repair", "refuel", "manual"}

_lock = threading.Lock()
_cache: Optional[Dict[str, Any]] = None


def _empty() -> Dict[str, Any]:
    return {
        "session_id": f"ses_{str(uuid.uuid4())[:8]}",
        "started_at": time.time(),
        "start_wallet": None,
        "entries": [],
    }


def _read_disk_locked() -> Dict[str, Any]:
    global _cache
    if _cache is not None:
        return _cache
    if not SESSION_LEDGER_FILE.exists():
        data = _empty()
        _write_disk_locked(data)
        return data
    try:
        raw_text = SESSION_LEDGER_FILE.read_text(encoding="utf-8")
    except OSError:
        # Do not cache empty ledger on transient file locks (e.g. OneDrive sync)
        return _empty()
    try:
        data = json.loads(raw_text)
        if not isinstance(data, dict):
            raise json.JSONDecodeError("Root must be a JSON object", raw_text, 0)
        data.setdefault("entries", [])
        data.setdefault("started_at", time.time())
        data.setdefault("session_id", f"ses_{str(uuid.uuid4())[:8]}")
        _cache = data
        return data
    except json.JSONDecodeError:
        corrupt_path = SESSION_LEDGER_FILE.with_name(f"{SESSION_LEDGER_FILE.name}.corrupt-{int(time.time())}")
        try:
            SESSION_LEDGER_FILE.replace(corrupt_path)
        except OSError:
            pass
        data = _empty()
        _cache = data
        return data


def _write_disk_locked(data: Dict[str, Any]) -> Dict[str, Any]:
    global _cache
    _cache = data
    tmp_path = SESSION_LEDGER_FILE.with_suffix(".tmp")
    text = json.dumps(data, indent=2)
    try:
        tmp_path.write_text(text, encoding="utf-8")
        tmp_path.replace(SESSION_LEDGER_FILE)
    except OSError:
        SESSION_LEDGER_FILE.write_text(text, encoding="utf-8")
    return data


def load_ledger() -> Dict[str, Any]:
    with _lock:
        return _read_disk_locked()


def save_ledger(data: Dict[str, Any]) -> Dict[str, Any]:
    with _lock:
        return _write_disk_locked(data)


def reset_ledger(start_wallet: float | None = None) -> Dict[str, Any]:
    with _lock:
        data = _empty()
        if start_wallet is not None:
            data["start_wallet"] = round(float(start_wallet), 2)
        _write_disk_locked(data)
        return _snapshot_locked(data)


def _add_entry_locked(data: Dict[str, Any], kind: str, amount: float, note: str = "", wallet: float | None = None) -> Dict[str, Any]:
    clean_kind = kind if kind in ALLOWED_KINDS else "manual"
    entry = {
        "id": f"led_{str(uuid.uuid4())[:8]}",
        "ts": time.time(),
        "kind": clean_kind,
        "amount": round(float(amount), 2),
        "note": str(note or "").strip()[:120],
        "wallet": None if wallet is None else round(float(wallet), 2),
    }
    entries: List[Dict[str, Any]] = list(data.get("entries") or [])
    entries.insert(0, entry)
    data["entries"] = entries[:400]
    if data.get("start_wallet") is None and wallet is not None:
        data["start_wallet"] = round(float(wallet), 2)
    _write_disk_locked(data)
    return _snapshot_locked(data)


def add_entry(kind: str, amount: float, note: str = "", wallet: float | None = None) -> Dict[str, Any]:
    with _lock:
        data = _read_disk_locked()
        return _add_entry_locked(data, kind, amount, note, wallet)


def note_wallet(wallet: float) -> Dict[str, Any]:
    with _lock:
        data = _read_disk_locked()
        w = round(float(wallet), 2)
        if data.get("start_wallet") is None and w > 0:
            data["start_wallet"] = w
            _write_disk_locked(data)
            return _snapshot_locked(data)
        last = None
        for e in data.get("entries") or []:
            if e.get("kind") == "wallet" and e.get("wallet") is not None:
                last = float(e["wallet"])
                break
        prev = last if last is not None else data.get("start_wallet")
        if prev is not None and abs(w - float(prev)) >= 1:
            return _add_entry_locked(data, "wallet", w - float(prev), note="Wallet change", wallet=w)
        return _snapshot_locked(data)


def _snapshot_locked(data: Dict[str, Any]) -> Dict[str, Any]:
    start = data.get("start_wallet")
    entries = list(data.get("entries") or [])
    latest_wallet = start
    for e in entries:
        if e.get("wallet") is not None:
            latest_wallet = e.get("wallet")
            break
    net = 0.0
    if start is not None and latest_wallet is not None:
        net = float(latest_wallet) - float(start)
    else:
        net = sum(float(e.get("amount") or 0) for e in entries if e.get("kind") != "wallet")
    elapsed_hr = max(1 / 60, (time.time() - float(data.get("started_at") or time.time())) / 3600)
    return {
        "session_id": data.get("session_id"),
        "started_at": data.get("started_at"),
        "start_wallet": start,
        "wallet": latest_wallet,
        "net": round(net, 2),
        "auec_per_hr": round(net / elapsed_hr, 1),
        "entries": entries[:80],
    }


def snapshot(data: Dict[str, Any] | None = None) -> Dict[str, Any]:
    with _lock:
        return _snapshot_locked(data if data is not None else _read_disk_locked())
