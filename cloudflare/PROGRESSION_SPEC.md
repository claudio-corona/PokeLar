# PokeLar · Cloudflare Progression API — Implementation Spec

Status: SPECIFICATION ONLY (research artifact). No implementation code ships with this file; SQL/JSON snippets are sketches.
Source of truth reviewed line-by-line: `public/api/progression.php` (1156 lines), `public/api/pokemon_evolution.php` (454), `public/api/pokemon_mega.php` (253), `public/api/campaign_http.php` (dispatch 624–639), `src/components/ProgressionPanel.tsx` (790).
D1 targets: `cloudflare/*.ts` helpers and `cloudflare/migrations/*.sql` as cited inline.

Conventions used below:

- Italian strings in quotes are **verbatim** from PHP and must be reproduced character-for-character (including apostrophes `’` and periods). English commentary is explanatory only.
- "CF" = the Cloudflare Worker implementation target. "PHP" = legacy behavior to mirror.
- Error envelope note: PHP returns `{ok:false,error:'<italian>'}`. CF `fail(status,code,error)` returns `{ok:false,code,error}`. The extra `code` field is additive and safe; the panel renders `error`. Use `fail(<status>,'PROGRESSION','<verbatim italian>')` for domain errors **except** where PHP emits a machine code (`RECEIPT_NOT_AVAILABLE`, `CAM_ROUTE_NOT_READY`, `CONTEXT_STALE`) — those codes must be preserved exactly because client infrastructure keys on them.

---

## A. Routes, permissions, idempotency, revisions

### A.1 Routes and mounting

| Method | Path | Scope | Notes |
|---|---|---|---|
| GET | `/api/progression/me` | any member | Actor's own trainer sheet |
| GET | `/api/progression/trainer/:id` | any member (own sheet or master) | `:id` = trainers.id |
| POST | `/api/progression/trainer/:id` | write capability; own sheet or master | trainer actions (A.7 allowlist) |
| GET | `/api/progression/pokemon/:id` | any member (owner or master) | `:id` = pokemon id |
| POST | `/api/progression/pokemon/:id` | write capability; owner or master | pokemon actions |

- `GET|PUT /api/progression/rules` **already exists** (`cloudflare/rules.ts`, mounted via campaign router). Out of scope — do not touch.
- New file: `cloudflare/progression.ts` exporting a Hono router; mount exactly like the sibling routers in `cloudflare/worker.ts` (`api.route('/', ...)`) and register campaign paths through the campaign router so the membership middleware applies (`cloudflare/campaign-router.ts` pattern; `cloudflare/http.ts:59–70`).
- Capability parity with `campaign_http.php`: POST ⇒ `write`, GET ⇒ `read`.

### A.2 Authentication and ownership (PHP progression.php:808–833)

1. Membership middleware (`http.ts`) already handles: `403 CAMPAIGN_NOT_AVAILABLE`, `409 CONTEXT_STALE` when `x-pokelar-context-revision` ≠ member revision (`http.ts:66`), `403 CAMPAIGN_ARCHIVED` on non-GET for archived members. Frontend auto-refreshes selection on `CONTEXT_STALE`/`SESSION_STALE`/`CAMPAIGN_NOT_AVAILABLE` (`src/lib/campaignSession.ts:175–181`) — reusing `CONTEXT_STALE` for CAS conflicts is therefore client-friendly (see A.6).
2. Ownership: `master` role may open any sheet; non-master only their own trainer sheet. Resolve the actor's trainer with the existing membership→trainer mapping (the same one `activityDay()` in `cloudflare/activity-day.ts` returns as `trainerId`).
3. Pokémon routes resolve the owner via `holders` (PK `campaign,pokemon`).

Verbatim errors:

| Status | Message | Condition |
|---|---|---|
| 403 | `Questa scheda appartiene a un altro allenatore.` | non-master opening a foreign sheet (or no own trainer) |
| 404 | `Allenatore collegato non disponibile.` | trainer row missing |
| 404 | `Pokémon non disponibile.` | pokemon missing or not held by the resolved trainer |

### A.3 Response envelopes (success)

- GET → `{ok:true, progression:{...}}` (panel reads `data.progression`; `ProgressionPanel.tsx:288`).
- POST (mutating) → `{ok:true, delta:<int>}` — `delta` is TP change: negative when spent, positive when awarded, `0` for state-only actions. PHP tail: `['ok'=>true,'delta'=>$delta]`.
- POST replay → `{ok:true, alreadySaved:true}`.
- POST `preview_mega` → `{ok:true, preview:{...}}` (read-only; PHP rolls the transaction back — CF must perform **no writes**).

`ok()` in `http.ts` wraps `{ok:true,...}` and is compatible.

### A.4 Status-code convention (important nuance)

PHP throws `DomainException` without an explicit code for almost every validation failure, and `progression.php:802` maps `$e->getCode()?:409` — i.e. **the default HTTP status is 409**, not 400. The campaign dispatcher (`campaign_http.php:631–639`) passes 400/403/404/409 through and maps anything else to 409. CF must mirror: default 409; explicit exceptions below.

Explicit non-409 statuses (complete list):

| Status | Verbatim message(s) |
|---|---|
| 400 | `Pushing Fate non valido.` (legacy `train_roll` only) |
| 403 | `Questa scheda appartiene a un altro allenatore.` · `Operazione riservata al Master.` · `Le prove di allenamento devono essere tirate dal giocatore.` · `Il Master deve configurare le prove. Usa la prova autorizzata.` |
| 404 | `Scheda non disponibile.` · `Allenatore collegato non disponibile.` · `Pokémon non disponibile.` |
| 409 | `Usa Allenamento nelle Attività Secondarie.` · `Rimuovi il Pokémon dalla lotta in preparazione o concludi l’incontro.` · `Attendi la fine della trasformazione temporanea.` · `Puoi rimuovere soltanto sessioni concluse.` · `Nessuna richiesta da chiudere.` · `Imposta il giorno di gioco.` · `Il Pokémon si è già allenato in quel giorno di gioco.` · plus every message listed in section C (all default-409) |
| 503 | code `CAM_ROUTE_NOT_READY` (action outside the campaign allowlist, A.7) |

Machine-coded failures to preserve: `fail(409,'RECEIPT_NOT_AVAILABLE',...)` and `fail(503,'CAM_ROUTE_NOT_READY',...)`.

### A.5 Idempotency and receipts (PHP progression.php:875–889, 1141, 1145–1146)

1. `requestId` (string, from body) must match `/^[a-zA-Z0-9_-]{12,64}$/D`, else **409** `Richiesta priva di identificativo.`
2. Request stamp (campaign scope only, as in PHP): `{actor:<userId>, hash:sha256(JSON.stringify(body))}` — CF `hash()` in `auth.ts` is SHA-256 hex. Parity caveat: PHP hashes the re-encoded parsed body; CF hashes `JSON.stringify` of the parsed body. The hash only needs to be **internally consistent within one deployment** (replay compares stamp-to-stamp), so cross-stack receipt interop is not required — do not attempt to reproduce PHP's exact byte layout.
3. **Trainer receipts** live in the trainer profile JSON:
   - `requests`: array of requestId, capped to the **last 100** (`array_slice(...,-100)` in PHP line 1145).
   - `camRequestActors`: `{[requestId]:{actor,hash}}`, pruned by intersecting with `requests` (PHP line 1146).
   - Replay rule: if `requests` contains the id → if scoped and stored stamp ≠ new stamp → `409 RECEIPT_NOT_AVAILABLE`; else `{ok:true,alreadySaved:true}`.
4. **Pokémon receipts** live in `pokemon_training_history` (migration 0075; `UNIQUE(campaign,pokemon,request_id)`): look up by `(campaign,pokemon,request_id)`; compare `details.camRequest` stamp the same way. A fresh insert stores `camRequest` inside the `details` JSON. The UNIQUE constraint is the race fence — use `INSERT` (fail on conflict) as the final guard, mirroring PHP's in-transaction insert.
5. Pokémon rows always insert a history entry per successful POST (even `delta:0` actions like `bonds`), and always set `lastMutation` in the profile (PHP lines 1136–1143). Trainer routes write **no** history rows (trainer GET does not return `history` either).

### A.6 Revision handling and concurrency

