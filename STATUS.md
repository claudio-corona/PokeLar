# PokeLar — STATUS

- Ultimo aggiornamento: 29 dicembre 2026
- Branch: `cloudflare`
- Agente: Qwen Coder locale (assegnazione del proprietario)
- Commit di riferimento: base `dbd0820` (sincronizzazione fast-forward; task 3–4 su `c0e4ec1`, task 5 su `7e59e29`, task 6–7 su `f53a79f`)

## Task attivo

3.02 · Completare allenamento e attività — porting backend del modulo Training (S01) da PHP/MariaDB a Workers/D1, secondo `cloudflare/TRAINING_IMPLEMENTATION_STATUS.md`. Catalogo, validazione subject/unused, trainingPool, motore sessioni (start/advance/reconcile + begin_locked + lock lifecycle), roll (dadi, Pushing Fate, recovery Willpower, TP + storico) e request/decide (batch/entries) completati; prossimo punto incompleto: rotte POST in `activities-router.ts`. Nessuna modifica a PHP, MariaDB o presentazione. Nessun deploy. Le dipendenze di 3.02 (3.01, 1.04) restano con Codex; il proprietario ha assegnato comunque il porting del Training a questo agente.

## Ultimo lavoro completato

Codex · 2.02, base d53846a. Accendilotta per #681 con scelta Master prima del turno, limiti della forma, difese e PS condivisi. I PS temporanei vengono assorbiti per primi, solo il danno eccedente rimane sulla scheda a fine scena. Verificati in SQLite permessi, menu, replay, cambio round, danno e rilascio. Da collaudare selvatici e D1. Restano Banco, Stato Zen, Gelofaccia e Sciamefusione.

Codex · 2.02, base 3be1548. Pancialterna su #877 in fine round, proiezione della forma temporanea e tipo di Ruota d’Aura per le mosse ammesse dal catalogo. Verificati replay, ritorno e chiusura in SQLite. CI catalogo su MariaDB superata (16.511 righe). Restano Banco, Stato Zen, Gelofaccia, Accendilotta e Sciamefusione.

Codex · 2.02, base ee6cf55. Catalogo forme 0081 con gruppo incrementale battleForms e controllo di coerenza. Strumenti tenuti collegati alle chiavi esatte. Risoluzione locale verificata per forma base, variante, assenza e ambiguità. Da collegare ai cambi di forma e ai ripristini.

Codex · 2.02, base d62a11e. Torre di Comando usa il planner commander-and-shields per scansione, scelta e rilascio, con le scritture protette dello scontro. Verificati singolo, multiplo, permessi, replay, danni e chiusura in SQLite. Restano forme, selvatici da collaudare e staging D1. CI 1.06 su copia MariaDB: 15.115 righe, due effetti senza allenatore conservati separatamente. Restano 106 media senza verifica nella conversione differita.

