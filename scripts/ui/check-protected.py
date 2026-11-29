"""Check content changes, additions and removals against the pre-redesign inventory."""
from pathlib import Path
import hashlib
import json

root = Path(__file__).resolve().parents[2]
output = root / 'media/rsi-ui'
baseline = json.loads((output / 'protected-before.json').read_text())
patterns = ['assets/audio/**/*', 'assets/fighters/**/*', 'assets/game-data.json',
            'web/audio*.js', 'web/combat.js', 'web/weapons.js', 'web/ai.js', 'web/view.js',
            'web/fighter-material.js', 'web/choreography.js']
files = {p for g in patterns for p in root.glob(g) if p.is_file()}
current = {p.relative_to(root).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest() for p in files}
changed = sorted(k for k in baseline.keys() | current.keys() if baseline.get(k) != current.get(k))
result = {'before':len(baseline),'after':len(current),'changed':changed}
(output / 'checks/protected.json').write_text(json.dumps(result,indent=2)+'\n')
print(result)
if changed:
    raise SystemExit(1)
