"""Original Pokemon training workflow on an isolated database."""
import contextlib
from pathlib import Path
import subprocess
import tempfile
from move_items_v5 import ROOT, PHP, run

def verify(sql, quote, sock, env, catalog):
    subprocess.run([PHP,str(ROOT/'tests/pokemon_training_menu.php'),str(sock)],env=env,check=True)

if __name__=='__main__':
    with tempfile.TemporaryDirectory(prefix='pokelar-items-') as directory,contextlib.ExitStack() as stack:
        run(Path(directory),stack,'all',verify)
