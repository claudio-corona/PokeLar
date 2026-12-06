# Audit Moduli / Entità
Baseline: main 3d1639b76ff0a2d1e677357e7620b6295a6f3456. Audit statico; schema da database/schema.sql e migrazioni repository, non da una verifica in produzione. Il dump storico è stato consultato solo localmente; non è pubblicato né riprodotto. Nuove strutture Luoghi/Entità non risultano in main alla baseline.

## Modello dati esistente
| Tabella | Campi rilevanti e riuso |
|---|---|
| module_definitions | module_id PK, display_name, description, behavior_type, config_json, is_enabled, is_secret |
| trainer_modules | trainer_id, module_id, is_unlocked, level, equipped_slot; unique trainer/module; FK a trainer e definizione |
| master_module_responses | module_id, trainer_id, trainer_scope_id, successes, success_label, title, description, telemetry, notes, is_secret, is_active; unique module/scope/tier |
| dice_roll_logs | trainer_id, module_id, action_name, dice_count, results_json, successes, outcome, created_at; nessun bersaglio o esito di interazione strutturato |
| locations | id, slug, descrizione, map_image_url, camera_image_url, radar_notes, pubblicazione/riservatezza; appartiene a Luoghi |
| location_loot | location_id, item_id, quantità, is_collected, collected_by_trainer_id; appartiene a Luoghi/Inventario |
| archive_documents / archive_document_assignments | documenti e accessi individuali; riusare, nessuna duplicazione dei file |
| master_dex_target / dex_scan_logs / trainer_pokedex | bersaglio configurato, registrazione, Pokédex; riferimento per il pattern di verifica server |
| synergy_settings / synergy_responses / synergy_operations / synergy_request_replays | migrazione additiva 2026_12_05_module_synergies.sql; non verificata in produzione. Non estendere ora |

ACCESS è un modulo base definito nel catalogo statico BASE_MODULES (src/data/modulesData.ts); non presumere una riga di trainer_modules o uno slot per ACCESS. Nel dump storico sono presenti definizioni dei moduli installabili, non una riga ACCESS. Distinguere accesso al gioco (AccessGateScreen.tsx, autenticazione) da ACCESS in gioco.

## Componenti e API da riutilizzare
- public/api/db_ops.php:157–169 pokelar_equipped_module_level verifica trainer non archiviato, definizione abilitata, sblocco, slot 1–3 e livello 1–3. 214–221 pokelar_can_access_rocket verifica invece possesso e abilitazione ROCKET, non slot; alias NERO/ROCKET. 118–125 pokelar_rocket_folder legge config_json.scanFolder globale. 241 ss. pokelar_fetch_master_bootstrap; 269–313 filtra segreti e risposte inattive, scope generale o trainer, sovrascrittura specifica, notes solo Master.
- public/api/index.php:256–279 GET /master/modules/{id} richiede login e restituisce tiers; non verifica hardware per moduli ordinari, mentre il DEX ha filtro specifico. 738–779 POST /dex/scan valida slot e bersaglio, transazione per log e trainer_pokedex. 781–813 GET/POST /dice/logs: storico personale, esito POST fornito dal client. Non usare quest'ultimo come autorità per mutazioni.
- src/components/touchscreen/MasterResponseCard.tsx:34–164 carica risposte e tira D6 in client; 241–251 mappa 4+ a 4. Le risposte sono generiche per modulo, non per entità. I tiri sono locali prima della registrazione. src/utils/moduleRollStore.ts conserva ultimo tiro per ID modulo in memoria e logga in background; non separa bersagli.
- src/components/MasterModules.tsx, MasterModuleResponses.tsx, MasterModuleSynergies.tsx, TrainerModules.tsx, MasterAdminModal.tsx: Console approvata; riusare editor, storico e UI. Non rifare navigazione.
- src/services/cloudDbClient.ts: fetchMasterModuleFromCloudDb, logDiceRollToCloudDb, fetchAdminModules, fetchAdminModuleOperations, fetchAdminModuleResponses/saveAdminModuleResponse, fetchPublishedLocationsFromDb. PokelarChassis.tsx:433–449 gating UI per moduli installati; 2557–2615 monta schermate operative.