- PHP serializes with `SELECT ... FOR UPDATE` inside a transaction. D1 has no row locks; use the established CF idiom instead:
  - Read the current row(s), apply the action in memory, then **compare-and-set** with an equality guard on the full JSON text, e.g.
    `UPDATE item_progression SET profile=? WHERE campaign=? AND kind='trainer' AND subject=? AND profile=?` (the `saveTrainer` equality-guard pattern from `trainer-editor.ts`).
  - On 0 rows affected: re-read and retry the apply **once**; if it still conflicts, answer `409 CONTEXT_STALE` (client auto-refreshes on this code — see A.2). Suggested message for this CF-only case: `La scheda è cambiata. Aggiorna la scheda.` (new string; no PHP precedent because PHP locked rows).
  - Same CAS pattern for `bags` JSON (inventory) writes; `bag()` in `inventory.ts` already subtracts reservations, so consume = rewrite items with `quantity-1` guarded by the read snapshot.
- Pokémon receipt inserts rely on `UNIQUE(campaign,pokemon,request_id)`; a duplicate-key error after a receipt mismatch check can only mean a concurrent replay — return `{ok:true,alreadySaved:true}` if the stamp matches, `409 RECEIPT_NOT_AVAILABLE` if not.
- Audit: append `INSERT INTO audit(campaign,account,action)` with action `progression_<action>` (PHP `log_operation` parity; standard CF audit pattern).

### A.7 Campaign-scope allowlist, cutover guard, battle block (PHP progression.php:857–863)

Order of pre-checks inside every POST (this exact order — errors are observable):

