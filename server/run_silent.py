"""Windowless entry point for pythonw.exe — redirects stdout/stderr before starting uvicorn."""
from __future__ import annotations

import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

LOG_DIR = ROOT / "data"
LOG_DIR.mkdir(parents=True, exist_ok=True)
_log_fh = (LOG_DIR / "server.log").open("a", encoding="utf-8", buffering=1)
if sys.stdout is None:
    sys.stdout = _log_fh
if sys.stderr is None:
    sys.stderr = _log_fh

import uvicorn  # noqa: E402


def main() -> None:
    port = int(sys.argv[1]) if len(sys.argv) > 1 else int(os.environ.get("CITIZEN_BUDDY_PORT", "8765"))
    uvicorn.run(
        "server.main:app",
        host="0.0.0.0",
        port=port,
        log_level="warning",
        log_config=None,
    )


if __name__ == "__main__":
    main()
