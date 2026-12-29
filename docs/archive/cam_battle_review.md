# CAM battle review — RES-01 (candidate, no deployment)

> Archivio storico. Per il lavoro corrente consultare [STATUS](../../STATUS.md). Le procedure qui riportate non sono istruzioni operative.
Separate review branch while R04 progresses; preserve the existing engine and rule semantics.
- Entry hooks: Commander, inheritance, Symbiosis, fusion option reads scoped with canonical roster checks.
- Automatic Wimp Out / Emergency Exit: scoped card/party lookup, validated replacement before mutation, existing official lineup validator, scoped fury closeout.
- Form changes: scoped card lookup, shared HP write, school HP adjustment, persistent profile writes and round callbacks. Restoration that also resets status/HP/Will remains explicitly blocked for CAM; Mega, final form cleanup and transformations still need conversion.
- Synthetic rollback fixture covers cross-campaign rejection, stale ownership, replay, wild replacement, ordinary Morpeko form cycles, and unsupported restoration.
- Public lifecycle/submit/resolve/projection remain gated. No claim that Pokémon battles can start. Do not remove the guards until the complete scoped lifecycle and public HTTP tests pass.
- Existing R03 presence integration is not yet attached to automatic ability replacement; handle structured exit/entry events before activating. Preserve no invented physical positions.
- No production data, migrations, deployment or merge. Tests need execution on a disposable MariaDB environment.

## Follow-up
- The shared submit adapter routes the three already converted lineup requests (deploy, withdraw, switch); owner and root checked before mutation. The existing resolver receives scope and Master-only authority. Ordinary moves, damage stages and other actions are still fail-closed. No public activation or new game mode.
- Pending lineup projections are limited to Master or owning player and allowed fields; live own cards use the scoped battle card rather than raw saved JSON. Effects, tactical previews and general journal still need conversion.
- Existing round callback for Yawn is scoped and validates canonical delayed records; general added-condition effects remain gated. Selected Master ability choices use the same validated choices and scoped helpers. Unsupported choices still fail closed.
- Prior CI 48361083137: frontend and isolated DB/restore suite passed; browser failed in R04 module fixture (unexpected /api/trainers/me/modules). Align review branch to R04.7, no change to the active branch. New tests require fresh CI. 

## Scoped accuracy and damage (candidate)
The existing precision and damage calculators receive campaign scope, including live cards, ability stats, held bonuses and multi-target defense ordering. Deferred stages verify the battle root, active roster and learned move identity. Special state-mutating exchanges and unconverted actions remain gated. Synthetic pending-record fixture tests early damage, duplicate rolls and unchanged HP. No public activation or claim that resolution is complete.

## Scoped move submission (candidate)
The shared submit function internally accepts learned moves and standard defensive requests, verifies ownership and roster, and uses scoped target selection and combat cards. Unsupported charge-start mutations, item/module and maneuver actions are still explicitly denied. The regression fixture now exercises actual submit rather than constructing a pending record. Resolution and public activation remain separate.

## First complete ordinary hit (candidate)
The existing shared resolver now has an internal, fail-closed certification slice for the Tackle / no-held-equipment / Pressure-only scenario and its evade response. It validates the learned move, roster and advanced state domains, then executes the original resolution code with scoped reads and HP writes. Tests add real staged damage application, forged direct damage rejection and replay rejection. This is deliberately not a public game mode and not certification of every move, ability, item, form, effect or the public lifecycle. Expand the converted handlers and remove the narrow internal guard only with additional evidence.

## Expanded ordinary hit and defensive coverage (candidate)
The internal certification slice includes ten catalogued ordinary attacks with basic added condition/stat profiles and the three standard defensive responses. Counter-moves are revalidated against the defender's learned moves and existing category/scope checks. Added profiles share the original opportunity dice, status writer and stat handler. New regression fixtures exercise successful evade, both clashes, burn and defense decrease; no public lifecycle change or claim of all-move support. CI 48368141052 passed all 15 jobs before this change.

## Private API integration candidate
Previous CI 48371670315 passed all 15 jobs. Version 2 persists a fail-closed scoped state contract for the currently certified ordinary Pokemon roster. Existing private CAM preview routes now attempt start/submit/roll/resolve/round/pause/end/close_scene using the shared engine, with role/ownership guards and a deliberately redacted pending projection. The new HTTP fixture exercises real PG/Master requests, cross-campaign rejection and duplicate resolution. Unsupported ability, held, form, move and action domains remain closed. No production activation; full RES-01 not certified.