Codex · 1.06, base 5f51db9. Migrazione 0080 per conservare gli effetti privi di collegamenti validi senza riattivarli. Confronto degli ID per campagna e diagnostica aggregata. Restano da verificare media e staging.
Codex · 1.04 su 47f4dce. CI con 15.113 righe, 30 oggetti, scostamenti residui su effetti e media. Il manifest privato conserva gli effetti non proiettati e verifica la presenza del contenuto dei media per campagna. Nessun recupero automatico di autorizzazioni e nessuna riattivazione.
Codex · 1.04 e 1.06 su 2afd860. Migrazione 0079_campaign_history.sql e gruppo campaignHistory per registro, effetti conclusi, riepilogo campagna e origini di distribuzione. Collegati dashboard, registri Master e preflight in sola lettura. Nessuna attivazione di vecchie scorte o effetti. Restano bind e associate in 3.06, file di origine e prova D1. TypeScript e smoke SQLite superati.
Codex · 1.04 e 1.06 su fe019d2. Aggiunti conteggi nella transazione di export, controllo dei proprietari e confronto in sola lettura --audit-staging. Verifiche sintetiche SQLite con proprietario e contenuto R2 discordanti. Mancano estratto completo e token locale per il confronto remoto. Lo storico con perimetro diverso resta separato dai conteggi attivi.
Codex · 1.06 su fa5ee0e. Collegati POST e PATCH strumenti della console ai modelli D1 di raccolta e distribuzione. Gli inventari già consegnati conservano le proprie copie. Collegati elenco, invito, assegnazione PG e revoca in /admin/users. Migrazione 0078_pending_members.sql necessaria prima del Worker. TypeScript e smoke SQLite superati, verificata anche la migrazione con riferimento media esistente e utente revocato. Nessuna applicazione remota. Restano verifica D1 e conteggi storici.
Codex · 1.06 su ca92d6a. Impatto limitato ai dati migrati, conteggio dei file distinti per chiave R2, cancellazione esclusa. Lettura dei sei cataloghi e modifica dei testi di cinque con controllo revisione e audit. Test TypeScript e Worker SQLite superati. Servono 0077_catalog_metadata.sql e import incrementale catalogMetadata prima della verifica in staging. Restano scritture strumenti e confronto dei conteggi storici.
Codex · 1.06 su 78e598e. Migrazione D1 0076_platform_access.sql necessaria prima del nuovo Worker. Inviti e verifica Google, stato account e ruolo, nomina e revoca Master, audit e creazione idempotente di campagne vuote con movimento bloccato. Verificati TypeScript, smoke SQLite con Google simulato, revoche, conflitti, ultimo Admin e ultimo Master, import sintetico nel vecchio formato. Nessuna modifica remota D1. Restano riconciliazione storica e verifica Google reale.

