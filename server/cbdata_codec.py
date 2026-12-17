"""
Citizen Buddy Encrypted Data Format (.cbdata) — Zero-dependency Encrypt-then-MAC codec.

Format (binary, or base64-wrapped text):
  [4 bytes]  Magic: b"CBD1"
  [16 bytes] Random nonce
  [32 bytes] HMAC-SHA256(mac_key, b"CBD1" || nonce || ciphertext)
  [N bytes]  Ciphertext = zlib.compress(utf8_json) XOR SHA256-CTR(enc_key, nonce)

Tampered, corrupted, or wrong-key files are rejected before decryption.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import struct
import zlib
from typing import Any, Dict

MAGIC = b"CBD1"
NONCE_LEN = 16
TAG_LEN = 32

# Default key for Citizen Buddy .cbdata blobs (override via CITIZEN_BUDDY_DATA_KEY env var if desired)
DEFAULT_KEY = os.environ.get(
    "CITIZEN_BUDDY_DATA_KEY",
    "CB-Uboo-Mining-v1::7f3c9a2e-4d1b-8e60-a5c2-91f0b84d2e7a",
)


def _derive_keys(passphrase: str, nonce: bytes) -> tuple[bytes, bytes]:
    master = hashlib.pbkdf2_hmac(
        "sha256",
        passphrase.encode("utf-8"),
        b"citizen-buddy-cbdata-v1|" + nonce,
        60_000,
        dklen=64,
    )
    return master[:32], master[32:]


def _xor_ctr(data: bytes, enc_key: bytes, nonce: bytes) -> bytes:
    out = bytearray(len(data))
    blocks = (len(data) + 31) // 32
    pos = 0
    for counter in range(blocks):
        ks = hashlib.sha256(enc_key + nonce + struct.pack(">I", counter)).digest()
        chunk = data[pos : pos + 32]
        for i, b in enumerate(chunk):
            out[pos + i] = b ^ ks[i]
        pos += len(chunk)
    return bytes(out)


def is_cbdata(raw: bytes) -> bool:
    if raw.startswith(MAGIC):
        return True
    stripped = raw.strip()
    if stripped.startswith(b"Q0JEM"):  # base64("CBD1...") prefix
        return True
    return False


def pack_cbdata(payload: Dict[str, Any], passphrase: str = DEFAULT_KEY, as_base64: bool = False) -> bytes:
    """Compress, encrypt, and authenticate a JSON-serializable dict into .cbdata bytes."""
    plain = json.dumps(payload, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    compressed = zlib.compress(plain, level=9)
    nonce = os.urandom(NONCE_LEN)
    enc_key, mac_key = _derive_keys(passphrase, nonce)
    ciphertext = _xor_ctr(compressed, enc_key, nonce)
    tag = hmac.new(mac_key, MAGIC + nonce + ciphertext, hashlib.sha256).digest()
    blob = MAGIC + nonce + tag + ciphertext
    return base64.b64encode(blob) if as_base64 else blob


def unpack_cbdata(raw: bytes, passphrase: str = DEFAULT_KEY) -> Dict[str, Any]:
    """Verify HMAC and decrypt a .cbdata blob (binary or base64) back into a dict."""
    blob = raw
    if not blob.startswith(MAGIC):
        try:
            blob = base64.b64decode(raw.strip(), validate=True)
        except Exception as exc:
            raise ValueError("Not a valid .cbdata payload") from exc

    if len(blob) < 4 + NONCE_LEN + TAG_LEN + 1 or not blob.startswith(MAGIC):
        raise ValueError("Invalid .cbdata header or length")

    nonce = blob[4 : 4 + NONCE_LEN]
    tag = blob[4 + NONCE_LEN : 4 + NONCE_LEN + TAG_LEN]
    ciphertext = blob[4 + NONCE_LEN + TAG_LEN :]

    enc_key, mac_key = _derive_keys(passphrase, nonce)
    expected_tag = hmac.new(mac_key, MAGIC + nonce + ciphertext, hashlib.sha256).digest()
    if not hmac.compare_digest(tag, expected_tag):
        raise ValueError("Integrity check failed (wrong key or tampered .cbdata file)")

    compressed = _xor_ctr(ciphertext, enc_key, nonce)
    plain = zlib.decompress(compressed)
    data = json.loads(plain.decode("utf-8"))
    if not isinstance(data, dict):
        raise ValueError("Decrypted .cbdata payload is not a JSON object")
    return data
