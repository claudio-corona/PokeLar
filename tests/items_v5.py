"""Strumenti v5 on a fresh socket-only MariaDB."""
import contextlib
import json
import os
from pathlib import Path
import signal
import subprocess as sp
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]
DB = "pokelar_item_test"


def run(tmp, stack):
    data = tmp / "data"
    sock = tmp / "maria.sock"
    log = stack.enter_context((tmp / "maria.log").open("w+"))
    env = {key: os.environ[key] for key in ("PATH", "LD_LIBRARY_PATH") if key in os.environ}
    base = ["--basedir=" + os.environ["TEST_MARIA_BASE"]] if "TEST_MARIA_BASE" in os.environ else []
    sp.run(["mariadb-install-db", "--no-defaults", *base, "--datadir=" + str(data),
            "--auth-root-authentication-method=normal", "--skip-test-db"],
           env=env, check=True, stdout=log, stderr=log)
    server = sp.Popen(["mariadbd", "--no-defaults", *base, "--datadir=" + str(data),
                       "--socket=" + str(sock), "--skip-networking", "--pid-file=" + str(tmp / "db.pid")],
                      env=env, stdout=log, stderr=log, start_new_session=True)

    def stop():
        if server.poll() is None:
            os.killpg(server.pid, signal.SIGTERM)
            server.wait(timeout=15)

    stack.callback(stop)
    client = ["mariadb", "--no-defaults", "--protocol=SOCKET", "--socket=" + str(sock), "-uroot", "-NB"]
    for _ in range(200):
        if sock.exists() and sp.run([*client, "-e", "SELECT 1"], env=env, capture_output=True).returncode == 0:
            break
        if server.poll() is not None:
            break
        time.sleep(.05)
    else:
        raise RuntimeError("MariaDB socket did not start")
    if server.poll() is not None:
        log.seek(0)
        raise RuntimeError(log.read())
    sp.run([*client, "-e", "CREATE DATABASE " + DB + " CHARACTER SET utf8mb4"], env=env, check=True)
    migrations = sorted((ROOT / "database/migrations").glob("20*.sql"))
    for path in [ROOT / "database/schema.sql", ROOT / "database/01_upgrade_database.sql",
                 *[p for p in migrations if p.name != "2026_12_02_item_use_data.sql"],
                 ROOT / "database/02_item_effects_upgrade.sql", ROOT / "database/migrations/items_v2/00_schema.sql"]:
        sp.run([*client, DB], input=path.read_text(), text=True, env=env, check=True, stdout=log)
    profiles = json.loads((ROOT / "tests/fixtures/items_v5.json").read_text())
    assert len(profiles) == 6
    sp.run([os.environ.get("TEST_PHP", "php"), str(ROOT / "tests/items_v5.php"), str(sock)], env=env, check=True)


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="pokelar-items-") as directory, contextlib.ExitStack() as stack:
        run(Path(directory), stack)
