"""Install and resolve the 50 move profiles on socket-only MariaDB."""
import contextlib
import json
from pathlib import Path
import subprocess as sp
import tempfile

from move_items_v5 import ROOT, PHP, run


def verify(sql, quote, sock, env, index, total=50):
    package = ROOT / f"packages/mosse-v2-v3/{total}-mosse"
    records = json.loads((package / "01_profili.json").read_text())
    assert len(records) == len({row["slug"] for row in records}) == total
    ids = ",".join(str(row["id"]) for row in records)
    for row in records:
        catalog = index[row["slug"]]
        assert int(catalog["id"]) == row["id"] and catalog["gruppo"] == "Ordinaria"
        fields = dict(id=row["id"], slug=row["slug"], name_it=row["name"], name_en=catalog["nome_en"],
                      category=catalog["categoria"], move_type=catalog["tipo"], power=catalog["potenza"],
                      accuracy_formula=catalog["precisione_formula"], damage_formula=catalog["danno_formula"],
                      target=row["target"], reaction=catalog.get("reazione") or None,
                      accuracy_penalty=catalog.get("penalita_precisione") or None, properties_text=catalog["proprieta"],
                      move_group=catalog["gruppo"], effect_description=row["rule"])
        sql("INSERT INTO moves ("+",".join(fields)+") VALUES ("+",".join(quote(value) for value in fields.values())+")")
    fingerprint = "SELECT id,SHA2(mechanics_json,256),SHA2(effects_json,256) FROM moves"
    untouched = sql(f"{fingerprint} WHERE id NOT IN ({ids}) ORDER BY id")
    selection = f"{fingerprint} WHERE id IN ({ids}) ORDER BY id"
    before = sql(selection)
    seed = (package/"02_seed_SOLO_DOPO_CODEX.sql").read_text()
    apply = seed.replace(f"SET @applica_{total}=0", f"SET @applica_{total}=1")
    assert sql(seed).splitlines()[-1] == "0\t0" and sql(selection) == before
    for field in ("mechanics_json", "effects_json", "target", "slug"):
        first = records[0]["id"]
        invalid = "{}" if field.endswith("_json") else "conflitto"
        previous = records[0][field] if field in records[0] else None
        sql(f"UPDATE moves SET {field}={quote(invalid)} WHERE id={first}")
        conflict = sql(selection)
        assert sql(apply).splitlines()[-1] == "1\t0" and sql(selection) == conflict
        sql(f"UPDATE moves SET {field}={quote(previous)} WHERE id={first}")
    assert sql(apply).splitlines()[-1] == f"0\t{total}"
    after = sql(selection)
    assert sql(apply).splitlines()[-1] == "0\t0" and sql(selection) == after
    assert sql(f"{fingerprint} WHERE id NOT IN ({ids}) ORDER BY id") == untouched
    print(f"PASS {total} profiles, preview, atomic conflicts and idempotence on isolated MariaDB", flush=True)
    sp.run([PHP, str(ROOT/f"tests/moves_{total}.php"), str(sock)], env=env, check=True)


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="pokelar-items-") as directory, contextlib.ExitStack() as stack:
        run(Path(directory),stack,"all",verify)
