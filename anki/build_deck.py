"""Build english.apkg for AnkiDroid from awl.tsv and the listening page's vocab.

Run: python anki/build_deck.py   (needs: pip install genanki)
Note GUIDs come from the word itself, so re-importing an updated deck keeps review progress.
"""
import json
import re
from pathlib import Path

import genanki

HERE = Path(__file__).parent
ROOT = HERE.parent

MODEL = genanki.Model(
    1607392319,
    "English word (front: word)",
    fields=[{"name": "Word"}, {"name": "Meaning"}, {"name": "Example"}, {"name": "Source"}],
    templates=[{
        "name": "Word → 뜻",
        "qfmt": '<div class="w">{{Word}}</div>',
        "afmt": '{{FrontSide}}<hr id="answer"><div class="m">{{Meaning}}</div>'
                '<div class="ex">{{Example}}</div><div class="src">{{Source}}</div>',
    }],
    css=".card{font-family:sans-serif;text-align:center;font-size:20px}"
        ".w{font-size:30px;font-weight:700}.m{font-size:22px;margin:8px 0}"
        ".ex{color:#666;font-style:italic}.src{color:#999;font-size:14px;margin-top:10px}",
)

AWL = genanki.Deck(2059400110, "영어::AWL")
LISTEN = genanki.Deck(2059400111, "영어::듣기 단어")


def note(word, meaning, example, source, key=None):
    return genanki.Note(model=MODEL, fields=[word, meaning, example, source],
                        guid=genanki.guid_for("en-word", key or word))


counts = {}
for line in (HERE / "awl.tsv").read_text(encoding="utf-8").splitlines():
    if not line.strip() or line.startswith("#"):
        continue
    word, group, meaning, example = line.split("\t")
    counts[group] = counts.get(group, 0) + 1
    AWL.add_note(note(word, meaning, example, f"AWL 묶음 {group}"))

# Pull vocab arrays out of the listening page so the two never drift apart.
html = (ROOT / "index.html").read_text(encoding="utf-8")
for ep_title, block in re.findall(r'title: "([^"]+)".*?vocab: (\[.*?\n    \])', html, re.S):
    for word, meaning, example, _t in json.loads(block):
        LISTEN.add_note(note(word, meaning, example, f"듣기: {ep_title}", key=f"listen|{ep_title}|{word}"))

# Listening cards stay out of the package until 광진 settles which videos to keep.
genanki.Package([AWL]).write_to_file(HERE / "english.apkg")
print("AWL per group:", counts, "| listening notes (not packaged):", len(LISTEN.notes))
