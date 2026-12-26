"""Java CCN inventory. Requires Lizard 1.26.2; first-party android-build/src."""
from pathlib import Path
import json
import sys
import lizard

def analyze(root):
    rows = []
    for source in sorted((root / "android-build/src").rglob("*.java")):
        counts = {}
        for fn in lizard.analyze_file(str(source)).function_list:
            owner = fn.long_name
            counts[owner] = counts.get(owner, 0) + 1
            if fn.cyclomatic_complexity > 15:
                rows.append(dict(file=source.relative_to(root).as_posix(),
                                 function=f"{owner} #{counts[owner]}",
                                 line=fn.start_line,
                                 loc=fn.end_line - fn.start_line + 1,
                                 nloc=fn.nloc,
                                 ccn=fn.cyclomatic_complexity))
    return rows

def main():
    root = Path(sys.argv[1] if len(sys.argv)>1 else ".").resolve()
    rows = analyze(root)
    if len(sys.argv)<3:
        print(json.dumps(rows, ensure_ascii=True, indent=2))
        return
    prior = json.loads(Path(sys.argv[2]).read_text(encoding="utf-8-sig"))
    limits = {(r["file"], r["function"]): r["ccn"] for r in prior}
    current = {(r["file"], r["function"]): r["ccn"] for r in rows}
    if len(limits)!=len(prior) or len(current)!=len(rows):
        raise SystemExit("Duplicate complexity identities")
    regressions = [r for r in rows if r["ccn"]>limits.get((r["file"],r["function"]),15)]
    if regressions:
        raise SystemExit("New/increased Java >15 CCN: "+json.dumps(regressions))
    if current != limits:
        raise SystemExit("Update Java debt inventory for resolved/reduced findings")
    print(f"Java: {len(rows)} outstanding methods >15; no new or worse findings. Promotion remains blocked.")
if __name__ == "__main__":
    main()
