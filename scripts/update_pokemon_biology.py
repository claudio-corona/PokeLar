#!/usr/bin/env python3
"""Fill missing Pokédex biology in an existing MariaDB catalog from PokeAPI's source data."""

import argparse
import csv
import io
import json
import re
import subprocess
import sys
import tempfile
from collections import defaultdict
from pathlib import Path
from urllib.request import urlopen

POKEAPI_REVISION = "de6760be38b60a3024f1d9054330ff265f0dc619"
CRIES_REVISION = "b3a9044bb839b5e3152aaa536c7b463a0fcf0140"
CSV_SOURCE = f"https://raw.githubusercontent.com/PokeAPI/pokeapi/{POKEAPI_REVISION}/data/v2/csv"
CRY_SOURCE = f"https://raw.githubusercontent.com/PokeAPI/cries/{CRIES_REVISION}/cries/pokemon"
ITALIAN = "8"


def csv_rows(name):
    with urlopen(f"{CSV_SOURCE}/{name}.csv", timeout=45) as response:
        return list(csv.DictReader(io.TextIOWrapper(response, encoding="utf-8")))


def cries():
    # Read the published asset index once so absent cries never produce broken URLs.
    with tempfile.TemporaryDirectory(prefix="pokelar-cries-") as path:
        def git(*args):
            return subprocess.check_output(["git", "-C", path, *args], text=True)
        git("init", "-q")
        git("fetch", "-q", "--depth=1", "--filter=blob:none", "https://github.com/PokeAPI/cries.git", CRIES_REVISION)
        names = git("ls-tree", "-r", "--name-only", "FETCH_HEAD", "cries/pokemon").splitlines()
    urls = {}
    for name in sorted(names, reverse=True):  # 'legacy' comes before 'latest' in this order.
        match = re.fullmatch(r"cries/pokemon/(latest|legacy)/(\d+)\.ogg", name)
        if match:
            directory, pokemon_id = match.groups()
            if directory == "latest" or pokemon_id not in urls:
                urls[pokemon_id] = f"{CRY_SOURCE}/{directory}/{pokemon_id}.ogg"
    return urls


def normalize_form(value):
    variants = {
        "alolan": "alola", "galarian": "galar", "hisuian": "hisui", "paldean": "paldea",
        "gigantamax": "gmax",
    }
    return "-".join(variants.get(part, part) for part in re.findall(r"[a-z0-9]+", (value or "").lower()))


FORM_ALIASES = {
    "farfetch-d-galar": "farfetchd-galar",
    "castform-rain": "castform-rainy", "castform-snow": "castform-snowy", "castform-sun": "castform-sunny",
    "cherrim-sunny": "cherrim-sunshine", "darmanitan-galar": "darmanitan-galar-standard",
    "floette-eternal-flower": "floette-eternal", "floette-mega-eternal-flower": "floette-mega",
    "zygarde-100": "zygarde-complete", "zygarde-mega-100": "zygarde-mega", "oricorio-pa-u": "oricorio-pau",
    "necrozma-dawn-wings": "necrozma-dawn", "necrozma-dusk-mane": "necrozma-dusk",
    "magearna-original-color": "magearna-original", "magearna-mega-original": "magearna-original-mega",
    "eiscue-no-ice": "eiscue-noice", "calyrex-ice-rider": "calyrex-ice", "calyrex-shadow-rider": "calyrex-shadow",
    **{f"tauros-paldea-{name}": f"tauros-paldea-{name}-breed" for name in ("aqua", "blaze", "combat")},
    **{f"minior-{color}-core": f"minior-{color}" for color in ("red", "orange", "yellow", "green", "blue", "indigo", "violet")},
    **{f"squawkabilly-{color}": f"squawkabilly-{color}-plumage" for color in ("blue", "yellow", "white")},
    **{f"tatsugiri-mega-{kind}": f"tatsugiri-{kind}-mega" for kind in ("curly", "droopy", "stretchy")},
    **{f"ogerpon-{mask}": f"ogerpon-{mask}-mask" for mask in ("cornerstone", "hearthflame", "wellspring")},
}


def official_variety(row, varieties, forms):
    key = normalize_form(row["form"])
    if not key:
        return next((entry for entry in varieties if entry["is_default"] == "1"), None)
    key = FORM_ALIASES.get(key, key)
    candidates = {entry["id"]: entry for entry in varieties if normalize_form(entry["identifier"]) == key}
    if not candidates and key in forms:
        candidates = {entry["id"]: entry for entry in varieties if entry["id"] in forms[key]}
    return next(iter(candidates.values())) if len(candidates) == 1 else None


