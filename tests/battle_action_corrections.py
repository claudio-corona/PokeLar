"""Focused maneuver, reaction and Fury cases on isolated MariaDB."""
import contextlib
import json
from pathlib import Path
import subprocess as sp
import tempfile

from move_items_v5 import ROOT, PHP, run


def verify(sql, quote, sock, env, catalog):
    bundle = ROOT / "packages/mosse-v2-v3/completamento/01_profili.json"
    furious = next(row["mechanics"] for row in json.loads(bundle.read_text()) if row["slug"] == "outrage")
    for slug in ("tackle", "quick-attack", "extreme-speed", "feint", "outrage"):
        move = catalog[slug]
        fields = dict(id=int(move["id"]), slug=slug, name_it=move["nome"], name_en=move["nome_en"],
                      category=move["categoria"], move_type=move["tipo"], power=move["potenza"],
                      target=move["bersaglio"], properties_text=move["proprieta"], reaction=move["reazione"] or None,
                      accuracy_formula=move["precisione_formula"], damage_formula=move["danno_formula"])
        if slug == "outrage":
            fields["mechanics_json"] = json.dumps(furious)
        names = ",".join(fields)
        values = ",".join(quote(value) for value in fields.values())
        updates = ",".join(key+"=VALUES("+key+")" for key in fields if key!="id")
        sql(f"INSERT INTO moves ({names}) VALUES ({values}) ON DUPLICATE KEY UPDATE {updates}")
    sp.run([PHP, str(ROOT / "tests/battle_action_corrections.php"), str(sock)], env=env, check=True)


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="pokelar-items-") as directory, contextlib.ExitStack() as stack:
        run(Path(directory), stack, "all", verify)
