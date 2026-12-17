"""Pick a rock signature mass out of HUD text.

Pure functions only: no screen capture and no OCR engine.
"""

_OCR = str.maketrans({"O": "0", "o": "0", "I": "1", "l": "1", "S": "5", "B": "8"})
_DIGITLIKE = set("0123456789OoIlSB")
_MIN_MASS = 1000
_MAX_MASS = 99999


def parse_signature(text: str):
    """Return one int or None.

    Accept 21350, 21,350, 21.350 (a dot is a thousands separator only), and
    21 350. A thousands group is 1-3 digits, then groups of exactly 3.
    Reject a unit in the same token (k, m, s, %, a degree sign, or /), a real
    decimal whose fraction is not exactly 3 digits, values below 1000 or above
    99999, and empty text. Extra words are ignored. If several signature tokens
    are present, return the one with the most digits.
    The only letter fixes are O/o to 0, I/l to 1, S to 5, and B to 8, and only
    inside a token that is otherwise a signature. Whole words stay words.
    """
    if not isinstance(text, str):
        return None
    tokens = text.split()
    if not tokens:
        return None

    found = []
    for index, token in enumerate(tokens):
        parsed = _parse_token(token)
        if parsed is not None:
            digits, value = parsed
            found.append((len(digits), index, value))

    for index, token in enumerate(tokens):
        if not _is_digitlike(token) or not 1 <= len(token) <= 3:
            continue
        parts = [token]
        for follow in tokens[index + 1:]:
            if not _is_digitlike(follow) or len(follow) != 3:
                break
            parts.append(follow)
            parsed = _parse_token(" ".join(parts))
            if parsed is not None:
                digits, value = parsed
                found.append((len(digits), index, value))

    if not found:
        return None
    found.sort(key=lambda item: (-item[0], item[1]))
    return found[0][2]


def _with_joined_splits(words):
    """OCR often breaks 21,350 into 21 and ,350. Glue a short run on one line."""
    items = []
    for word in words:
        if not isinstance(word, dict):
            continue
        text = word.get("text")
        if not isinstance(text, str) or not text:
            continue
        items.append({
            "text": text,
            "x": float(_num(word, "x") or 0),
            "y": float(_num(word, "y") or 0),
            "w": float(_num(word, "w") or 0),
            "h": float(_num(word, "h") or 0),
        })
    items.sort(key=lambda item: (item["y"] + item["h"] * 0.5, item["x"]))
    lines = []
    for item in items:
        cy = item["y"] + item["h"] * 0.5
        if lines:
            last = lines[-1][-1]
            band = max(8.0, max(item["h"], last["h"]) * 0.7)
            last_cy = last["y"] + last["h"] * 0.5
            if abs(cy - last_cy) <= band:
                lines[-1].append(item)
                continue
        lines.append([item])
    extra = []
    for line in lines:
        line.sort(key=lambda item: item["x"])
        count = len(line)
        for start in range(count):
            text = line[start]["text"]
            x0 = line[start]["x"]
            y0 = line[start]["y"]
            x1 = x0 + line[start]["w"]
            y1 = y0 + line[start]["h"]
            for end in range(start + 1, min(count, start + 4)):
                prev = line[end - 1]
                nxt = line[end]
                gap = nxt["x"] - (prev["x"] + prev["w"])
                if gap > max(16.0, max(prev["h"], nxt["h"]) * 0.85):
                    break
                text += nxt["text"]
                x1 = max(x1, nxt["x"] + nxt["w"])
                y0 = min(y0, nxt["y"])
                y1 = max(y1, nxt["y"] + nxt["h"])
                extra.append({"text": text, "x": x0, "y": y0, "w": max(0.0, x1 - x0), "h": max(0.0, y1 - y0)})
    if not extra:
        return words
    return list(words) + extra


def pick_signature(words, known: set, center, exclude=()):
    """Return the known mass whose box center is closest to `center`.

    `words` are dicts {text, x, y, w, h}. Keep a word only when
    parse_signature(text) is in `known`. Adjacent fragments on one line are
    glued first, so a split "21" + ",350" still counts. Drop a word when its
    box overlaps any exclude rect (x, y, w, h). Ties prefer the larger area,
    then the text. A missing box size counts as 0.
    Return {mass, text, x, y, w, h} or None.
    """
    if not words or not known:
        return None
    words = _with_joined_splits(words)
    if exclude is None:
        exclude = ()
    cx, cy = center
    best = None
    best_key = None
    for word in words:
        if not isinstance(word, dict):
            continue
        text = word.get("text")
        if not isinstance(text, str):
            continue
        mass = parse_signature(text)
        if mass is None or mass not in known:
            continue
        x = _num(word, "x")
        y = _num(word, "y")
        w = _num(word, "w")
        h = _num(word, "h")
        if _overlaps(x, y, w, h, exclude):
            continue
        dist = (x + w / 2 - cx) ** 2 + (y + h / 2 - cy) ** 2
        key = (dist, -(w * h), text)
        if best_key is None or key < best_key:
            best_key = key
            best = {"mass": mass, "text": text, "x": x, "y": y, "w": w, "h": h}
    return best


def _is_digitlike(token: str) -> bool:
    return bool(token) and all(char in _DIGITLIKE for char in token)


def _parse_token(token: str):
    has_digit = False
    has_sep = False
    for char in token:
        if char.isdigit():
            has_digit = True
        elif char in ",. ":
            has_sep = True
        elif char not in "OoIlSB":
            return None
    # A pure letter token is a word ("BOSS"), even if every letter is confusable.
    if not has_digit and not has_sep:
        return None
    groups = _groups(token.translate(_OCR))
    if groups is None:
        return None
    digits = "".join(groups)
    value = int(digits)
    if value < _MIN_MASS or value > _MAX_MASS:
        return None
    return digits, value


def _groups(text: str):
    if text.isdigit():
        if 4 <= len(text) <= 5:
            return [text]
        return None
    groups = []
    current = []
    separated = False
    for char in text:
        if char in ",. ":
            if separated or not current:
                return None
            groups.append("".join(current))
            current = []
            separated = True
            continue
        if not char.isdigit():
            return None
        current.append(char)
        separated = False
    if separated or not current:
        return None
    groups.append("".join(current))
    if len(groups) < 2 or not 1 <= len(groups[0]) <= 3:
        return None
    for group in groups[1:]:
        if len(group) != 3:
            return None
    return groups


def _num(word, key):
    value = word.get(key, 0)
    if value is None:
        return 0
    return value


def _overlaps(x, y, w, h, exclude):
    for rect in exclude:
        rx, ry, rw, rh = rect
        if x < rx + rw and rx < x + w and y < ry + rh and ry < y + h:
            return True
    return False
