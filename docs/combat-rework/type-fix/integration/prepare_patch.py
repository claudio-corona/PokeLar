#!/usr/bin/env python3
"""Read-only generator for the approved integration. No runtime edits; stdout is a unified patch."""
import argparse, difflib, json, pathlib, sys
HERE = pathlib.Path(__file__).resolve().parent
NEW = {
    'public/api/battle_log_details.php': HERE / 'battle_log_details.php',
    'src/components/battle/combatLogView.ts': HERE / 'combatLogView.ts',
    'src/components/battle/CombatDamageBreakdown.tsx': HERE.parent / 'ui/CombatDamageBreakdown.tsx',
    'src/components/TypeMatchupPicker.tsx': HERE.parent / 'ui/TypeMatchupPicker.tsx',
    'src/components/typeMatchupView.ts': HERE.parent / 'ui/typeMatchupView.ts',
}

def generate(root):
    edits = json.loads((HERE / 'edits.json').read_text())
    originals, updated = {}, {}
    for e in edits:
        name=e['path']; path=root/name
        if path.is_symlink() or not path.is_file(): raise ValueError(f'Missing or symlink: {name}')
        if name not in originals: originals[name]=updated[name]=path.read_bytes().decode('utf-8')
        if updated[name].count(e['old']) != 1: raise ValueError(f'Anchor missing/ambiguous: {name}: {e["old"][:80]}')
        updated[name]=updated[name].replace(e['old'],e['new'],1)
    for name,p in NEW.items():
        if (root/name).exists() or (root/name).is_symlink(): raise ValueError(f'Existing file: {name}; do not overwrite')
        updated[name]=p.read_bytes().decode('utf-8')
    chunks=[]
    for name, new in updated.items():
        old=originals.get(name,'')
        if (old and not old.endswith('\n')) or not new.endswith('\n'): raise ValueError(f'Nonstandard end of file: {name}')
        diff=''.join(difflib.unified_diff(old.splitlines(keepends=True),new.splitlines(keepends=True),fromfile='a/'+name if name in originals else '/dev/null',tofile='b/'+name,n=3))
        chunks.append(f'diff --git a/{name} b/{name}\n'+('' if name in originals else 'new file mode 100644\n')+diff)
    return ''.join(chunks)

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('checkout',type=pathlib.Path);args=p.parse_args()
    try: sys.stdout.write(generate(args.checkout.resolve()))
    except (OSError,ValueError) as e: sys.exit(str(e))
