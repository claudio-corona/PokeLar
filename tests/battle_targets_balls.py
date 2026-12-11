"""Focused targeting and capture tests on the isolated MariaDB fixture."""
import contextlib
from pathlib import Path
import subprocess as sp
import tempfile

from move_items_v5 import ROOT, PHP, run


def verify(sql, quote, sock, env, catalog):
    slugs = (
        "earthquake", "surf", "explosion", "discharge", "tackle", "flamethrower",
        "dark-pulse", "uproar", "thrash", "raging-fury", "outrage", "petal-dance",
        "coaching", "dragon-cheer", "howl", "aromatherapy", "life-dew", "wish", "pollen-puff",
    )
    for slug in slugs:
        row = catalog[slug]
        fields = dict(id=int(row["id"]), slug=slug, name_it=row["nome"], name_en=row["nome_en"],
                      category=row["categoria"], move_type=row["tipo"], power=row["potenza"],
                      target=row["bersaglio"], properties_text=row["proprieta"],
                      accuracy_formula=row["precisione_formula"], damage_formula=row["danno_formula"])
        sql("INSERT INTO moves ("+",".join(fields)+") VALUES ("+",".join(quote(v) for v in fields.values())+
            ") ON DUPLICATE KEY UPDATE "+",".join(key+"=VALUES("+key+")" for key in fields if key!="id"))
    sp.run([PHP, str(ROOT / "tests/battle_targets_balls.php"), str(sock)], env=env, check=True)


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="pokelar-items-") as directory, contextlib.ExitStack() as stack:
        run(Path(directory), stack, "all", verify)
