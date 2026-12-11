"""Verify the closing move index, its seed, and runtime on socket-only MariaDB."""
import contextlib
import csv
import json
from pathlib import Path
import subprocess as sp
import tempfile

from move_items_v5 import ROOT, PHP, run


def verify(sql, quote, sock, env, catalog):
    package = ROOT / "packages/mosse-v2-v3/completamento"
    profiles = json.loads((package / "01_profili.json").read_text())
    with (package / "03_indice_844.csv").open() as stream:
        index = {entry["slug"]: entry for entry in csv.DictReader(stream, delimiter=";")}
    assert set(index) == {slug for slug, entry in catalog.items() if entry["gruppo"] == "Ordinaria"}
    current = {slug for slug, entry in index.items() if entry["fase"] == "Completamento"}
    assert len(index) == 844 and len(current) == 231
    assert {row["slug"] for row in profiles} == {slug for slug in current if index[slug]["classe"] != "regole_comuni"}
    assert len(profiles) == len({row["id"] for row in profiles})
    for row in profiles:
        move = catalog[row["slug"]]
        assert row["id"] == int(move["id"]) == int(index[row["slug"]]["id"])
        fields = dict(id=row["id"], slug=row["slug"], name_it=row["name"], name_en=move["nome_en"],
                      category=move["categoria"], move_type=move["tipo"], power=move["potenza"],
                      accuracy_formula=move["precisione_formula"], damage_formula=move["danno_formula"],
                      target=row["target"], reaction=move["reazione"] or None,
                      accuracy_penalty=move["penalita_precisione"] or None, properties_text=move["proprieta"],
                      move_group=move["gruppo"], effect_description=row["rule"])
        sql("INSERT INTO moves ("+",".join(fields)+") VALUES ("+",".join(quote(value) for value in fields.values())+")")
    seed = (package / "02_seed_SOLO_DOPO_CODEX.sql").read_text()
    apply = seed.replace("SET @applica_finale=0", "SET @applica_finale=1")
    ids = ",".join(str(row["id"]) for row in profiles)
    fingerprint = "SELECT id,slug,target,SHA2(mechanics_json,256),SHA2(effects_json,256) FROM moves"
    untouched = sql(f"{fingerprint} WHERE id NOT IN ({ids}) ORDER BY id")
    selection = f"{fingerprint} WHERE id IN ({ids}) ORDER BY id"
    before = sql(selection)
    assert sql(seed).splitlines()[-1] == "0\t0" and sql(selection) == before
    for field in ("mechanics_json", "effects_json", "target", "slug"):
        first = profiles[0]["id"]
        invalid = "{}" if field.endswith("_json") else "conflitto"
        previous = profiles[0].get(field)
        sql(f"UPDATE moves SET {field}={quote(invalid)} WHERE id={first}")
        conflict = sql(selection)
        assert sql(apply).splitlines()[-1] == "1\t0" and sql(selection) == conflict
        sql(f"UPDATE moves SET {field}={quote(previous)} WHERE id={first}")
    assert sql(apply).splitlines()[-1] == f"0\t{len(profiles)}"
    after = sql(selection)
    assert sql(apply).splitlines()[-1] == "0\t0" and sql(selection) == after
    assert sql(f"{fingerprint} WHERE id NOT IN ({ids}) ORDER BY id") == untouched
    print(f"PASS 844 index rows, {len(profiles)} profiles, preview, atomic conflicts and idempotence", flush=True)
    # Load verified catalogue values needed by the four scoped regression cases.
    for slug in ("sonic-boom", "dragon-rage", "flare-blitz", "heat-wave", "electro-shot", "temper-flare"):
        move = catalog[slug]
        fields = dict(id=int(move["id"]), slug=slug, name_it=move["nome"], name_en=move["nome_en"],
                      category=move["categoria"], move_type=move["tipo"], power=move["potenza"],
                      accuracy_formula=move["precisione_formula"], damage_formula=move["danno_formula"],
                      target=move["bersaglio"], properties_text=move["proprieta"])
        sql("INSERT INTO moves ("+",".join(fields)+") VALUES ("+",".join(quote(v) for v in fields.values())+
            ") ON DUPLICATE KEY UPDATE "+",".join(key+"=VALUES("+key+")" for key in fields if key != "id"))
    sp.run([PHP, str(ROOT / "tests/moves_closeout.php"), str(sock)], env=env, check=True)


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="pokelar-items-") as directory, contextlib.ExitStack() as stack:
        run(Path(directory), stack, "all", verify)