1. **Legacy-training cutover guard** (line 857): if action ∈ {`train_request`,`train_start`,`train_clear`,`train_fail`,`train_configure`,`train_roll`} and AS-training cutover is done → **409** `Usa Allenamento nelle Attività Secondarie.`
   - PHP fires this only when the campaign has a cutover marker (`pokelar_as_training_cutover_done`). D1 has the native `as_training*` schema everywhere (migration 0075), so every D1 campaign is post-cutover. **OPEN DECISION 2**: hard-code the 409 unconditionally (recommended: D1's frontend training flow already goes through the activities endpoints) or gate on a future marker. Contract parity requires the message to be exact if the action is ever reachable.
2. **Skill-cleanup assert** (line 859): pokemon + action ∈ {`document_traits`,`allocate`,`retrain`} requires the pokemon skill cleanup to be ready, else the MC02 errors:
   - `Competenze storiche da riconciliare (MC02). Nessun punto è stato modificato.`
   - `Le skill sono cambiate o non sono leggibili. Riapri la scheda prima di salvare.`
   - (input validation also emits) `Empatia e Medicina sono competenze degli Allenatori, non dei Pokémon.`
   Reuse `planPokemonSkillCleanup` / the projection filter from `cloudflare/battle-pokemon-skill-cleanup.ts` (already applied by `project()` in `pokemon-editor.ts`).
3. **Campaign allowlist** (line 860): action must be one of
   `trainer_promote, rank_up, limits, document_traits, allocate, retrain, finish_rank_up, award, bonds, learn, tutor, train_request, train_start, train_clear, train_fail, train_configure, train_roll, technical, equip_mega_device, configure_mega, preview_mega, prepare_evolution, cancel_evolution, evolve`
   else `fail(503,'CAM_ROUTE_NOT_READY', ...)`.
4. **Battle block** (line 862): every POST on a pokemon (campaign scope) first checks the temporary-form and encounter blocks:
   - active temporary battle form (not expired) → **409** `Attendi la fine della trasformazione temporanea.`
   - pokemon appears in `participants` of a `battle_encounters` row with status `draft|active|paused` for its trainer (join `battle_memberships`) → **409** `Rimuovi il Pokémon dalla lotta in preparazione o concludi l’incontro.`
   - D1 sources: `battle_encounters.state_json` (+ `battle_form_keys`/`battle_species` for the temporary-form check), `battle_memberships` (migration 0063).
5. **Inventory lock** (line 863) → replaced by the `bags` CAS from A.6.

Then (per action, in order): `preview_mega` early-return (read-only), master gate, route/action gate, `requestId` check, receipt replay, action switch, persistence, receipt/history write.

---

## B. GET payload (full contract + D1 sources)

GET always returns the **full** variant (PHP `$full = $method==='GET'`). Envelope: `{ok:true,progression:{...}}`.

### B.1 Common fields (trainer and pokemon)

| Field | Shape | D1 source |
|---|---|---|
| `rank` | `POKELAR_RANKS[index]` or `null` | trainer: `item_progression(profile.kind='trainer').profile.rank` (index); pokemon: `profiles.rank_index` (migration 0008). Constant table: `POKELAR_RANKS` in `battle-progression-helpers.ts` (Starter→Champion, 8 ranks; includes `retrainCost`, `skillCap`, bucket grants, `targets`) |
| `promotion` | `{current,next,gains:{attributes,social,skills}}` or `null` | `promotionPreview` in `battle-progression-helpers.ts` |
| `pending` | `{attributes:int,social:int,skills:int}` | profile key `pending` (default zeros; PHP `+['pending'=>...]`) |
| `allocated` | `{attributes:{},social:{},skills:{}}` | profile key `allocated` |
| `baseBreakdown` | `{bucket:{key:{age:int,master:int}}}` | profile key `baseBreakdown` (**new** — trainer-editor does not write it today; see D.1) |
| `limits` | `{attrKey:int}` | trainer: profile `limits` ∪ default `POKELAR_TRAINER_ATTRIBUTE_LIMIT=5` (`+2` at Champion index 7); pokemon: `admin_pokemon.card.attrLimits` merged over `dex_species.profile.attrLimits` (species values win where pokemon lacks the key per PHP `+` semantics), same default/champion rule |
| `values` | `{attributes:{str,dex,vit[,spe]},social:{tough,cool,beauty,cute,clever},skills:{}}` | trainer: profile `attributes`/`social` + skills from `trainer_sheets.player_sheet` `trainerStatus.skills`/`skillList` (**OPEN 5**: skills are NOT in profile today — GET must join both). Trainer attributes exclude `spe` (PHP `pokelar_trainer_traits`). Pokemon: `card.stats`/`card.socialStats`/`card.skills` (filtered of removed skills via `project()`); pokemon `attributes` include `spe` |
| `derived` | `{defense,specialDefense,evasion,physicalClash,specialClash,initiative,maxWill,maxHp,moveLimit,targetLimit,skillBonus,defenseMode}` | `calculateDerivedStats` in `battle-progression-helpers.ts`; `defenseMode` from `rules.settings` (`tabletop` default). Rank≥6 bonus `+3` and skillBonus `+2`; `maxWill=ins+3+bonus`; `moveLimit=ins+3`; trainer `physicalClash=null` (PHP line 532). Pokemon extras: `separate_hp_limit` maxHp `+= ins-vit` when limits allow (PHP 505–511); alpha bonus `+2` when profile `alpha===true`; campaign-derived bonuses (`baseHp`/`defense`/`specialDefense`/`willMax` from `vital_traits`/`defensive_traits` + `campaignTrait` effects) are already materialized in `roster.state` — reuse the roster projection (`roster.ts projectRoster`) instead of recomputing |

Skill-key gating (PHP progression.php:64–68): pokemon skills exclude `throw,weapon,crafts,lore,science,cooking,empathy,medicine`; trainer skills exclude `channel,charm,clash`. Keep the same filters when reading/validating `values.skills`.

### B.2 Trainer-only additions (full GET)

| Field | Shape | D1 source |
|---|---|---|
| `megaDevices` | `[{id,name}]` | `bags` items whose name/slug matches mega-device names (`isMegaDeviceName`: pietrachiave/key-stone/megabracciale/mega-bracelet — `battle-mega-helpers.ts`), quantity>0, minus reservations (`bag()` in `inventory.ts`) |
| `megaDevice` | inventory id or `null` | trainer profile key `megaDevice` (**new**); PHP nulls it when the id is not in `megaDevices` (line 850) — replicate |

Trainer GET does **not** include `points`, `history`, `knownMoves`, etc. Panel quirk to preserve: `ProgressionPanel` gates Re-Training on `(data.points ?? 0) < retrainCost`; since trainer GET has no `points`, trainer retraining is effectively gated off in the UI unless `retrainCost` is 0 — mirror as-is (do not "fix" without owner approval).

### B.3 Pokémon-only additions (full GET)

| Field | Shape | D1 source |
|---|---|---|
| `skillCleanupRequired` | bool | `planPokemonSkillCleanup` result on the projected card (`removed || warnings`); unreadable skills ⇒ `true` |
| `points` | int | live TP: `roster.state` `$.pokemon[i].values.trainingPoints` (bounded by `TRAINING_POINTS_MAX`, written by `training.ts`); fallback for master/non-roster views: `admin_pokemon.card.trainingPoints`. **OPEN 6** (dual storage; see D.2) |
| `freeMoveRank` | rank index or `null` | profile key `freeMoveRank` (**new**) |
| `ownerRank` | rank name or `null` | owner trainer's rank (B.1 source) |
| `canRankUp` | bool | `rankIndex(pokemon) < rankIndex(owner)` |
| `knownMoves` | `[{id,move_id,move_name,learning_source}]` | `card.moves` entries with `isLearned` truthy, mapped: `id`←entry id (or moveId), `move_name`←`name`, `learning_source`←**not stored in D1** ⇒ `null` or derived (**OPEN 4**). Panel type only requires `{id,move_name,learning_source?}` (`ProgressionPanel.tsx:45–78`) |
| `happiness`,`loyalty` | int 0–5 or `null` | **OPEN 3**: D1 has only `pokemon_happiness_baseline` (0–5, migration 0022 — a baseline, not the live value). Recommended minimal: card keys `happiness`/`loyalty`; baseline as fallback |
| `disobedience` | `'none'|'low'|'high'` or `null` | `disobedienceLevelForRanks` (`battle-progression-helpers.ts`): delta 0/1/≥2 |
| `stage` | int | `dex_species.profile.evolution.stage` via `parseSpeciesEvolution` (`battle-evolution-helpers.ts`); `battle_species.stage` as cross-check (0072) |
| `moves` | options array (B.6) | learnset algorithm over `dex_species.profile.learnset`, `species_moves` (`[[moveId,rank]]`, 0068), pre-evolution walk via `profile.evolution.from`, catalog `battle_move_catalog` (name_it/name_en/type/category/accuracyFormula/damageFormula/effects) |
| `evolutions` | candidate array (B.6) | `dex_species.profile.evolution` links + `evolutionItemNames` (EN→IT stone names, `battle-evolution-helpers.ts`); internal `_record/_abilities/_itemName/_consume` keys stripped (PHP line 598) |
| `readyEvolution` | speciesId or `null` | profile key `readyEvolution` (**new**) |
| `technicalMoves` | `[{id,moveId,name,itemName,type:'MT'|'TR',cost:5}]` | `rules.settings.technicalMoves` entries filtered to this speciesId + type∈{MT,TR}; per entry, matching `bags` item (quantity>0, campaign access ok) → `id` = inventory row id, `moveId`, `name` = catalog move name, `itemName`, `type`, `cost:5`. PHP exposes these to **any** role on the pokemon payload (unlike the rules GET, which hides them from non-masters) — mirror. MT/TR teach-ability filter (`item_trigger_profile` teach) applies |
| `megaForms` | array (see below) | per catalog mega-species linked to a mega stone: `{id,name,types,stoneId,stoneName,rank,rankIndex,base,limits,budget,abilities:[{id,name}],moves, saved, reason, preview, profileError?}`; `saved` from profile `megaProfiles[speciesId]`; `preview` built when `saved.rank===form.rank` else error captured as `profileError`. `reason` when the form isn't verified: `La forma Mega richiede basi, limiti, PS, tipi, abilità e repertorio verificati.` |
| `megaNormal` | card preview or `null` | `stripMegaPreviewCard` (`battle-mega-helpers.ts`) on the projected pokemon card (only when `megaForms` non-empty) |
| `megaSaveBlock` | string or `null` | battle-block check (A.7 step 4) evaluated without the temporary-form clause? — PHP calls `pokelar_evolution_battle_block($pdo,$pokemon)` with `$includeForm` default **true**; mirror with form included |
| `megaSummary` | `{deviceName,invalidDevice,forms:[{id,name,stoneName,stoneEquipped,profileStatus}],...}` | trainer `megaDevice` + held stone equivalence (`stoneEquipped` = device id === stone id && pokemon holds that stone) + per-form status (saved preview or `profileError` ⇒ `Scheda Mega da correggere · <error>`; else `reason`) |
| `megaDevices`,`megaDevice`,`megaTrainerId` | as B.2 | trainer-side sources; `megaTrainerId` = owner trainer id |
| `training` | legacy object or `null` | **D1: return `null`.** The legacy inline-training state machine is superseded by native `as_training*` (0075). Keep the key so the panel type parses |
| `trainingRequest` | `null` | same as above — return `null` |
| `trainingPreview` | `null` | derives from legacy `training`; return `null` |
| `trainingWill` | `{pokemon:int,trainer:int}` | `max(0, willCurrent)` from roster state / card `willCurrent` |
| `activityDay` | int or `null` | `activityDay()` in `activity-day.ts` (campaign clock day) |
| `history` | rows (B.4) | `pokemon_training_history` last 20 DESC |

### B.4 `history` row shape (pokemon GET only; PHP lines 840–848)

Source query: `SELECT action,points_delta AS delta,points_after AS balance,created_at AS createdAt,details FROM pokemon_training_history WHERE campaign=? AND pokemon=? ORDER BY id DESC LIMIT 20`.

Per-row reshape:

- `action`,`delta`,`balance`,`createdAt` pass through.
- `wp`: will-spent/recovered summary `{spent,recovered}` assembled from the row's `details` (PHP `pokelar_activity_will_summary`). **D1 gap:** no `item_trigger_history`/`activity_will_history` tables exist; for `train_roll` rows read `details.willRecovery` when present, otherwise emit `wp:null` (panel treats `wp` as optional: `wp?:{spent,recovered}`).
- Legacy `train_roll` rows: replace `details` with `{roll:<last roll>, willRecovery: phase==='complete' ? willRecovery : []}`.
- Strip the raw `details` field from the response (PHP unsets `details_json`).

Panel type: `history:[{wp?:{spent,recovered},action,delta,balance,createdAt}]`.

### B.5 Move options algorithm (PHP `pokelar_move_options`, lines 410–470)

Inputs: species, state (with `freeMoveRank`), rank index, known moves, bond = happiness+loyalty (null when either missing).

1. Candidates = own learnset (`dex_species.profile.learnset` groups `{rank,moves[]}`, min-rank dedupe by slug — PHP `pokelar_learnset` 301–316) tagged `pre:false`; then walk pre-evolution links **two depth levels** (`profile.evolution.from`), adding their learnset entries not already present, tagged `pre:true`.
2. Per candidate: resolve catalog move by name (name_it/name_en/slug against `battle_move_catalog`); skip unknown or already-known (match by id or slug of either name).
3. `distance = entryRank - rank`. `eligibleForRankUp = !pre && distance<=0 && freeMoveRank===rank`. `attributesPending = eligibleForRankUp && pending.attributes>0`. `free = eligibleForRankUp && !attributesPending`.
4. `source`: `pre_evolution` if `pre`; `over_rank` if `distance>0`; `rank_up` if `free`; else `learnset`.
5. `cost`: `rank_up`→0; `over_rank`→`[1=>5,2=>15,3=>20][stage]*distance`; `pre_evolution`→`[2=>5,3=>10][stage]`; `learnset`→`stage*(distance===0?2:1)`. (`null` when stage unknown.)
6. `reason` (first match, verbatim): attributes pending → `Distribuisci prima i punti attributo del nuovo rango.`; `pre && distance>0` → `Rango insufficiente per la mossa esclusiva.`; `over_rank && bond<7` → `Servono Felicità e Lealtà per un totale di almeno 7.`; `cost===null` → `Stadio evolutivo da verificare nel catalogo Pokérole.`; else `null`.
7. Emitted option: `{id,name:catalog name_it,rank:POKELAR_RANKS[entryRank].name,source,cost,reason}`. Options with `rank:null` (undocumented learn rank) get `reason: Rango di apprendimento non documentato per questa forma.`
8. Panel gating parity: options are computed with `freeMoveRank` **nulled out** when `pending.attributes` is empty AND `knownMoves.length >= moveLimit` (PHP lines 595–596, 982–983) — i.e. the free rank-up move is only offered while the sheet can still absorb attribute points or has free move slots.

### B.6 Evolution candidates (GET `evolutions`)

Per evolution target reachable from the species via `dex_species.profile.evolution` (stage 1→2→3, `battle_species.stage` cross-check): candidate `{id(target species), branch(64-hex previewToken), preview, cost, costPaid, items:[{id(inventory),name,mode:'held'|'bag'|'any',consume}], ready, requiresMaster, reason, previewToken}`.

- `preview` from the plan builder (`pokemon_evolution.php:257+`): attribute carry-over `max(1, newBase + prev - oldBase)`, vitals before/after clamped, `newLimits`/`oldLimits` per attribute `{before,after,beforeLimit,afterLimit}`, abilities plan (`planEvolutionAbilities`), `learnset_summary` lines `"Rank: Move"`. Plan errors surface as `reason` (verbatim): `Basi o limiti degli attributi non documentati per questo passaggio.` · `PS base o tipi della specie di arrivo da documentare.` · `Abilità della specie di arrivo da documentare.`
- `items` come from trainer inventory matching evolution item names/slugs (`evolutionItemNames` EN→IT map, e.g. fire-stone→`Pietrafocaia`), quantity>0; `consume` detection via `is_consumable` + effect text `/\b(?:monouso|single-use)\b/iu`; held-mode units whose `usedCount` shows prior use are skipped unless the item is equipment.
- `costPaid` = a `prepare_evolution` history row exists for this target (refund semantics in C.13).
- `branch` token: deterministic 64-hex `sha256` over (species id, target id, projected card state) — PHP derives `previewToken` the same way; CF must define its own deterministic derivation and keep `hash_equals` comparison (see C.13). **OPEN 8**.

---

## C. POST actions — one subsection each

### C.0 Shared pipeline (every POST)

0. Membership middleware (campaign, revision header, archived).
1. Load sheet with ownership check (A.2). All reads for one request must use one consistent snapshot (D1: single batch/sequential reads; CAS at write time).
2. Pre-checks A.7 steps 1–5, in order.
3. `preview_mega` early-return (C.12) — happens **before** master/action gates and performs no writes.
4. Master gate: action ∈ {`trainer_promote`,`limits`,`document_traits`,`award`,`bonds`,`train_start`,`train_clear`,`train_fail`,`train_configure`,`evolve`,`tutor`} and actor is not master → **403** `Operazione riservata al Master.`
5. Route/action gates:
   - trainer route: action must ∈ {`trainer_promote`,`limits`,`allocate`,`document_traits`,`equip_mega_device`} else **409** `Operazione allenatore non valida.`
   - pokemon route: action ∈ {`trainer_promote`,`limits`,`equip_mega_device`} → **409** `Operazione Pokémon non valida.`
   - Consequence (mirror exactly): `rank_up` is the pokemon-side promotion; `retrain`, `learn`, `technical`, `tutor`, `finish_rank_up`, evolution and mega actions are pokemon-only in practice; `configure_mega`/`preview_mega` are pokemon-only.
6. `requestId` validation + stamp + receipt replay (A.5).
7. `delta = 0`, `$spend` closure available: spending `n` TP sets `delta = -n`; `n<0 || n>points` → **409** `Training Points insufficienti.` (trainer TP: **OPEN 1**, D.2 — while unresolved, trainer-route spends should be rejected or sourced from the chosen TP home).
8. Action switch (C.1–C.14). Unknown action (but in allowlist) → **409** `Operazione di progressione non valida.`
9. Persist via CAS (A.6). Pokémon: always update profile (`lastMutation=requestId`), enforce `0 ≤ points+delta ≤ 4294967295` (`Saldo TP fuori intervallo.` on violation), then insert the history row (with `camRequest` stamp in `details` when scoped) and the audit row. Trainer: CAS-update `item_progression.profile` (+ `trainers.rank` when the rank changed) and append the receipt; no history row.
10. Return `{ok:true,delta}`.

### C.1 `trainer_promote` (trainer route) / `rank_up` (pokemon route)

- Gate: master (`trainer_promote` is in masterActions) — note `rank_up` is **not** in masterActions, so owners may rank up their own Pokémon; `trainer_promote` requires master.
- Body: `{action, requestId, fromRank}`.
- Validation: `promotion` must exist and `body.fromRank === payload.rank.name` else **409** `Il rango è cambiato o non ha un avanzamento disponibile.`
- Pokemon only: `canRankUp` required else **409** `Il Pokémon non può superare il rango dell’allenatore.`; then spend `promotion.next.rankCost` (`$spend`).
- Effect: `pending[bucket] += RANKS[rank+1][bucket] - RANKS[rank][bucket]` for attributes/social/skills; rank index +1; pokemon additionally sets `freeMoveRank = newRankIndex`.
- Trainer route persists `trainers.rank` alongside the profile CAS; pokemon persists `profiles.rank_index` + profile.
- History (pokemon): row with `action:'rank_up'|'trainer_promote'`, `points_delta=delta`, `points_after`.

### C.2 `limits` (trainer route only — pokemon rejects with `Operazione Pokémon non valida.`)

- Gate: master-only (in masterActions).
- Body: `{action, requestId, limits:{attrKey:int}}`.
- Validation: keys ⊆ current attribute keys else **409** `Attributi non validi.`; each value int 1–99 else **409** `Indica limiti verificati sulla scheda.`
- Effect: profile `limits` replaced. No TP. Panel posts `values` minus 2 for Champion (the +2 champion bonus lives in the limit computation, not the stored value).

### C.3 `document_traits` (both routes)

- Gate: master-only.
- Body: `{action, requestId, sources:{bucket:{key:{rank?,age?,master?}}}}`, buckets ⊆ {attributes,social,skills}.
- Validation chain (verbatim, all 409):
  - rank unknown → `Rango non riconosciuto.`
  - bucket keys outside the three buckets → `Origine dei punti non valida.`
  - entry keys outside a bucket's current value keys → `Campo della scheda non valido.`
  - value-object keys outside {rank,age,master} → `Origine non valida.`
  - non-int/negative components → `I punti devono essere interi.`
  - `rank+age+master` per key exceeds current value → `La ripartizione supera il valore registrato.`
  - per bucket: `sum(tracked.rank) + pending[bucket] > RANKS[rank][bucket]` → `La ripartizione supera la dotazione di rango.`
- Effect: profile `allocated[bucket][key] = rank component`; profile `baseBreakdown[bucket][key] = {age,master}`. No TP.

### C.4 `allocate` (both routes)

- Gate: owner (not in masterActions; allowed on trainer route via the trainer allowlist). Pokemon: cleanup-ready assert (A.7 step 2).
- Body: `{action, requestId, allocation:{attributes?:{},social?:{},skills?:{}}}`.
- Validation (PHP `pokelar_apply_distribution`, all 409 unless noted):
  - allocation buckets outside the three → `Categoria di progressione non valida.`
  - non-object bucket → `Distribuzione non valida.`
  - rank unknown → `Il rango della scheda non è riconosciuto.`
  - per change: non-int, negative, key outside allowed set (skills filtered by the B.1 skill gating; social by the five keys; attributes by current attribute keys), or `> pending[bucket]` → `Punti disponibili o campo non validi.`
  - attributes bucket missing a configured limit → `Manca il limite di un attributo. Chiedi al Master di configurarlo.`
  - value would exceed cap (attributes: profile/species limit incl. champion +2; skills: `RANKS[rank].skillCap`; social: uncapped) → `Limite superato per $key.` (**interpolate the raw key**, e.g. `str`/`dex`/`vit`/`spe`/`ins` for pokemon or trainer keys).
  - nothing selected (all changes zero) → `Seleziona almeno un punto da distribuire.`
  - leftover pending after apply → `Distribuisci tutti i punti prima di confermare il Re-Training.` — this fires in the retrain path (C.5); for plain allocate PHP applies then persists (keep parity: the "distribuisci tutti" check belongs to `apply_distribution`'s retrain tail — verify placement during implementation against progression.php:268–280).
- Effect: `values` updated (attributes/social/skills per bucket), `pending` decreased, `allocated` recorded; pokemon `ins` guard: if new `ins+3 < knownMoves.length` → **409** `La nuova Intuizione ridurrebbe il limite sotto le mosse conosciute.`
- Trainer persistence note (PHP quirk): PHP writes trainer attributes to `trainers` columns and skills to `trainer_skills` in separate statements; D1 keeps everything inside the profile JSON CAS (trainer_sheets skills remain **OPEN 5**).

### C.5 `retrain` (pokemon route only in practice — trainer route rejects via the trainer allowlist)

- Gate: owner. Cleanup-ready assert applies.
- Body: `{action, requestId, allocation:{...}}` (same shape as allocate).
- Extra rules before allocation: `sum(allocated)` must be > 0 else **409** `Nessun punto di rango tracciato da ridistribuire.`; spend `RANKS[rank].retrainCost` (`$spend` → `Training Points insufficienti.` on shortfall).
- Distribution semantics: subtract each previously allocated point from `values` (if a current value fell below the allocated one → **409** `La scheda è stata modificata. Fai verificare i punti dal Master.`), return those points to `pending`, clear `allocated`, then apply the new allocation under the C.4 caps. If any pending remains unspent → **409** `Distribuisci tutti i punti prima di confermare il Re-Training.`
- Same pokemon `ins` guard as allocate. Panel labels: `Re-Training · <cost>` and gating copy `Il Re-Training richiede punti di rango tracciati.`

### C.6 `finish_rank_up` (pokemon route)

- Gate: owner. Body `{action, requestId}`. Effect: profile `freeMoveRank = null`. No TP. History row with delta 0.

### C.7 `award` (pokemon route)

- Gate: master-only.
- Body: `{action, requestId, points:int, reason?:string}`.
- Validation: `points` non-zero int and resulting balance within `0..4294967295` else **409** `Variazione TP non valida.`
- Effect: TP balance += points (`delta = points`); history row `action:'award'`, `details:{reason: trim(reason).slice(0,200)}`.
- D1 note: balance write targets the TP home (**OPEN 1**/D.2): roster `$.pokemon[i].values.trainingPoints` for rostered pokemon; card mirror for non-roster. Never exceed `TRAINING_POINTS_MAX` implicitly — PHP only enforces the 32-bit bound; mirror the bound, not the max (max clamping is the activity layer's job in D1).

### C.8 `bonds` (pokemon route)

- Gate: master-only.
- Body: `{action, requestId, happiness:int, loyalty:int}`.
- Validation: either outside 0–5 → **409** `Felicità e Lealtà devono essere comprese tra 0 e 5.`
- Effect: persisted to the happiness/loyalty home (**OPEN 3**; recommended: card keys). No TP. History row delta 0 (PHP inserts history for every pokemon POST).

### C.9 `learn` / `technical` / `tutor` (pokemon routes; shared `teach_move` core)

Common head:
- `moveId` positive int else **409** `Scegli una mossa del catalogo.`; catalog miss → **409** `Mossa non disponibile.`

`learn` (owner):
- Recompute move options with the B.5 step-8 state adjustment; missing option → **409** `Mossa non apprendibile dalla specie.`; option with `reason` → **409** `<that reason verbatim>` (the four B.5 reasons + `Rango di apprendimento non documentato per questa forma.`).
- `body.expectedCost` present and ≠ option cost → **409** `Il costo è cambiato. Riapri la scheda.`
- `source==='rank_up'` and `body.forgetMoveId` provided → **409** `L’apprendimento gratuito usa solo i posti liberi.`
- Spend `option.cost` (`$spend`).

`technical` (owner; NOT master-gated):
- Match `body.inventoryId` + `moveId` against the C-scope technicalMoves options (B.3 `technicalMoves`); no match → **409** `Serve una MT o TR compatibile e registrata per la specie.`
- Spend 5. If `type==='TR'` consume the inventory item (bags CAS; used-units/reservations rules per `inventory.ts`).

`tutor` (master-only): source `'tutor'`, no cost.

Shared `teach_move` core (PHP 652–686; all 409 unless noted):
- `derived.moveLimit` (ins+3) missing → `Manca Intuizione sulla scheda.` (unreachable when ins is null-checked upstream; keep for parity).
- Move already known (id or slug of name_it/name_en) → `Il Pokémon conosce già questa mossa.`
- Exactly one existing `over_rank` known move is force-forgotten; if there are several → `Fai verificare le mosse Over-Ranking dal Master.`
- `forgetMoveId` not among known ids → `Seleziona una mossa conosciuta.`
- Slot limit: `known - (forget?1:0) >= moveLimit` → `Scegli una mossa da dimenticare e verifica il limite di mosse conosciute.`
- Write: prefer reviving an existing unlearned entry for the same move (`is_learned=1`, set `learning_source`), else append a new learned entry with the next slot order.
- D1 storage: `card.moves` array (**OPEN 4** — `learning_source` has no D1 column; store it as an extra key on the card entry if the owner approves, else `null`).
- History `details`: `{moveId, source}`; `delta` = spend.

### C.10 `equip_mega_device` (trainer route only)

- Gate: owner (in the trainer allowlist; not master-gated).
- Body: `{action, requestId, inventoryId:int|null}`.
- `null` → clear profile `megaDevice`. Otherwise the id must be in the trainer's `megaDevices` (B.2) else **409** `Scegli un dispositivo compatibile presente nell’inventario dell’Allenatore.`; else set `megaDevice`.
- No TP. Trainer routes write no history.
- Frontend note: the panel posts this to `/api/progression/trainer/{megaTrainerId}` (ProgressionPanel.tsx:348).

### C.11 `configure_mega` (pokemon route)

- Gate: owner.
- Body: `{action, requestId, speciesId:int, allocation:{}, abilityId, moveIds:[]}`.
- Flow: option lookup by speciesId (mega forms for this species/stone) else **409** `Forma Mega priva di associazione verificata.`; battle-block check (A.7 step 4) → **409** with the block message; profile validation (pokemon_mega.php:111–130, all 409):
  - allocation keys outside the form's base keys → `Distribuzione Mega non valida.`
  - point keys outside the value keys → `Distribuzione Mega non valida.`
  - any value beyond the sheet/form limit → `La distribuzione Mega supera i limiti della scheda.`
  - per-bucket sum ≠ `option.budget[bucket]` → `Distribuisci tutti i punti Mega previsti dal Rango.`
  - ability not in the form's abilities → `Scegli un’abilità della forma Mega.`
  - non-int moveId in `moveIds` → `Scegli le mosse della forma Mega.`
- Effect: profile `megaProfiles[speciesId] = {allocation, abilityId, moveIds, rank}` (only these four keys). No TP.

### C.12 `preview_mega` (pokemon route) — READ-ONLY

- Not master-gated; runs before the master/action gates; **performs no writes** (PHP rolls the transaction back).
- Body: `{action:'preview_mega', requestId, speciesId:int, ...draft}`.
- `speciesId` missing/non-int → **409** `Seleziona una forma Mega.`; no verified option → **409** `Forma Mega priva di associazione verificata.`
- Build the projected card via the mega preview builder (`stripMegaPreviewCard`-compatible shape; reuse the C.11 validation errors when a draft is included).
- Response: `{ok:true, preview}`. Note: the receipt replay check still runs first (PHP order: preview_mega is checked at line 864 **before** requestId at 876 — so a repeated preview never consults receipts; mirror: return preview without receipt bookkeeping).

### C.13 `prepare_evolution` / `cancel_evolution` / `evolve` (pokemon routes)

Shared: `evolve` is master-only (`Operazione riservata al Master.` 403); the other two are owner actions. Battle block already applied (A.7). `branch` must be a 64-hex string else **409** `Seleziona un ramo evolutivo.`; unknown/`reason`-bearing candidate → **409** `<candidate reason>` or `Ramo evolutivo non disponibile.`; `previewToken` mismatch (`hash_equals`) → **409** `La scheda è cambiata. Riapri l’anteprima evolutiva.`; cost check: `cost===null || cost>points` → **409** `Training Points insufficienti o costo non verificato.` (`costPaid` candidates cost 0).

- `prepare_evolution` (owner): `readyEvolution` already set → **409** `Ritira la richiesta in attesa prima di selezionare un altro ramo.`; else profile `readyEvolution = targetSpeciesId`, `evolutionRequest = {branch, sourceId, targetId}`. No TP. Response detail `{speciesId, branch}`.
- `cancel_evolution` (owner): no `readyEvolution` → **409** `Nessuna richiesta di evoluzione in attesa.`; refund rule: when no inline `evolutionRequest` exists, look at the last `prepare_evolution|evolve|cancel_evolution` history row — if it is a `prepare_evolution` for the same species, refund its `|points_delta|`; else clear `readyEvolution`/`evolutionRequest`. Response delta = `refund` (≥0). Detail `{speciesId, branch, declined:<master?true:false>}`.
- `evolve` (master): candidate must be `ready` else **409** `Prima invia una richiesta per questo ramo.`; `requiresMaster` candidate without `conditionsConfirmed===true` → **409** `Conferma le condizioni evolutive che richiedono una verifica del Master.`; item steps: candidate `items` present → `inventoryId` must reference one of them else **409** `Seleziona lo strumento evolutivo indicato.`; re-lock the item (quantity/used/held state) else **409** `Strumento evolutivo cambiato o non più disponibile.`; consume via bags CAS (held-mode consume also clears the pokemon's held references — D1: roster `values.heldInventoryId`/`heldItemId` for the held unit; `changeEquipment` in `inventory.ts`/battle-equipment.ts hold the semantics).
- Apply evolution: rewrite the card's species-facing fields (name, speciesId, species, formName, dexNumber, types, hpBase, base stats carry-over `max(1,newBase+prev-oldBase)`, attrLimits, evolutionLine, learnsetSummary, hp/will max+current clamped), abilities plan (retained/added/removed via `planEvolutionAbilities`), clear `readyEvolution`/`evolutionRequest`. Delta = `-cost`. History `details`: `{speciesId, previousSpeciesId, branch, inventoryId, itemConsumed, conditionsConfirmed, changes:<preview>}`.
- Porygon: PHP prunes a trainer-level porygon state after evolve (progression.php:1151). D1 has only the per-pokemon `profiles.porygon` flag and `team_settings.device` — **no trainer-level porygon list** → make this a no-op on D1 (**OPEN 7**).

### C.14 `train_request` / `train_start` / `train_configure` / `train_roll` / `train_clear` / `train_fail` (legacy)

All six hit the A.7 cutover guard first: on D1 they answer **409** `Usa Allenamento nelle Attività Secondarie.` (recommended default — **OPEN 2**). For completeness, the legacy contract (needed only if the guard is made conditional) is:

- `train_request` (owner): pokemon required (`Seleziona un Pokémon.`); active phase blocks (`Completa la sessione in corso.`); activity string 1–1000 chars (`Descrivi l’attività di allenamento.`); existing request blocks (`Richiesta già in attesa del Master.`); stores `trainingRequest={activity,actorId}`.
- `train_start` (master): phase/active checks; activity ≤1000 chars + difficulty int 1–50 (`Indica attività e difficoltà.`); gameDay int 0–100000 (`Indica il giorno di gioco.`), same-day repeat blocked (`Il Pokémon si è già allenato in quel giorno di gioco.`); `disobedience==='high'` blocks (`Il Pokémon rifiuta l’allenamento per disobbedienza estrema.`); starts `{phase:'pokemon', durationHours:2, costUT:2, reducedAward: obedience==='low'}`; optional `tpAward` 0–10000 (`TP non validi.`).
- `train_configure` (master): active session required (`Nessuna sessione di allenamento attiva.`); tests `pokemonTest`/`trainerTest` pairs (`Configura entrambe le prove.`; pool validation `Scegli l’attributo e la Skill previsti per la prova.`); changing a used test → `Conserva le prove già utilizzate.`
- `train_roll` (owner only — master gets `Le prove di allenamento devono essere tirate dal giocatore.` 403): phase/attempt must match (`Aggiorna lo stato della sessione.`); unauthorized test → `Il Master deve configurare le prove. Usa la prova autorizzata.` (403) / `Usa la prova configurata dal Master.`; `pushFate` boolean (`Pushing Fate non valido.` 400); pool = attribute + skill + rank bonus; d6 pool roll, success = d≥4; pokemon phase advances to `trainer` on success ≥ difficulty, fails after 2 rolls; trainer phase computes award `successes+difficulty` (halved when `reducedAward` or disobedience `low`, overridden by `tpAward`) and completes.
- `train_clear` (master): only from `complete|failed` (`Puoi rimuovere soltanto sessioni concluse.` 409); marks `training.dismissed` (durable receipt/ledger kept).
- `train_fail` (master): closing a request without a session requires an int gameDay (`Imposta il giorno di gioco.` 409; day-fence message reused) and no active session otherwise (`Seleziona un Pokémon.` / `Nessuna richiesta da chiudere.` 409).

D1 recommendation: implement the guard, keep the six action names in the allowlist (so the 503-vs-409 discrimination matches PHP), and do **not** port the state machine.

---

## D. Storage decisions, profile shapes, open items

### D.1 `item_progression.profile` — what Cloudflare reads/writes today vs what the panel needs

`item_progression(campaign, kind IN('trainer','pokemon'), subject, profile json_valid)` (migration 0023).

| Key | Read/written today (CF) | Needed by progression API |
|---|---|---|
| `rank` (index) | ✅ trainer-editor.ts (ItemProgression) | ✅ (already) |
| `attributes` {str,dex,vit,ins} | ✅ | ✅ |
| `social` {tough,cool,beauty,cute,clever} | ✅ | ✅ |
| `pending` {attributes,social,skills} | ✅ | ✅ |
| `allocated` | ✅ | ✅ |
| `limits` | ✅ | ✅ |
| `vitals` {tabletop/separate/separate_hp_limit → hp/will} | ✅ trainer-editor | ✅ (derived input) |
| `skills` (in profile) | ❌ — trainer skills live in `trainer_sheets.player_sheet.trainerStatus.skills/skillList` (0071) | join required (**OPEN 5**) |
| `baseBreakdown` | ❌ | ➕ write via `document_traits`, read via GET |
| `freeMoveRank` | ❌ | ➕ (pokemon) |
| `requests` / `camRequestActors` | ❌ (CF receipt precedents: `battery_receipts`, `crafting_receipts`, `as_operations.request_key`+`payload_hash`) | ➕ trainer receipts in profile (recommended; alternative: a receipts table — profile keeps parity with PHP and needs no migration) |
| `megaDevice` | ❌ | ➕ (trainer) |
| `readyEvolution` / `evolutionRequest` | ❌ | ➕ (pokemon) |
| `megaProfiles` | ❌ | ➕ (pokemon) |
| `lastMutation` | ❌ | ➕ (pokemon; PHP parity) |
| `points` (trainer TP) | ❌ | **OPEN 1** (D.2) |
| `training` / `trainingRequest` | ❌ | intentionally **not** added (legacy state machine superseded by `as_training*`) |

### D.2 Where Training Points live in D1 (explicit answer)

- **Pokémon:** runtime truth is `roster.state` `$.pokemon[i].values.trainingPoints` (written by `training.ts`, bounded by `TRAINING_POINTS_MAX`, audited by `pokemon_training_history.points_after`); `admin_pokemon.card.trainingPoints` is the master/admin snapshot. Progression GET reads the roster value with a card fallback; POSTs write the roster value (rostered) or the card (non-roster/master view). **OPEN 6**: confirm the single source of truth and the mirror-update rule.
- **Trainer:** **no D1 home exists.** `trainers` (0001) has no TP column; `trainer_balances` (0046) holds only `pokedollars`. PHP itself is inconsistent here: `progression.php` spends trainer TP via `$spend` but the trainer persistence tail (line 1147) updates only `rank_label` + `progression_json` — the spend is recorded in receipts, not deducted from a column. Minimal proposed addition: profile key `points` on `item_progression(kind='trainer')`, seeded from the AS/activity ledger if/when one exists. **OPEN 1** — needs owner sign-off before any trainer-side `retrain`/`award`-like spend ships.

### D.3 Table mapping (explicit answers)

PHP `trainer_pokemon` ↔ D1:

| PHP column | D1 home |
|---|---|
| `id` | `admin_pokemon.pokemon` / `holders.pokemon` / `profiles.pokemon` / `roster.state $.pokemon[i].values.dbId` |
| `trainer_id` | `holders.trainer` (PK campaign,pokemon) |
| `rank_label` | `profiles.rank_index` (truth) + `card.rank` (display copy) |
| `training_points` | `roster.state $.pokemon[i].values.trainingPoints` (runtime) / `card.trainingPoints` (snapshot) |
| `stats_json` / `social_stats_json` / `skills_json` | `card.stats` / `card.socialStats` / `card.skills` (skill-filtered via `project()`) |
| `attr_limits_json` | `card.attrLimits` (+ species `dex_species.profile.attrLimits`) |
| `happiness` / `loyalty` | **no live column** — `pokemon_happiness_baseline` (0022) is baseline-only → **OPEN 3**, recommend `card.happiness`/`card.loyalty` |
| `held_inventory_id`/`held_item_id`/`held_item_name` | roster `values.heldInventoryId`/`values.heldItemId` (battle-equipment.ts resolution order: roster overrides profile) |
| `battle_profile_json` | `battle_form_keys`/`battle_species` + roster/battle state |
| porygon state | `profiles.porygon` flag (per-pokemon; no trainer-level list → OPEN 7) |
| `progression_json` | `profiles.profile` (0008) — keep the same ItemProgression-shaped JSON (D.6) |

PHP `trainer_pokemon_moves` ↔ D1: `card.moves` entries `{id, moveId (catalog link), name, isLearned, isPrepared, type, category, accuracyFormula, damageFormula, effects, accuracyDice, damageDice}` (built by `assignments()` in pokemon-editor.ts). **`learning_source` is not stored** → derive (species rank ⇒ `learnset`; free-slot ⇒ `rank_up`; pre-evo ⇒ `pre_evolution`) or emit `null` (**OPEN 4**).

PHP `trainers` ↔ D1: `trainers` (0001: name, trainerType, trnrCode, rank, powered — no progression columns) + `trainer_sheets` (0071) + `item_progression(kind='trainer')` (profile JSON = PHP `progression_json` + attributes/social that PHP kept in columns). `rank_label` ↔ `trainers.rank` **and** `profile.rank` — keep them in sync in one CAS write (trainer-editor.ts already owns profile.rank; decide which one wins — recommend profile.rank as truth, `trainers.rank` mirrored).

PHP `moves` catalog ↔ `battle_move_catalog` records (`name_it`, `name_en`, slug, type, category, formulas, effects). PHP `items`/`trainer_inventory` ↔ `bags.items` JSON (dbId-based, `inventory.ts` `Item`); held equipment ↔ roster hold fields + `held_catalog`. PHP `pokemon_training_history` ↔ **same table exists** in D1 (0075) with columns `(campaign, pokemon, request_id UNIQUE, actor, action, points_delta, points_after, details, created_at)`. PHP trainer receipts (`progression_json.requests` + `camRequestActors`) ↔ no D1 table → profile keys (D.1).

### D.4 Known-moves storage decision

Store in `card.moves` (existing structure, already consumed by battle code). The progression layer only toggles `isLearned`/`isPrepared`, appends new entries with the next slot index, and (optionally) an extra `learningSource` key per entry. No new table.

### D.5 Species / evolution catalog availability (explicit answer)

There is **no dedicated evolution table** in D1. Availability:

- `dex_species.profile` (0010, written by admin-catalog-router.ts:37–109 + trigger 0077): `{id, dexNumber, name, formName, catalogName, gen, types, baseHp, baseStats, attrLimits, socialBase, abilities, learnset, evolution:{stage:1|2|3, from:[...], ...}, isCustom, notes, ...}` — this JSON `$.evolution` **is** the evolution source; helpers: `parseSpeciesEvolution`, `isTemporarySpecies`, `evolutionItemNames` (battle-evolution-helpers.ts).
- `battle_species.stage` (0072) + `battle_form_keys` (0081) for stage/form verification and mega linking.
- Ranked moves: `species_moves` (0068) `[[moveId, rank]]`; unranked learnset entries live in `dex_species.profile.learnset`.
- Mega: species flagged via helpers in battle-mega-helpers.ts (`isMegaSpecies`, `isMegaItemCategory` megapietra/megapietre/mega-stone(s), `isMegaDeviceName`); no mega table.

### D.6 Proposed profile JSON shapes (sketches)

Trainer (`item_progression(kind='trainer')`, superset of today's keys):

```json
{ "rank": 2, "attributes": {"str":0,"dex":0,"vit":0,"ins":0},
  "social": {"tough":0,"cool":0,"beauty":0,"cute":0,"clever":0},
  "pending": {"attributes":0,"social":0,"skills":0},
  "allocated": {}, "limits": {}, "vitals": {},
  "baseBreakdown": {"attributes":{},"social":{},"skills":{}},
  "freeMoveRank": null,
  "megaDevice": null,
  "requests": ["<requestId>", "..."],
  "camRequestActors": {"<requestId>": {"actor":"<userId>","hash":"<sha256hex>"}},
  "points": 0 }
```

Pokémon (`profiles.profile`, same base + pokemon keys; `requests` not needed — history is the receipt):

```json
{ "rank": 0, "attributes": {...}, "social": {...}, "skills": {...},
  "pending": {"attributes":0,"social":0,"skills":0},
  "allocated": {}, "limits": {},
  "baseBreakdown": {}, "freeMoveRank": null,
  "readyEvolution": null,
  "evolutionRequest": {"branch":"<64hex>","sourceId":1,"targetId":2},
  "megaProfiles": {"<speciesId>": {"allocation":{},"abilityId":0,"moveIds":[],"rank":0}},
  "lastMutation": "<requestId>" }
```

`happiness`/`loyalty` go on `card` (OPEN 3); TP on roster/card (OPEN 6); trainer `points` pending OPEN 1.

### D.7 OPEN DECISIONS (need owner input before implementation)

> **ESATE (ruling del proprietario, applicate in `progression-actions.ts`):** 1) trainer TP: nessuna chiave di storage — le spese trainer non vengono persistite (quirk PHP bloccato, non correggere); 2) `train_*`: 409 hardcoded `Usa Allenamento nelle Attività Secondarie.` (D1 nativamente post-cutover); 3) felicità/lealtà vive da `card.happiness`/`card.loyalty` (0–5); 4) `learning_source` non salvato in D1 (D.4); 5) skill trainer in `trainer_sheets.player_sheet.trainerStatus.skills`; 6) TP pokemon: roster `values.trainingPoints` è la verità live, card è specchio (D.2); 7) porygon prune trainer: no-op; 9) CAS: 409 `CONTEXT_STALE` `La scheda è cambiata. Aggiorna la scheda.`. 8) resta aperto: pertine al pipeline mega/evoluzione (501 differito).

