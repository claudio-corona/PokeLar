# R03 — L0/L1 handoff (runtime branch)

> Archivio storico. Per il lavoro corrente consultare [STATUS](../../STATUS.md). Le procedure qui riportate non sono istruzioni operative.

Basis: docs/implementation-plans, docs/luoghi/ROADMAP.md, DATABASE.md, DECISIONI_G.md and prototypes/sql/01–03. Adapted from the candidates, not a second location or inventory engine.

## L0 audit at be860a4
- Existing locations and location_loot are the canonical roots; CAM scopes locations, trainers, Pokémon and documents directly, loot derives scope via location, items/media have mixed scope. Use existing auth/context; new rows must carry campaign_id. Existing legacy location CRUD, media references, MAP/CAMERA and deletion/loot consumers need cutover review. No new HTTP route mounted here.
- R02 CI 48164598238: frontend/browser/backup and 11/12 backend suites passed; battle_ability_selection failed its no-INET trace (DNS to local resolver 127.0.0.53). Do not relax the network isolation assertion. No real DB inspection or visual approval.
- R00 player loot remains denied. Entity D04/D05 and Distribution H2 are integration contracts, not implementations. Existing legacy deletion cascade and purge must be addressed before activation. P0: protected map pixels and all legacy original-media routes, not merely UI ACL.

## L1 staged installation
Only on isolated DB or authorized maintenance **after CAM finalization**, with verified restorable backup, all writers stopped and no encounters open. This is intentionally a post-CAM migration in a subdirectory, not the pre-CAM upgrade glob, not the HTTP auto-migrator. Call `pokelar_locations_install($pdo,true)` then `pokelar_locations_backfill($pdo,true)` from an authorized offline CLI using the existing private connection. DDL has implicit commits; restore backup on failure. Backfill is transactional and idempotent. Validate schema columns and scoped links before exposing any feature. No credentials in scripts or logs.
- New tables maps, areas, POIs, links, positions, individual visibility, action requests and runtime; existing location and loot rows extended. G1/G2 veto separate from identity memory/mask.
- Composite FK scope for local references. Maps may represent a parent and positions may belong to a child on that map; ancestry/geometry and cycles must be validated in L2/L5. Item scope (official or local) and media type/path are service checks; no cross-campaign asset FK for global assets, legacy unverified images remain hidden. Loot association uses location/POI composite key; collect requests must carry server-resolved target location. No entity_id duplicated.
- No positions invented; one hidden map per nonempty legacy URL, no download, no legacy URL rewrite, no stock change. Runtime defaults locked. Existing rows, descriptions, collected objects and identity remain untouched.
- Tests use both isolated finalized CAM fresh and restored databases, never production. Acceptance: schema rerun, backfill rerun, unchanged legacy projections, cross-campaign references rejected, invalid coordinate/subject/ACL/loot constraints, no invented positions. More detailed schema signature checks, actual snapshot and restore of R03 data, concurrent transactions, L2–L8 and real DB inventory remain open. No feature or release gate changed.

Next: L2 archive editor and validated media, L3 redaction and legacy MAP/CAMERA closure before exposing any player route.
