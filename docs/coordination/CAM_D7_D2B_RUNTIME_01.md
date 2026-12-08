# CAM-D7-D2b — shared Battle Organizer command engine

Runtime work/r00-r01: 7756391a1d472ce7ea26f199e853421daa7fe7de, corrected 1785aa784bf067b9d3fa933ff990b3e380a248e2. No production migration/deploy.

## Shared engine and scope
Extracted existing command switch, post-command hooks and tactical participant/order helpers into pokelar_battle_execute_command, pokelar_battle_configure_participant and pokelar_battle_configure_order. Legacy retains existing wrapper, transaction, mechanics and persisted event contract. Scoped preview uses verified root, actor, membership, revision, receipt hash, audit and one transaction. Explicit scope on participant initiative reads, vitals/Will, scene exhaustion, closeout owner locks, busy check and timing cleanup. Draft Pokemon configuration supports presentation/initiative/order but not HP, status, focus or unconverted effects.

**Scope limit:** lifecycle only for trainer-only scenes, not Pokemon encounters. Shared executor accepts a restricted command set with verified trainer roster and state, no pending actions or unconverted nonempty effect/held/form maps. Active/paused/ended projection restricted to states created by the scoped lifecycle, not historical arbitrary JSON. Guard accepts neutral airLock=false/terrainSuppressed=false from standard hooks; no arbitrary flag/pointer allowance. This is a staged capability gate, not a game rule change. No normal combat action resolution or Mega enabled.

## Evidence
Prior D1 48067692206 10/10 success. D2a previous 48068641957 failed capture fixture category; changed to canonical ASCII poke-ball category. 48069869616 HTTP job 147489533313 logs D1 and D2a PASS (DEX level/grant/history, manual capture, local Poke Ball, open encounter guard). Same run D2b stopped at initial start with CAM_BATTLE_STATE_NOT_READY; neutral field flags fixed in 1785aa7. Final [CI 48070170629](https://github.com/claudio-corona/PokeLar/actions/runs/48070170629). Tests create real independent trainer-only scenes A/B via API, busy guard, turn/round, local Will/duplicate, pause/resume, deferred scene closeout/exhaustion, delete ACL. Consult final result; no claim of general Pokemon combat or all CI success.

## Remaining
D7-D must scope Pokemon entry and round hooks, card-derived settings and held/inventory paths, actions, damage/conditions, transformations/Mega, catch inside encounter, post-battle rewards and historical projections. Next meaningful milestone: Pokemon lifecycle with actual ability effects; retain explicit denial until audited. D7-E UI integration and CAM-E/F/G still open. COM-37/38 and R01 gate unchanged. No cutover.
