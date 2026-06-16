from typing import Optional, List, Union


_PREFIXES = ("./assets/images/", "assets/images/", "./assets\\images\\", "assets\\images\\")


def rewrite_path(raw: Optional[str]) -> Optional[str]:
    if not raw:
        return raw
    normalized = raw.replace("\\", "/")
    for prefix in _PREFIXES:
        prefix_norm = prefix.replace("\\", "/")
        if normalized.startswith(prefix_norm):
            rel = normalized[len(prefix_norm):]
            return f"/api/images/{rel}"
    return raw


def rewrite_paths(paths: List[Optional[str]]) -> List[Optional[str]]:
    return [rewrite_path(p) for p in paths]
