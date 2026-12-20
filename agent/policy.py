"""Path policy for the site-editing agent. Pure functions, no I/O, so it can be unit-tested.
Writes are allowed ONLY to content/** and theme/** with a conservative filename shape."""
import re

ALLOWED_PREFIXES = ("content/", "theme/")
ALLOWED_EXT = (".json", ".md", ".css", ".txt")
MAX_DEPTH = 4
MAX_BYTES = 100_000
_SEG = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]*$")  # no leading dot, no spaces, ASCII only


class PolicyError(Exception):
    """Raised when a request is blocked by policy. str(e) is safe to show to the owner."""


def check_path(path: str) -> str:
    """Return the validated path or raise PolicyError. Never normalizes: anything odd is rejected."""
    if not isinstance(path, str) or not path:
        raise PolicyError("blocked by policy: empty path")
    if any(ord(c) < 32 or ord(c) > 126 for c in path):
        raise PolicyError("blocked by policy: path has non-ASCII or control characters")
    if "\\" in path or "%" in path:
        raise PolicyError("blocked by policy: path has backslash or percent-encoding")
    if path.startswith("/") or path.endswith("/") or "//" in path:
        raise PolicyError("blocked by policy: path must be a relative file path")
    segs = path.split("/")
    if any(s in (".", "..") for s in segs):
        raise PolicyError("blocked by policy: path traversal is not allowed")
    if len(segs) > MAX_DEPTH:
        raise PolicyError("blocked by policy: path is too deep")
    if not path.startswith(ALLOWED_PREFIXES):
        raise PolicyError(f"blocked by policy: '{path}' is outside content/ and theme/")
    if not all(_SEG.match(s) for s in segs):
        raise PolicyError("blocked by policy: unsafe file name")
    if not path.lower().endswith(ALLOWED_EXT):
        raise PolicyError("blocked by policy: file type not allowed")
    return path


def check_content(text: str) -> str:
    if not isinstance(text, str):
        raise PolicyError("blocked by policy: content must be text")
    if len(text.encode("utf-8")) > MAX_BYTES:
        raise PolicyError("blocked by policy: file too large")
    return text


def check_readable(path: str) -> str:
    """Reads are limited to the same area so the model cannot pull config or secrets into its context."""
    return check_path(path)


PREVIEW_TEST_LABEL = "preview-test"


def blocking_change_branches(open_prs) -> list:
    """Branches of open pull requests that stop a new change: the agent's own (change/*), except test pull requests
    opened from the platform's preview environment (labelled preview-test). Those share the shop repo with
    production and must not block the real owner."""
    out = []
    for p in open_prs or []:
        ref = str(((p or {}).get("head") or {}).get("ref", ""))
        labels = {str(l.get("name", "")) for l in (p or {}).get("labels") or [] if isinstance(l, dict)}
        if ref.startswith("change/") and PREVIEW_TEST_LABEL not in labels:
            out.append(ref)
    return out
