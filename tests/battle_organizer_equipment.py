"""Focused held-equipment acceptance on socket-only MariaDB."""
import contextlib
from pathlib import Path
import subprocess
import tempfile

from move_items_v5 import ROOT, PHP, run


def verify(sql, quote, sock, env, catalog):
    subprocess.run(
        [PHP, str(ROOT / "tests/battle_organizer_equipment.php"), str(sock)],
        env=env, check=True,
    )


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="pokelar-items-") as directory, contextlib.ExitStack() as stack:
        run(Path(directory), stack, "all", verify)
