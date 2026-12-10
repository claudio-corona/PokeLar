"""Validatore statico isolato: solo JSON generici nella stessa cartella.
Non apre connessioni, non usa dump e non esegue SQL. Eseguire con Python 3.
"""
import json
from pathlib import Path
from collections import Counter

root = Path(__file__).resolve().parent
def read(name):
    return json.loads((root / name).read_text(encoding="utf-8"))

items = read("CATALOGO_RIFERIMENTI.json")["items"]
recipes = read("RICETTE.json")["recipes"]
forage = read("FORAGING_TABLES.json")
stations = read("POSTAZIONI.json")
catalog = {x["slug"]: x for x in items}
assert len(items) == len(catalog) == 147
assert sum(x["item_id"] is None for x in items) == 15
assert len(recipes) == len({r["recipe_id"] for r in recipes}) == 126

def ref(x, qty=True):
    expected = catalog[x["slug"]]
    if "item_id" in x:
        assert x["item_id"] == expected["item_id"]
    if "name" in x:
        assert x["name"] == expected["name"]
    if qty:
        assert type(x["quantity"]) is int and x["quantity"] > 0

levels = {s["key"] for s in stations["specializations"]}
counts = Counter()
for r in recipes:
    ref(r["main_item"], False)
    assert r["station"]["specialization"] in levels
    assert 0 <= r["station"]["min_level"] <= 3
    assert 1 <= r["time_ut"] <= 8 and 1 <= r["difficulty"] <= 5
    counts[f'{r["station"]["specialization"]}:{r["station"]["min_level"]}'] += 1
    for i in r["ingredients"]:
        if "group" in i:
            a = i["allowed_items"]
            assert a and len(a) == len({x["slug"] for x in a})
            assert type(i["quantity"]) is int and i["quantity"] > 0
            assert not i["distinct_items"] or i["quantity"] <= len(a)
            for x in a:
                ref(x, False)
        else:
            ref(i)
    thresholds = [o["min_successes"] for o in r["outcomes"]]
    assert thresholds == sorted(set(thresholds)) and thresholds[0] == 0
    assert r["outcomes"][0]["outputs"] == []
    for o in r["outcomes"]:
        for x in o["outputs"]:
            ref(x)
    for p in (r["consume_on_failure"], r["consume_on_critical_failure"]):
        if p["mode"] == "specified":
            for x in p["items"]:
                ref(x)
                assert x["quantity"] <= sum(i["quantity"] for i in r["ingredients"] if i.get("slug") == x["slug"])
assert dict(counts) == stations["recipe_counts"]
assert len(forage["profiles"]) == 13 and len(forage["biome_defaults"]) == 14
for group in forage["groups"].values():
    assert group and len(group) == len(set(group)) and set(group) <= catalog.keys()
slots = 0
for p in forage["profiles"].values():
    assert p["activity"] in forage["activity_rules"]
    assert set(p["tiers"]) == {str(t) for t in range(1, 7)}
    for rows in p["tiers"].values():
        assert [x["d10"] for x in rows] == list(range(1, 11))
        for x in rows:
            if "group" in x:
                assert forage["groups"][x["group"]]
                assert type(x["quantity"]) is int and x["quantity"] > 0
            else:
                ref(x)
            slots += 1
assert slots == 780
for d in forage["biome_defaults"].values():
    for a, p in d.items():
        assert forage["profiles"][p]["activity"] == a
pairs = 0
for r in (r for r in recipes if r["is_recycling"]):
    source = r["ingredients"][0]["slug"]
    makers = [m for m in recipes if not m["is_recycling"] and m["main_item"]["slug"] == source]
    pairs += bool(makers)
    for m in makers:
        for o in r["outcomes"]:
            for x in o["outputs"]:
                assert x["quantity"] <= sum(i["quantity"] for i in m["ingredients"] if i.get("slug") == x["slug"])
def fingerprint(x):
    h = 2166136261
    for c in json.dumps(x, ensure_ascii=False, sort_keys=True, separators=(",", ":")):
        h = ((h ^ ord(c)) * 16777619) & 0xffffffff
    return f"{h:08x}"
assert fingerprint(items) == "c10db7c7"
assert fingerprint(recipes) == "10351807"
assert fingerprint(forage["profiles"]) == "b9798b65"
# Additional v2.2 checks: no-roll, fixed food, healing, nuclei, rare filters.
by_id = {r["recipe_id"]: r for r in recipes}
retired = read("RICETTE.json")["retired_recipe_ids"]
assert {x["recipe_id"] for x in retired} == {"MED-008", "MED-009"}
assert not (set(by_id) & {"MED-008", "MED-009"})
assert by_id["MED-019"]["ingredients"][0]["slug"] == "radicenergia"
assert [(x["slug"], x["quantity"]) for x in by_id["MED-019"]["outcomes"][1]["outputs"]] == [("rimedio", 4)]
for rid in ("MED-020", "MED-021"):
    assert by_id[rid]["ingredients"][0]["slug"] == "reagenti-chimici"
blocked = set(forage["rare_policy"]["never_random_slugs"])
assert len(blocked) == 3 and blocked <= catalog.keys()
for i, suffix in enumerate(("standard", "avanzato", "superiore"), 1):
    nuc = "nucleo-di-cattura-" + suffix
    r = by_id[f"BAL-00{i}"]
    assert sum(x["quantity"] for x in r["ingredients"] if x.get("slug") == nuc) == 1
    r = by_id[f"RIC-00{i}"]
    assert r["master_review_required"]
    assert len(r["outcomes"]) == 2
    assert [(x["slug"], x["quantity"]) for x in r["outcomes"][1]["outputs"]] == [(nuc, 1)]
for r in recipes:
    p = r["roll_policy"]
    assert p["mode"] in ("automatic", "required", "situational")
    if p["mode"] != "required":
        assert any(o["min_successes"] == p["automatic_outcome_threshold"] and o["outputs"] for o in r["outcomes"])
    if r["recipe_id"].startswith("CUC-"):
        assert len(r["outcomes"]) == 2
        assert r["outcomes"][1]["min_successes"] == r["difficulty"]
assert not forage["rare_policy"]["default_enabled"]
for family in forage["rare_families"].values():
    assert set(family["slugs"]) <= catalog.keys()
    assert set(family["groups"]) <= forage["groups"].keys()
for group in forage["groups"].values():
    assert not (set(group) & blocked)
for p in forage["profiles"].values():
    for rows in p["tiers"].values():
        assert not any(x.get("slug") in blocked for x in rows)
def eligible(profile, tier, enabled):
    result = []
    rare = {s: k for k, f in forage["rare_families"].items() for s in f["slugs"]}
    for x in forage["profiles"][profile]["tiers"][str(tier)]:
        members = forage["groups"][x["group"]] if "group" in x else [x["slug"]]
        result.extend(s for s in members if s not in blocked and (s not in rare or rare[s] in enabled))
    return result
stones = set(forage["groups"]["evolution_stones"])
assert not (set(eligible("cave_extract", 6, [])) & stones)
assert set(eligible("cave_extract", 6, ["evolution_stones"])) & stones
print(f"OK: {len(recipes)} recipes; {len(items)} catalog refs; {slots} D10 slots; {pairs} direct recycling sources. Static only.")
