"""
Citizen Buddy — UEX Trade-Route Finder (T2-A).

Fetches live commodity prices from the public UEX API (https://uexcorp.space),
caches results locally for 45 minutes in `data/uex_cache.json` for fast offline
fallback, and computes top cargo trade routes ranked by profit/SCU & total profit.
"""
from __future__ import annotations

import json
import time
import urllib.request
from pathlib import Path
from typing import Any, Dict, List

UEX_API_URL = "https://api.uexcorp.space/2.0/commodities_prices_all"
CACHE_TTL_SEC = 45 * 60

# Lightweight offline baseline routes if user has never fetched UEX yet
FALLBACK_ROWS: List[Dict[str, Any]] = [
    {"commodity_name": "RMC", "terminal_name": "Rappel (Hurston)", "price_buy": 10800, "price_sell": 0},
    {"commodity_name": "RMC", "terminal_name": "Area18 TDD (ArcCorp)", "price_buy": 0, "price_sell": 14100},
    {"commodity_name": "Gold", "terminal_name": "SMO-18 (microTech)", "price_buy": 5850, "price_sell": 0},
    {"commodity_name": "Gold", "terminal_name": "New Babbage TDD", "price_buy": 0, "price_sell": 7450},
    {"commodity_name": "Beryl", "terminal_name": "SMO-22 (microTech)", "price_buy": 2150, "price_sell": 0},
    {"commodity_name": "Beryl", "terminal_name": "Orison TDD (Crusader)", "price_buy": 0, "price_sell": 2860},
    {"commodity_name": "Laranite", "terminal_name": "Bezdek (Arial)", "price_buy": 2650, "price_sell": 0},
    {"commodity_name": "Laranite", "terminal_name": "Lorville CBD (Hurston)", "price_buy": 0, "price_sell": 3180},
    {"commodity_name": "Titanium", "terminal_name": "Lathan (Arial)", "price_buy": 720, "price_sell": 0},
    {"commodity_name": "Titanium", "terminal_name": "Lorville CBD (Hurston)", "price_buy": 0, "price_sell": 920},
]


class UexTradeFinder:
    def __init__(self, data_dir: Path) -> None:
        self.cache_file = data_dir / "uex_cache.json"

    def _load_cache(self) -> Dict[str, Any]:
        if not self.cache_file.exists():
            return {}
        try:
            d = json.loads(self.cache_file.read_text(encoding="utf-8"))
            return d if isinstance(d, dict) else {}
        except (OSError, json.JSONDecodeError):
            return {}

    def _save_cache(self, rows: List[Dict[str, Any]]) -> Dict[str, Any]:
        payload = {"fetched_at": time.time(), "rows": rows}
        try:
            self.cache_file.write_text(json.dumps(payload), encoding="utf-8")
        except OSError:
            pass
        return payload

    def get_prices(self, force_refresh: bool = False) -> Dict[str, Any]:
        cache = self._load_cache()
        now = time.time()
        age = now - float(cache.get("fetched_at") or 0)
        if not force_refresh and cache.get("rows") and age < CACHE_TTL_SEC:
            return {"rows": cache["rows"], "fetched_at": cache["fetched_at"], "age_min": round(age / 60, 1), "source": "UEX (Cached)"}

        try:
            req = urllib.request.Request(
                UEX_API_URL,
                headers={"User-Agent": "CitizenBuddy/5.0 (https://github.com/UbooGaming/Citizen-Buddy)"},
            )
            with urllib.request.urlopen(req, timeout=8) as resp:
                raw = json.loads(resp.read().decode("utf-8", errors="ignore"))
            rows_raw = raw.get("data") if isinstance(raw, dict) else raw
            if isinstance(rows_raw, list) and rows_raw:
                compact = []
                for r in rows_raw:
                    if not isinstance(r, dict):
                        continue
                    pb = float(r.get("price_buy") or 0)
                    ps = float(r.get("price_sell") or 0)
                    if pb <= 0 and ps <= 0:
                        continue
                    compact.append({
                        "commodity_name": str(r.get("commodity_name") or "").strip(),
                        "terminal_name": str(r.get("terminal_name") or r.get("space_station_name") or r.get("city_name") or "").strip(),
                        "price_buy": round(pb, 2),
                        "price_sell": round(ps, 2),
                    })
                if compact:
                    saved = self._save_cache(compact)
                    return {"rows": compact, "fetched_at": saved["fetched_at"], "age_min": 0.0, "source": "UEX Live API"}
        except Exception:
            pass

        if cache.get("rows"):
            return {"rows": cache["rows"], "fetched_at": cache.get("fetched_at", 0), "age_min": round(age / 60, 1), "source": "UEX (Offline Cache)"}

        return {"rows": FALLBACK_ROWS, "fetched_at": 0, "age_min": -1, "source": "Built-in Offline Baseline"}

    def find_routes(
        self,
        from_loc: str = "",
        scu: int = 64,
        limit: int = 12,
        force_refresh: bool = False,
        to_loc: str = "",
        max_investment: float = 0.0,
    ) -> Dict[str, Any]:
        scu = max(1, min(4000, int(scu or 64)))
        data = self.get_prices(force_refresh=force_refresh)
        rows = data["rows"]
        from_q = (from_loc or "").strip().lower()
        to_q = (to_loc or "").strip().lower()
        budget = float(max_investment or 0.0)

        by_comm: Dict[str, Dict[str, List[Dict[str, Any]]]] = {}
        for r in rows:
            c = r.get("commodity_name") or ""
            t = r.get("terminal_name") or ""
            if not c or not t:
                continue
            bucket = by_comm.setdefault(c, {"buys": [], "sells": []})
            if float(r.get("price_buy") or 0) > 0:
                bucket["buys"].append(r)
            if float(r.get("price_sell") or 0) > 0:
                bucket["sells"].append(r)

        routes: List[Dict[str, Any]] = []
        for comm, grp in by_comm.items():
            if not grp["buys"] or not grp["sells"]:
                continue
            buys = sorted(grp["buys"], key=lambda x: x["price_buy"])
            if from_q:
                buys = [b for b in buys if from_q in b["terminal_name"].lower()]
            sells = sorted(grp["sells"], key=lambda x: x["price_sell"], reverse=True)
            if to_q:
                sells = [s for s in sells if to_q in s["terminal_name"].lower()]
            if not buys or not sells:
                continue
            best_buy = buys[0]
            best_sell = next((s for s in sells if s["terminal_name"] != best_buy["terminal_name"]), None)
            if not best_sell:
                continue
            pb = float(best_buy["price_buy"])
            ps = float(best_sell["price_sell"])
            margin = ps - pb
            investment = pb * scu
            if margin <= 10:
                continue
            if budget > 0 and investment > budget:
                continue
            routes.append({
                "commodity": comm,
                "buy_from": best_buy["terminal_name"],
                "sell_to": best_sell["terminal_name"],
                "buy_price": round(pb),
                "sell_price": round(ps),
                "profit_per_scu": round(margin),
                "total_profit": round(margin * scu),
                "investment": round(investment),
                "scu": scu,
            })

        routes.sort(key=lambda x: x["profit_per_scu"], reverse=True)
        return {
            "ok": True,
            "source": data["source"],
            "age_min": data["age_min"],
            "scu": scu,
            "routes": routes[:limit],
            "attribution": "Prices powered by UEX (uexcorp.space)",
        }
