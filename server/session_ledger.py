"""Persisted session profit ledger for Ops wallet / payout / repair / refuel."""
from __future__ import annotations

import json
import time
import uuid
from typing import Any, Dict, List

from .storage import SESSION_LEDGER_FILE

ALLOWED_KINDS = {"wallet", "payout", "repair", "refuel", "manual"}


def _empty() -> Dict[str, Any]:
    return {
        "session_id": f"ses_{str(uuid.uuid4())[:8]}",
        "started_at": time.time(),
        "start_wallet": None,
        "entries": [],
    }


def load_ledger() -> Dict[str, Any]:
    if not SESSION_LEDGER_FILE.exists():
        data = _empty()
        save_ledger(data)
        return data
    try:
        data = json.loads(SESSION_LEDGER_FILE.read_text(encoding="utf-8"))
        if not isinstance(data, dict):
            return _empty()
        data.setdefault("entries", [])
        data.setdefault("started_at", time.time())
        data.setdefault("session_id", f"ses_{str(uuid.uuid4())[:8]}")
        return data
    except (OSError, json.JSONDecodeError):
        return _empty()


def save_ledger(data: Dict[str, Any]) -> Dict[str, Any]:
    SESSION_LEDGER_FILE.write_text(json.dumps(data, indent=2), encoding="utf-8")
    return data


def reset_ledger(start_wallet: float | None = None) -> Dict[str, Any]:
    data = _empty()
    if start_wallet is not None:
        data["start_wallet"] = round(float(start_wallet), 2)
    return save_ledger(data)


def add_entry(kind: str, amount: float, note: str = "", wallet: float | None = None) -> Dict[str, Any]:
    data = load_ledger()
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
    save_ledger(data)
    return snapshot(data)


def note_wallet(wallet: float) -> Dict[str, Any]:
    data = load_ledger()
    w = round(float(wallet), 2)
    if data.get("start_wallet") is None and w > 0:
        data["start_wallet"] = w
        save_ledger(data)
        return snapshot(data)
    last = None
    for e in data.get("entries") or []:
        if e.get("kind") == "wallet" and e.get("wallet") is not None:
            last = float(e["wallet"])
            break
    prev = last if last is not None else data.get("start_wallet")
    if prev is not None and abs(w - float(prev)) >= 1:
        return add_entry("wallet", w - float(prev), note="Wallet change", wallet=w)
    return snapshot(data)


def snapshot(data: Dict[str, Any] | None = None) -> Dict[str, Any]:
    data = data or load_ledger()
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
