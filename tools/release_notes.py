"""Release notes of one version, cut out of CHANGELOG.md.

    python tools/release_notes.py            check the current version
    python tools/release_notes.py v1.2.0     also print its notes

Fails when the version has no section, a language is missing or a word is there
that release notes must not contain.
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FORBIDDEN = re.compile(r"claude|anthropic|chatgpt|openai|copilot|co-authored|generated (by|with)|wygenerowan|redzikowski|blacksingularities|@\w", re.I)

sys.stdout.reconfigure(encoding="utf-8")
version = (ROOT / "VERSION").read_text().strip()
if len(sys.argv) > 1 and sys.argv[1].removeprefix("v") != version:
    sys.exit(f"Tag {sys.argv[1]} does not match VERSION {version}")
text = (ROOT / "CHANGELOG.md").read_text(encoding="utf-8")
found = re.search(rf"^## {re.escape(version)}\b[^\n]*\n(.*?)(?=^## |\Z)", text, re.S | re.M)
if not found:
    sys.exit(f"CHANGELOG.md has no section for {version}")
for heading in ("### English", "### Polski"):
    if heading not in found[1]:
        sys.exit(f"The section for {version} has no „{heading}”")
if bad := FORBIDDEN.search(text):
    sys.exit(f"CHANGELOG.md must not contain „{bad[0]}”")
if len(sys.argv) > 1:
    print(found[1].strip())
