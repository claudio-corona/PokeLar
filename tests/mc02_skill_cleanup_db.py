"""MC02 maintenance procedure on a disposable socket-only database."""
import contextlib
from pathlib import Path
import subprocess as sp
import tempfile
from move_items_v5 import ROOT, PHP, run

def verify(sql, quote, sock, env, catalog):
    sp.run([PHP, str(ROOT / 'tests/mc02_skill_cleanup_db.php'), str(sock)], env=env, check=True)
    sp.run([PHP, str(ROOT / 'tests/master_private_workspace_db.php'), str(sock)], env=env, check=True)

if __name__ == '__main__':
    with tempfile.TemporaryDirectory(prefix='pokelar-items-') as directory, contextlib.ExitStack() as stack:
        run(Path(directory), stack, 'all', verify)