## Riscontri / backlog MOD-01–07
| ID | Evidenza | Rischio / proposta | Priorità proposta |
|---|---|---|---|
| MOD-01 | RepairTouchScreen.tsx mostra diagnostica, guasto, valori e procedura fissi, indipendenti da bersaglio | Rimuovere dati dimostrativi; mostrare stato noto o analisi non ancora eseguita; separare diagnosi e azione | Alta |
| MOD-02 | Risposte storiche contengono titoli/telemetria specifici; MasterResponseCard mostra il tier generico | Testi neutri e dati dell'entità autorizzati; non riscrivere automaticamente risposte personalizzate | Media |
| MOD-03 | MasterResponseCard/moduleRollStore/dice_roll_logs: chiave modulo, non target | Associare nuova interazione a ID entità, attore ed esito; log generico resta disponibile per gioco libero | Alta |
| MOD-04 | db_ops.php:118 e index.php:868–928: folder globale per Modulo Nero | Terminale identificato da entità; documenti e permessi effettivi del terminale, non cartella globale | Alta |
| MOD-05 | RocketTouchScreen.tsx:44–184: nome digitato, ramo speciale per sottostringa, tiro e risultato client | Selezionare entità reale; eventuali eccezioni configurate server, senza pubblicare dettagli narrativi; mutare stato solo tramite Entità | Alta |
| MOD-06 | index.php:896–904 usa $accessSql non definita nel file, dopo il controllo pokelar_can_access_rocket | Correggere query/riuso helper mantenendo revalidazione dentro transazione; test copia autorizzata, revoca concorrente e rollback. Possibile errore in acquisizione; non riprodotto in produzione | Alta |
| MOD-07 | GET tiers non controlla slot come DEX; ROCKET API controlla possesso ma non equipaggiamento; log accetta successi client | Per operazioni su entità validare server attore/slot/permessi, eccezione ACCESS base; non usare un log auto-dichiarato come autorizzazione | Alta |

MOD-06 è difetto statico distinto dalle nuove funzionalità; MOD-01 e MOD-02 sono residui di contenuti dimostrativi, non nuove regole. MOD-03/04/05/07 richiedono coordinamento per non cambiare autorizzazioni e comportamento legacy incidentalmente. Il GET tiers già esclude le note Master: non presentarlo come perdita di note; tuttavia un tier disponibile al client non è protezione sufficiente per un indizio riservato. Le informazioni specifiche di entità devono essere proiettate dopo l'autorizzazione, non preinviate nel template.

## Fuori scope immediato / segnalazioni ai proprietari
- index.php:929–978 GET locations published usa SELECT * e associa loot; POST collect verifica pubblicazione e stato ma non posizione. Già registrato nella regia CF-INT-03: Luoghi/Inventario devono gestire privacy, presenza e raccolta, non duplicare qui.
- CameraTouchScreen.tsx usa immagini pubblicate di luoghi e una galleria iniziale dimostrativa locale; MapRadarTouchScreen.tsx usa luoghi pubblicati e portate UI. Questi non sono sensori di entità; rivedere con Luoghi separatamente.
- DEX/MED mantengono le operazioni esistenti. Non ridefinire esposizione di statistiche, livelli o Pokédex in questo pacchetto.
- Quattro sinergie operative nel registro, non equivalgono a integrazione con entità; non alterare le loro API, tabelle o risultati adesso.
- Nessun nuovo test runtime o MariaDB eseguito per questo audit; verificare nuovamente tutti i riferimenti sulla base effettiva prima dell'implementazione.

Riferimenti permanenti: https://github.com/claudio-corona/PokeLar/tree/3d1639b76ff0a2d1e677357e7620b6295a6f3456 . Il repository pubblico non deve contenere contenuti di terminali, regole narrativamente riservate, note Master, né dati dei giocatori.