1. **Trainer TP home** — no D1 column; recommend profile key `points`; PHP never persisted trainer spends either (D.2).
2. **Legacy `train_*` guard** — hard-code 409 `Usa Allenamento nelle Attività Secondarie.` (recommended; D1 is natively post-cutover) vs conditional on a marker.
3. **Live happiness/loyalty storage** — only a baseline table exists; recommend `card.happiness`/`card.loyalty` (0–5).
4. **`learning_source` on known moves** — not in D1; recommend an extra `learningSource` card key or `null` in the API response.
5. **Trainer skills location** — `trainer_sheets.player_sheet.trainerStatus.skills/skillList` (not profile); GET/POST must join both or the profile should absorb skills (bigger migration; not recommended now).
6. **Pokémon TP dual storage** — roster.state live vs card snapshot; confirm read/write precedence and mirror rule.
7. **Trainer-level porygon prune after evolve** — no D1 equivalent; no-op recommended.
8. **Evolution `branch`/`previewToken` derivation** — define CF's deterministic 64-hex token input (must include enough state that a changed sheet invalidates the token, matching PHP's `hash_equals` guard).
9. **CAS-conflict error string** — CF-only 409 `CONTEXT_STALE` case needs a message (proposed: `La scheda è cambiata. Aggiorna la scheda.`); no PHP precedent (PHP locked rows).