Qwen · 3.02 (request/decide) su base `f53a79f`. `cloudflare/training.ts`: `trainingRequest` — richiesta multi-Pokémon gratuita (trainer-only, ≤50 id, description ≤1000, hash comando 'training-batch', replay per request_key, assert_idle senza esclusione training, anchor batch con guard EXISTS su membership/finestra/budget/scorta/PG/battle/operazioni aperte + entry gated, race → replay o contextChanged); `trainingDecide` — master-only (entryId/revision guard nell'UPDATE, approval rivalidato forma+subject+unused+test, audit 'as.training.decide' gated changes() nello stesso batch). Path legacy pre-cutover (progression train_request) fuori perimetro: dipende da 3.01. Tipi nuovi in training-types.ts. `tsc --noEmit` exit 0.

Qwen · 3.02 (roll: Willpower + TP + storico) su base `7e59e29`. `cloudflare/training.ts`: `trainingRoll` — validazione comando (invalidTest/invalidFate), dadi digital/manual/successes con i messaggi cf_roll esatti, transizioni di fase pokemon→trainer/failed/complete, pushFate (pool<1 → 409 prima dei vitali; vitali hp/will <1 → 409; will snapshot shape PHP) combinato in un unico UPDATE roster con la recovery giornaliera (+2 Volontà per soggetto, marker `lastTrainingRecoveryDay` accanto ai valori live del roster — 3.01 non portata, migrazione futura), TP con cap 4294967295 e riga `pokemon_training_history` (request_id deterministico, ON CONFLICT DO NOTHING). Engine esteso con `SessionApplyContext.command` e `SessionApplyOutcome.guards` (guard EXISTS revisione roster aggiunto in coda all'anchor). `draw` esportato da foraging-resolve.ts. `tsc --noEmit` exit 0.

Qwen · 3.02 (session engine) su base `dbd0820`. `cloudflare/training.ts` + `training-types.ts`: motore R05.1b — `trainingSessionStart` (anchor batch con tutte le precondizioni come guard EXISTS, begin_locked con debit budget e refresh control sibling, control con revision budget post-debit, link entry, step 0, INSERT `pokemon_training_locks`), `trainingSessionAdvance` (replay per request_key, latest step/control/giorno/finestra/partecipazione/battle, callback apply con guard slot step, scritture terminali operation/participant/lock DELETE nello stesso batch) e `trainingMasterReconcile` (master-only, resume/force_close con regole PHP, audit 'as.reconcile'). Nuovi errori: sessionContextChanged, commandNotNormalized, deviceUnavailable. Contratti verificati rileggendo campaign_activity_sessions.php 50-177 e campaign_activity_control.php 88-167; `tsc --noEmit` exit 0.

Qwen · 3.02 (subject/unused/pool) su base `75aa8db`. `cloudflare/training.ts`: `trainingSubject` (PG, roster attivo non-riserva con HP>0, posizione follow/stay alla stessa location, guard battle via `trainerInBattle`+`scene_battle_subjects`, obbedienza da rank_index con diff 0→none / 1→low / altrimenti → 409), `trainingUnused` (caricata/eseguita/impegnata oggi → 409) e `trainingTest` (forma test, trait proiettati da profilo card o roll sheet, skill canoniche strette 12/17, bonus grado ≥6, pool 0..50). Helper catalogo (`pokemonAttributes`, `trainerAttributes`, chiavi skill) ora condivisi; `entryChoices` riusa `trainerAttributes`. Errori e messaggi allineati al PHP (campaign_activity_training.php 69-128, progression.php 153-189/720-728). `tsc --noEmit` exit 0; rebase su `75aa8db` (Codex 1.06) senza conflitti sul codice; push `6f410aa..c0e4ec1` verificato.

Qwen · 3.02 (catalogo) su base `3670160`. `cloudflare/training-catalog.ts`: GET `/activities/training` e `/admin/activities/training` con dayFromHour, window/budget default PHP, guard subject/unused/battle/posizione, proiezione sessione per-entry (incl. `sessionAuthMissing` per operazione avviata senza control) e choices master. Archivi trainer non controllato (nessun flusso CF imposta is_archived; precedente activity-day.ts). Cutover omesso per decisione (solo ready path). Rebase su 5 commit di Codex senza conflitti (fix PK 0075 non incidente sul codice). `tsc --noEmit` exit 0; push `3670160..0f5b66d` verificato. Dubbi §7 del documento di stato chiusi.

Codex · 1.06 su 3670160. Router Hono platform dopo autenticazione e prima della selezione campagna. Letture account, campagne, membri, conteggi e audit del ciclo di vita. Archiviazione e riapertura con revisione e vincoli su lotte, sinergie e Master. TypeScript e smoke Worker superati. Il vecchio export include solo account attivi verificati e appartenenze visibili in sessione. Riconciliare le altre prima della parità completa.
Codex · 1.04 su base 7f2138e. Controllo dei vincoli SQLite e ripresa di --append-media con verifica dei riferimenti esistenti prima delle scritture. Prova sintetica locale su resources con due invii, una riga e un solo PUT. MIME discordante respinto. Su base bd8e0bf recuperati anche immagini e ricevute CAMERA differite. Verificato localmente il doppio invio senza duplicati e il rifiuto di un proprietario discordante. Manca confronto reale D1 e R2. Nessuna scrittura remota sui dati.

Codex · 1.03 su base 6da5ffb. Logout esplicito Worker con revoca del singolo bearer e controllo revisione al consumo del ticket. TypeScript e smoke Worker superati con Google simulato, due campagne, archivio, media, riuso ticket e scadenza. Resta la prova reale dopo ricarica completa. Il bearer resta solo in memoria e offline la revoca remota non è garantita.

1.01 · Codex, base `34fbb81`. Push limitati alla verifica. D1 e stock richiedono avvio manuale esplicito, come descritto in [staging](cloudflare/README.md). YAML e Bash controllati, percorsi con e senza token simulati senza scritture remote.

Fondazione Training pubblicata: migrazione D1 `0075_training.sql` (motori sessioni as_*, tabelle training, storico), contratti `training-types.ts` (tipi D1, errori PHP esatti, limiti) e note di stato. Sincronizzazione con il branch remote completata (rebase su `e65a5fc`, 10 commit di Codex integrati senza conflitti; numerazione migrazioni verificata: 0075 libero). TypeScript `tsc --noEmit` exit 0 prima e dopo il rebase. `.npm-cache/` escluso dal versionamento.

## Lavoro ancora da completare

Secondo `cloudflare/TRAINING_IMPLEMENTATION_STATUS.md` §6: request/decide (batches/entries), rotte POST in `activities-router.ts`, verifica di parità finale.

## Verifiche eseguite

Qwen · `tsc --noEmit -p cloudflare/tsconfig.json` exit 0 (post-request/decide); contratti confrontati rileggendo campaign_activity_training.php 96-147 (request/decide), campaign_activity_training_api.php 75-104 (montaggio rotte + path legacy pre-cutover fuori perimetro), campaign_activities.php 48-101 (scope/root/require_current) e campaign_activity_operations.php 63-104 (command_hash/assert_idle); CHECK as_training_entries per stato 'requested' verificati su 0075; due fix in revisione (cast description, activitiesClosed vs secondaryClosed). Nessuna esecuzione applicativa, migrazione remota o deploy.

Qwen · `tsc --noEmit -p cloudflare/tsconfig.json` exit 0 (post-roll); contratti confrontati rileggendo campaign_activity_training.php 170-212 (roll), activity_will.php 6-62 (push_fate/fate_roll/recovery) e campaign_cf_rules.php 52-66 (cf_roll); ordine dei bind dell'anchor advance con guard roster ricontato; un fix (approval_json `??'null'` colonna nullable). Nessuna esecuzione applicativa, migrazione remota o deploy.

Qwen · `tsc --noEmit -p cloudflare/tsconfig.json` exit 0 (post-session engine); contratti confrontati rileggendo campaign_activity_sessions.php 50-177 (projection, append, start/advance), campaign_activity_control.php 88-167 (master_reconcile resume/force_close), battle-activity-operations-helpers.ts (canonical/request key) e locations.ts 441-443 (trainerInBattle); ordine dei bind delle tre ancore ricontato statement per statement; merge fast-forward su `dbd0820` senza conflitti sul codice training. Nessuna esecuzione applicativa, migrazione remota o deploy.

Qwen · `tsc --noEmit -p cloudflare/tsconfig.json` exit 0 (post-training.ts); contratti confrontati rileggendo campaign_activity_training.php 69-128, campaign_activity_scene_guard.php 4-27 e progression.php 153-189/289-299/720-728 (guard soggetto, unused, forma test, pool, obbedienza); chiavi skill 17/12 verificate contro PHP `progression_skill_keys`. Nessuna esecuzione applicativa, migrazione remota o deploy.

Qwen · `tsc --noEmit -p cloudflare/tsconfig.json` exit 0 (post-catalogo e post-rebase); contratto catalogo confrontato con campaign_activity_training_api.php, campaign_activities.php e campaign_activity_sessions.php (read_day, window/budget default, projection, suspended, sessionAuthMissing); push `3670160..0f5b66d`, SHA remoto verificato. Nessuna esecuzione applicativa, migrazione remota o deploy.

Codex · Corretto il doppio PRIMARY KEY di 0075 rilevato dalla CI su 3195896. Verificate 75 migrazioni SQLite in memoria e foreign_key_check. Nessuna applicazione remota.

`git status -sb`, fetch e rebase su origin/cloudflare; confronto numerazioni migrazioni D1 (nessun conflitto: remote a 0074); `tsc --noEmit -p cloudflare/tsconfig.json` exit 0 (baseline e post-rebase); push verificato `e65a5fc..f071a2c`. Nessuna esecuzione applicativa, migrazione remota o deploy.

## Blocchi e problemi aperti

- Dipendenze formali di 3.02 (3.01 schede/progressione, 1.04 riconciliazione dati) ancora TODO presso Codex; il porting procede su autorizzazione diretta del proprietario e non tocca i loro file.

## Prossimo task consigliato

Completare 3.02 (Training: rotte POST in activities-router.ts e verifica di parità finale). Codex prosegue con 1.06, verifica conteggi; per 1.04 resta la verifica su copia completa.