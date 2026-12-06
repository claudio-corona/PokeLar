# Audit codice — baseline main 3d1639b76ff0a2d1e677357e7620b6295a6f3456
Verifica via connettore GitHub, non clone. main verificato di nuovo il 2026-12-06. Riferimenti linee sulla baseline, ricontrollare sul futuro HEAD.

| File / riferimento | Evidenza | Intervento |
|---|---|---|
| src/components/MasterAdminModal.tsx 892–949 | page iniziale Allenatori, menu due gruppi 917–919, Battaglia full screen con ritorno Allenatori 901–909 | Aggiungere Dashboard e navigazione, ritorno origine; non riscrivere editor. |
| stesso 355–445 | ResourceEditor condiviso Pokémon/selvatici; filtro 398 include label,row.nameEn,detail,row.species,row.dexNumber; sort 399; tabella 435–443 Nome/Dettagli/Apri | Solo colonna condizionale e azioni. Adeguare colSpan vuoto. |
| stesso 673–743, 774–779, 880–887 | TrainerEditor, fetch dettaglio, progressione; squadra con nested ResourceEditor | Vista rapida condivisa anche nella squadra; conservare form e progressione. |
| src/App.tsx 555–587 | DiceSimulatorModal e MasterAdminModal distinti; isMaster da user.role | Scope account e mount/cleanup, niente dipendenza da slot PG per tiro libero. |
| src/components/CampaignTime.tsx 168–210 | /api/admin/campaign, revision, fasi da 8 ore, pasto, effetti | Riuso; nessun secondo clock o UT. |
| src/components/MasterModules.tsx 239–324 | moduli, risposte, sinergie, operazioni | Shortcut; nessuna modifica logica Moduli. |
| src/components/PokemonCardStats.tsx 24–119 | attributi/derived, gruppi skill, skillBonus, callback onLaunchCustomDice | Riuso; non duplicare visualizzazione e formule. |
| src/data/encyclopediaData.ts 1884–1967 | explain/resolvePokeroleMoveDicePool, parser formule, null non risolvibile, alternative | Riserve base. Non confondere fallback videogioco con dati regolamento. |
| src/components/DiceSimulatorModal.tsx 143–199, src/utils/moduleRollStore.ts | 4–6; narrativa modulo, saveModuleRoll e log cloud legato al modulo | NON usare flusso modulo per tiro Master. |
| public/api/progression.php 607–621 | pokelar_roll_pool random_int(1,6), 1–50, successi >=4; training_pool include rank bonus | Riuso RNG, non duplicazione. Chance valuta 6 separatamente. |
| public/api/index.php 238–245; bootstrap.php 206–258 | dispatcher /admin/ passa pokelar_require_master; account id | Endpoint privati solo sotto guardia esistente. |
| public/api/admin_routes.php 379–422 | GET /admin/dashboard già esistente: conteggi, account pendenti, log, campagna | Non sovrascrivere né confondere con nuova UI Live. |
| stesso 1063–1090, 212–344 | lista e GET singolo Pokémon già disponibili; projection, forme, mosse/abilità, skill, note | Dettaglio puntuale via ID, evitare N+1, stato battaglia da proprietario dominio. |
| src/services/cloudDbClient.ts 530–536, 680–700, 989–1004, 1037 | trainer list/detail, Pokémon, archive, locations; bootstrap 44–64 | Riusare API; per file ARCHIVE fetchAuthorizedMediaBlobUrl già presente. |
| src/types/pokelar.ts 121–200,239–277,356–402,686–700,746–767 | tipi PokemonMember, TrainerStatus, ArchiveDocumentEntry, CloudTrainerBundle, LocationEntry, AdminTrainerListRow | ID stabili, niente nomi come chiavi. |
| src/data/pokeroleSkills.ts 36–49 | trainer groups contengono empathy/medicine, pokemonSkillGroups include entrambe | Eliminare solo dalle liste Pokémon. |
| public/api/progression.php 60–64,103–129,196,315–350,521–526,615–621 | allowlist, normalizzazione, generazione, distribuzione, scritture, training | Correzione trasversale MC-02; validazione server non solo UI. |
| public/api/admin_routes.php 1134,1228,1378; public/api/db_ops.php 1396 | skills_json salvato/proiettato direttamente | Filtro, validazione e bonifica pregressa; verificare import e sync. |
| public/api/pokemon_mega.php 79–95 | build Mega usa progression_skill_keys(true) | Revalidare profili già salvati e temporanei; non riscrivere storico. |
| src/components/AccessGateScreen.tsx 26–52; SilphLogo.tsx | login, logo png esistente | Bonus isolato; non sostituire componente logo globale. |

## Audit del pacchetto precedente
Candidati presenti: MasterLiveDashboard.tsx, MasterQuickView.tsx, MasterLiveCatalog.tsx, MasterLiveTools.tsx, SilphIntro.tsx/css, master_live.php, pokemon_skill_cleanup.php, migrate_pokemon_skills.php, 2026_12_06_master_live.sql, apply_dashboard.py, apply_rules.py, apply_intro.py, test PHP, LEGGIMI/PROMPT. Gli script verificano anchor esatti, default dry-run; il loro uso sul prossimo HEAD non è autorizzato da questo documento. ZIP riesaminato: integrità OK, php -l sui 4 PHP, py_compile sui 3 script e test skill standalone OK. Il precedente pacchetto riportava transpile sintattico dei 5 TSX; non equivale a typecheck. Clone locale fallito per DNS anche ora. Nessuna build, SQL o test runtime/integrazione eseguiti.

## Criticità tecniche da chiudere (non approvazioni implicite)
- Lista Pokémon completa invoca proiezioni per ogni record, dashboard carica anche cataloghi: rischio N+1/latenza; preferire caricamento lazy/paginato, invalidazione dopo modifiche e evoluzioni.
- Preferiti e appunti: evitare esposizione al cambio account, key per uid/id, reset richieste in volo; protezione bozza anche nascondi widget, cambio account, logout, chiusura, refresh; test due tab. Preferiti locali contengono soltanto riferimenti/ordine, valutare privacy degli ID.
- Endpoint tiro candidato accetta pool manuale; non certifica formula né contesto. Aggiungere idempotency key e receipt per retry con risposta persa, limiti/history pagination/retention. Non creare uno storico doppio per azione battaglia.
- Appunti: revisione CAS; conflitto 409 senza perdita bozza; policy retention e backup. Nessun logging payload. Il precedente SQL aveva FK ON DELETE CASCADE: decidere retention e cancellazione account con regia.
- MC-02: alias discordanti, JSON invalido, pending non numerico, allocazione senza skill, valori negativi/non interi, collisioni legacy. Il helper v2 è candidato, non è prova di migrazione completa; revisione necessaria su valori malformati e profili nidificati. Nessun dato storico modificato. Audit di tutti i consumer e test punti/rollback.
- PS/Will, tiri pubblici, drawer multipli, focus, apertura da Battle Organizer e integrazione per record specifico negli editor sono residui. La demo non risolve queste parti.
- Workflow verificato sul ramo docs: deploy-cloudways.yml push solo main/master; non invocare workflow_dispatch. Nessun runtime toccato.