def sql_text(value):
    return "NULL" if not value else f"CONVERT(0x{str(value).encode('utf-8').hex()} USING utf8mb4)"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--defaults-file", help="File di configurazione client MariaDB con le credenziali")
    parser.add_argument("--database", required=True)
    parser.add_argument("--client", default="mariadb", help="Percorso dell'eseguibile mariadb")
    parser.add_argument("--sql-output", type=Path, help="Scrive l'aggiornamento SQL senza eseguirlo")
    args = parser.parse_args()
    client = [args.client]
    if args.defaults_file:
        client += [f"--defaults-extra-file={args.defaults_file}"]
    client += ["--default-character-set=utf8mb4", "--batch", "--raw", "--skip-column-names", args.database]
    result = subprocess.check_output(client, input="""
        SELECT JSON_OBJECT('id', id, 'dex', dex_number, 'form', catalog_form_key)
        FROM pokemon_species WHERE is_custom = 0 ORDER BY id;
    """, text=True)
    existing = [json.loads(line) for line in result.splitlines()]
    names = {r["pokemon_species_id"]: r["genus"] for r in csv_rows("pokemon_species_names") if r["local_language_id"] == ITALIAN}
    versions = {r["id"]: r["identifier"] for r in csv_rows("versions")}
    descriptions = {}
    for row in csv_rows("pokemon_species_flavor_text"):
        if row["language_id"] == ITALIAN:
            key = row["species_id"]
            version = int(row["version_id"])
            # Retain the most recent version with an actual Italian text.
            if row["flavor_text"].strip() and (key not in descriptions or descriptions[key][0] < version):
                descriptions[key] = version, " ".join(row["flavor_text"].split())
    varieties = defaultdict(list)
    for row in csv_rows("pokemon"):
        varieties[row["species_id"]].append(row)
    forms = defaultdict(set)
    for row in csv_rows("pokemon_forms"):
        forms[normalize_form(row["identifier"])].add(row["pokemon_id"])
    sounds = cries()
    updates = ["START TRANSACTION;"]
    unmapped = []
    match_count = species_only_count = description_count = cry_count = 0
    for row in existing:
        dex = re.fullmatch(r"#?(\d+)", row["dex"])
        species_id = str(int(dex[1])) if dex else ""
        pokemon = official_variety(row, varieties[species_id], forms)
        if not varieties[species_id] or row["form"] == "rotom-dex":
            unmapped.append(f"{row['dex']} {row['form']}".rstrip())
            continue
        if pokemon:
            match_count += 1
        else:
            species_only_count += 1
            unmapped.append(f"{row['dex']} {row['form']}".rstrip())
        flavor = descriptions.get(species_id)
        source = f"PokeAPI · {versions[str(flavor[0])]}" if flavor else None
        if source and row["form"]:
            source += " · specie"
        cry = sounds.get(pokemon["id"]) if pokemon else None
        description_count += bool(flavor)
        cry_count += bool(cry)
        height = int(pokemon["height"]) if pokemon else 0
        weight = int(pokemon["weight"]) if pokemon else 0
        updates.append(
            "UPDATE pokemon_species SET "
            f"category_it = COALESCE(NULLIF(category_it, ''), {sql_text(names.get(species_id))}), "
            f"pokedex_description_source = CASE WHEN NULLIF(pokedex_description_it, '') IS NULL THEN {sql_text(source)} ELSE pokedex_description_source END, "
            f"pokedex_description_it = COALESCE(NULLIF(pokedex_description_it, ''), {sql_text(flavor[1] if flavor else None)}), "
            f"height_m = COALESCE(NULLIF(height_m, 0), {height / 10 if height > 0 else 'NULL'}), "
            f"weight_kg = COALESCE(NULLIF(weight_kg, 0), {weight / 10 if weight > 0 else 'NULL'}), "
            f"cry_url = COALESCE(NULLIF(cry_url, ''), {sql_text(cry)}), "
            f"pokeapi_pokemon_id = COALESCE(pokeapi_pokemon_id, {int(pokemon['id']) if pokemon else 'NULL'}) "
            f"WHERE id = {int(row['id'])} AND BINARY dex_number = BINARY {sql_text(row['dex'])} "
            f"AND BINARY catalog_form_key = BINARY COALESCE({sql_text(row['form'])}, '') AND is_custom = 0;"
        )
    updates.append("COMMIT;")
    sql = "\n".join(updates) + "\n"
    if args.sql_output:
        args.sql_output.write_text(sql, encoding="utf-8")
    else:
        subprocess.run(client, input=sql, text=True, check=True)
    print(f"Forme riconosciute: {match_count}/{len(existing)} · solo dati di specie: {species_only_count} · testi italiani: {description_count} · versi: {cry_count}", file=sys.stderr)
    if unmapped:
        print("Da verificare: " + ", ".join(unmapped), file=sys.stderr)


if __name__ == "__main__":
    main()
