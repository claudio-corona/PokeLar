"""Verify the V6 seed and battle flows on socket-only MariaDB."""
import contextlib
import json
from pathlib import Path
import subprocess as sp
import tempfile

from move_items_v5 import ROOT, PHP, run


def verify(sql, quote, sock, env, index):
    package = ROOT / "packages/mosse-v2-v3/v6"
    manifest = json.loads((package / "01_manifest_mosse.json").read_text())["records"]
    runtime = json.loads((package / "04_profili_runtime.json").read_text())
    assert len(manifest) == 45 and len(runtime) == 38
    assert {row["slug"] for row in manifest[7:]} == {row["slug"] for row in runtime}
    ids = ",".join(str(row["id"]) for row in runtime)
    for row in manifest:
        catalog = index[row["slug"]]
        values = dict(id=row["id"], slug=row["slug"], name_it=row["name_it"], name_en=row["name_en"],
                      category=catalog["categoria"], move_type=catalog["tipo"], power=catalog["potenza"],
                      accuracy_formula=catalog["precisione_formula"], damage_formula=catalog["danno_formula"],
                      target=catalog["bersaglio"] if "bersaglio" in catalog else catalog["target"],
                      reaction=catalog.get("reazione") or None, properties_text=catalog.get("proprieta") or "",
                      move_group=catalog["gruppo"],effect_description=catalog["effetto"])
        sql("INSERT INTO moves("+",".join(values)+") VALUES ("+",".join(quote(value) for value in values.values())+")")
    before = sql(f"SELECT id,mechanics_json,effects_json FROM moves WHERE id NOT IN ({ids}) ORDER BY id")
    schema=(package / "01_schema_SOLO_DOPO_CODEX.sql").read_text()
    sql(schema)
    sql(schema)
    seed=(package / "02_seed_SOLO_DOPO_CODEX.sql").read_text()
    sql(seed)
    assert sql(f"SELECT COUNT(*) FROM moves WHERE id IN ({ids}) AND mechanics_json IS NOT NULL")=="0"
    apply=seed.replace("SET @applica_v6=0","SET @applica_v6=1")
    sql(f"UPDATE moves SET mechanics_json='{{}}' WHERE id={runtime[0]['id']}")
    sql(apply)
    assert sql(f"SELECT mechanics_json FROM moves WHERE id={runtime[0]['id']}")=="{}"
    assert sql(f"SELECT COUNT(*) FROM moves WHERE id IN ({ids}) AND mechanics_json IS NOT NULL")=="1"
    sql(f"UPDATE moves SET mechanics_json=NULL WHERE id={runtime[0]['id']}")
    sql(apply)
    fingerprint=f"SELECT id,mechanics_json,effects_json FROM moves WHERE id IN ({ids}) ORDER BY id"
    after=sql(fingerprint)
    assert len(after.splitlines())==38
    sql(apply)
    assert after==sql(fingerprint)
    assert before==sql(f"SELECT id,mechanics_json,effects_json FROM moves WHERE id NOT IN ({ids}) ORDER BY id")
    print("PASS MariaDB V6 preview, schema, profile guard, idempotence and prior profiles",flush=True)
    sp.run([PHP,str(ROOT / "tests/moves_v6.php"),str(sock)],env=env,check=True)


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="pokelar-items-") as directory, contextlib.ExitStack() as stack:
        run(Path(directory),stack,"all",verify)
