"""Gathers the raw results into compact files: python3 collect.py <outDir> (writes results/)."""

import glob
import json
import pathlib
import sys

out = pathlib.Path(sys.argv[1])
here = pathlib.Path(__file__).parent / "results"
# folder/pattern as analyze.py reads them, so `python3 analyze.py results` rebuilds the tables.
FILES = {
    "main/all.jsonl": "main/*.jsonl",
    "main/robust.out": "main/robust*.out",
    "long/all.jsonl": "long/*.jsonl",
    "bounds/all.jsonl": "bounds/*.jsonl",
    "exact/all.jsonl": "exact/*.jsonl",
    "gap.out": "gap.out",
    "ablate/all.out": "ablate/*.out",
    "timing/all.out": "timing/*.out",
    "pkg/all.jsonl": "pkg/*.jsonl",
    "loop/all.out": "loop/*.out",
    "calibrate.out": "calibrate.out",
    "browser.out": "browser.out",
}

for target, pattern in FILES.items():
    lines = []
    for name in sorted(glob.glob(str(out / pattern))):
        for line in open(name):
            if not line.startswith("{"):
                continue
            row = json.loads(line)
            # Strip lists are large and can be regenerated.
            row.pop("strips", None) if isinstance(row.get("strips"), list) else None
            lines.append(json.dumps({k: round(v, 10) if isinstance(v, float) else v for k, v in row.items()}))
    if lines:
        path = here / target
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text("\n".join(lines) + "\n")