---

## E. Reuse map — existing `cloudflare/*.ts` helpers

| Helper / file | Use in progression API |
|---|---|
| `http.ts` — `createApi`, `ok`, `fail`, membership middleware | Envelope, errors, campaign/revision/archived gates (A.2, A.3) |
| `campaign-router.ts`, `worker.ts` | Mount pattern for the new router (A.1) |
| `auth.ts` — `hash()` | SHA-256 hex for request stamps (A.5) |
| `battle-progression-helpers.ts` | `POKELAR_RANKS`, rank index, `TRAINER_ATTRIBUTE_LIMIT`, age bonuses, `promotionPreview`, `disobedienceLevelForRanks`, `calculateDerivedStats`, target limits (B.1, B.5) |
| `battle-pokemon-skill-cleanup.ts` | cleanup assert + removed-skill filtering (A.7 step 2, B.1, B.3) |
| `battle-evolution-helpers.ts` | `parseSpeciesEvolution`, `isTemporarySpecies`, `evolutionItemNames`, `planEvolutionAbilities` (B.6, C.13) |
| `battle-mega-helpers.ts` | `isMegaSpecies`, `isMegaItemCategory`, `isMegaDeviceName`, `stripMegaPreviewCard` (B.2, B.3, C.10–C.12) |
| `item-progression.ts` — `spendItemPoints` | Italian spending errors to reuse verbatim where shapes match: `Imposta prima il rango per applicare un incremento permanente.`, `Punti disponibili o campo non validi.`, `Limite dell’attributo non configurato o superato.` (note: progression.php uses its own variants — prefer the C-section strings for this API) |
| `inventory.ts` — `bag()`, `Item`, `appendInventory`, `changeEquipment`, reservations | mega devices list, technical/evolution item matching and consumption, held-item clearing (C.9, C.10, C.13; A.6 CAS) |
| `rules.ts` | `settings` load (defenseMode, technicalMoves), validation patterns (B.1, B.3) |
| `trainer-editor.ts` | ItemProgression shape, `vitals`, equality-guard save pattern, derived trainer stats (B.1, A.6) |
| `pokemon-editor.ts` — `assignments()`, `dexFields`, `loadPokemon`, `project()` | card load/projection, known moves, skill filtering, TP snapshot (B.3, D.3) |
| `roster.ts` — `sheet()`, `projectRoster` | live roster values (TP, will, held items, campaign-derived bonuses) (B.1, B.3) |
| `training.ts` | `TRAINING_POINTS_MAX`, history-row idiom `as-training:${campaign}:${row.id}` (receipt-adjacent patterns) (D.2) |
| `activity-day.ts` — `activityDay()` | `activityDay` payload field + membership→trainerId resolution (B.3, A.2) |
| `battle-equipment.ts` | held gear resolution order (roster overrides profile) (D.3) |
| migrations `0023`, `0067`, `0008`, `0007`, `0071`, `0075`, `0068`, `0010`, `0006`, `0072`, `0081`, `0063`, `0022`, `0046`, `0001` | schema anchors cited in D.3/D.5/D.6 |

