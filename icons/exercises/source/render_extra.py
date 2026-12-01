import sys, json, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from icons import svg
import extra
out = sys.argv[1]; os.makedirs(out, exist_ok=True)
rows = []
for slug, label, names, parts in extra.X:
    open(f"{out}/{slug}.svg", "w").write(svg(parts, label=label, standalone=True))
    rows.append([slug, label, names])
json.dump(rows, open(f"{out}/list.json", "w"))
print(len(rows))
