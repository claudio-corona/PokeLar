"""Verify the additional batches together on the existing MariaDB fixture."""
import contextlib
from pathlib import Path
import tempfile

from move_items_v5 import run
from moves_50 import verify as verify_catalog


def verify(sql, quote, sock, env, index):
    verify_catalog(sql, quote, sock, env, index)
    sql("DELETE FROM battle_events; DELETE FROM battle_encounters; DELETE FROM trainer_pokemon; DELETE FROM trainers;")
    verify_catalog(sql, quote, sock, env, index, total=100)


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="pokelar-items-") as directory, contextlib.ExitStack() as stack:
        run(Path(directory),stack,"all",verify)