Receipt precedents to stay consistent with: `battery_receipts`, `crafting_receipts`, `as_operations.request_key`+`payload_hash` — the progression API deliberately keeps trainer receipts **inside the profile** (PHP parity, zero migration) and pokemon receipts **in `pokemon_training_history`** (existing table).

---

## F. Smoke-test scenarios (post-implementation checklist)

1. **Envelope/permissions**: anonymous → auth failure; member opening another trainer's sheet → 403 `Questa scheda appartiene a un altro allenatore.`; unknown trainer id → 404 `Allenatore collegato non disponibile.`; pokemon of another trainer → 404 `Pokémon non disponibile.`; master opening any sheet → 200.
2. **Revision**: POST with stale `X-Pokelar-Context-Revision` → 409 `CONTEXT_STALE`; archived member POST → 403 `CAMPAIGN_ARCHIVED`; archived member GET → allowed.
3. **GET shape**: `/api/progression/me`, `/trainer/:id`, `/pokemon/:id` all return `{ok:true,progression}`; pokemon payload contains every B.3 key with the panel's expected types (`ProgressionPanel.tsx:45–78`); trainer payload has `megaDevices`/`megaDevice` and **no** `points`/`history`.
4. **Skill gating**: pokemon `values.skills` never contains empathy/medicine/throw/weapon/crafts/lore/science/cooking; trainer skills never contain channel/charm/clash; `skillCleanupRequired` true for a card with removed skills, and `allocate` on it → `Competenze storiche da riconciliare (MC02). Nessun punto è stato modificato.`
5. **Idempotency**: same `requestId` twice on trainer → second call `{ok:true,alreadySaved:true}` with **no** double mutation (profile byte-identical); same on pokemon → history row count unchanged; same id with different actor stamp → 409 `RECEIPT_NOT_AVAILABLE`; `requestId` of 11 chars or with `!` → 409 `Richiesta priva di identificativo.`; trainer `requests` capped at 100 after 105 distinct posts.
6. **Concurrency**: two simultaneous `allocate` posts with the same snapshot → exactly one succeeds, the other retries or gets 409 `CONTEXT_STALE`; TP balance never double-spent (verify `points_after` sequence in history).
7. **Rank flow**: `rank_up` without `fromRank` → 409 `Il rango è cambiato o non ha un avanzamento disponibile.`; pokemon rank > owner rank → 409 `Il Pokémon non può superare il rango dell’allenatore.`; successful `rank_up` spends `rankCost`, raises `pending` by the rank delta, sets `freeMoveRank`; `finish_rank_up` clears it.
8. **Limits**: `allocate` past a limit → 409 `Limite superato per str.` (interpolated); attribute without limit → `Manca il limite di un attributo. Chiedi al Master di configurarlo.`; `limits` on a **pokemon** route → 409 `Operazione Pokémon non valida.`; `retrain` on a **trainer** route → 409 `Operazione allenatore non valida.`
9. **TP**: `learn` with cost > balance → 409 `Training Points insufficienti.`; `expectedCost` mismatch → `Il costo è cambiato. Riapri la scheda.`; `award` of 0 → `Variazione TP non valida.`; history `balance` matches roster TP after each write.
10. **Legacy guard**: POST `train_start` (any phase) → 409 `Usa Allenamento nelle Attività Secondarie.`; action outside the allowlist (e.g. `debug`) → 503 `CAM_ROUTE_NOT_READY`.
11. **Battle block**: pokemon inside a draft/active/paused encounter → any POST → 409 `Rimuovi il Pokémon dalla lotta in preparazione o concludi l’incontro.`; active temporary form → `Attendi la fine della trasformazione temporanea.`
12. **Mega**: `preview_mega` without `speciesId` → 409 `Seleziona una forma Mega.`; unverified form → `Forma Mega priva di associazione verificata.`; `configure_mega` with partial budget → `Distribuisci tutti i punti Mega previsti dal Rango.`; `preview_mega` performs zero writes (profile/history unchanged, no audit row); `equip_mega_device` with a non-device inventory id → 409 `Scegli un dispositivo compatibile presente nell’inventario dell’Allenatore.`, with `null` clears `megaDevice`, and GET nulls a `megaDevice` absent from `megaDevices`.
13. **Evolution**: `prepare_evolution` twice → `Ritira la richiesta in attesa prima di selezionare un altro ramo.`; wrong `previewToken` → `La scheda è cambiata. Riapri l’anteprima evolutiva.`; `evolve` by non-master → 403 `Operazione riservata al Master.`; successful evolve: card species fields rewritten, abilities plan applied, item consumed (held-mode clears hold fields), `readyEvolution` cleared, history row carries `changes`; `cancel_evolution` after `prepare_evolution` refunds the paid cost.
14. **Known moves**: teaching a known move → 409 `Il Pokémon conosce già questa mossa.`; filling all slots without `forgetMoveId` → `Scegli una mossa da dimenticare e verifica il limite di mosse conosciute.`; `knownMoves` in GET reflects learned entries only, in slot order.
15. **History**: after a mixed session (award + learn + rank_up), pokemon GET `history` returns ≤20 rows DESC with `{action,delta,balance,createdAt}`; `train_roll`-shaped legacy rows never appear (D1 never writes them); trainer GET has no `history` key.
16. **Audit/receipts**: every successful POST appends one `audit` row `progression_<action>`; failed validations append none and leave profile/bags/history byte-identical.

— End of spec. —