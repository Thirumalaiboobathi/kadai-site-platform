"""Nova Pro sometimes leaks <thinking>...</thinking> into its answer. Nothing with these tags may reach the owner."""
import re

_BLOCK = re.compile(r"<\s*thinking\s*>.*?<\s*/\s*thinking\s*>", re.I | re.S)
_OPEN_TAIL = re.compile(r"<\s*thinking\s*>.*\Z", re.I | re.S)      # unclosed block: drop to the end
_STRAY = re.compile(r"<\s*/?\s*(thinking|response|answer)\s*>", re.I)


def strip_thinking(text) -> str:
    if not text:
        return ""
    t = _BLOCK.sub("", str(text))
    t = _OPEN_TAIL.sub("", t)
    t = _STRAY.sub("", t)
    return re.sub(r"\n{3,}", "\n\n", t).strip()
