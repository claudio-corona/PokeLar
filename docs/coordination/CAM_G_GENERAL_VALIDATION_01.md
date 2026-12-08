# CAM-G — verbale collaudo generale, 8 dicembre 2026

## Decisione di regia: NO-GO per attivazione multicampagna
Ramo applicativo `work/r00-r01`, commit `686a41807c9171e043311dae443e8caf09d2ddca`. Test aggiunti in questo commit; nessuna modifica alle API applicative. Main invariata a `3d1639b76ff0a2d1e677357e7620b6295a6f3456`. Nessun deploy, nessun accesso o migrazione sul DB di produzione. R01 non avviata.

### Evidenze
- [CI baseline CAM-E](https://github.com/claudio-corona/PokeLar/actions/runs/48032598121): 10/10 job verdi.
- [CI CAM-G](https://github.com/claudio-corona/PokeLar/actions/runs/48036075542): consultare il risultato finale del run; i job mirati r00_backup_upgrade e r00_integration sono conclusi con successo. La CI diagnostica non equivale al gate funzionale.
- [Job migrazione e restore](https://github.com/claudio-corona/PokeLar/actions/runs/48036075542/job/147373056154): CAM-G_UPGRADE PASS, CAM-G_RESTORE PASS, dump logico e manifest storage identici.
- [Job HTTP](https://github.com/claudio-corona/PokeLar/actions/runs/48036075542/job/147373055722): CAM-G_HTTP_SUMMARY: 7 prove, 7 blocchi, activation_allowed=false.
- Nuovi test: `tests/cam_general.php`, estensioni a `tests/r00_backup_upgrade.py` e `tests/r00_integration.py`. Fixture private, MariaDB senza networking, PHP HTTP su loopback, account/asset sintetici.
- Il collaudo confronta le proiezioni legacy di tutte le 44 tabelle presenti (nuove colonne CAM escluse; dati e timestamp legacy inclusi), dry-run, backfill, finalizzazione, rerun e ripristino su copie separate. Verifica ora/revisione, quantità/dosi/held, ricevuta storica, effetto risolto riferito a un item rimosso, grant e co-controllo. Bootstrap Admin verificato separatamente. Non costituisce prova sui dati reali o su tabelle V6 opzionali assenti.

## Blocchi osservati tramite API HTTP
Le due campagne sono state predisposte solo nella fixture additiva, senza abilitare creazione attraverso l'app. Le richieste usano il percorso legacy e intestazioni CAM. Nessun dato reale coinvolto.

| ID | Prova | Risultato osservato | Correzione richiesta |
|---|---|---|---|
| T09_PEERS | GET /trainers/peers | B visibile ad A | Autenticazione/contesto e filtro scope nella directory, poi tutti gli ID/bulk/sync |
| T18_LOCATIONS | GET /locations/published | luogo pubblicato B visibile ad A | scope e ACL prima della proiezione |
| T19_MEDIA | GET /media/asset/:id | media B accessibile ad A | ownership esplicita, ACL, URL e cache |
| T20_COM | GET /admin/com/messages | Master A legge messaggi B | scope anche senza trainer, filtri di canale, writer e unread |
| T14_CLOCK_HUNGER | PUT /admin/campaign/time | batch non isolato | campagna canonica, filtri effetti/fame e lock |
| T15_OTHER_BATTLE | PUT /admin/campaign/time | battaglia B blocca A | gate battaglie limitato alla campagna |
| T07_MEMBERSHIP_REVOCATION | GET /auth/me dopo revoca locale | accesso legacy ancora possibile | claims verificati, membership/revisione, rimozione promozione allowlist al cutover |

I test diagnostici sono progettati per registrare BLOCKED senza trasformare la rilevazione di un difetto in errore del runner. Non contare un job verde come prova di isolamento. Prima della release occorre una suite vincolante in cui ogni scenario di accettazione sia asserito come PASS; nessuna deroga implicita.

## Matrice CAM-T01–40, stato dopo questo collaudo
Legenda: PROVA PARZIALE = evidenza pertinente effettivamente eseguita, ma non l'intero scenario; BLOCCO = difetto di accettazione osservato; APERTO = nessuna prova integrale sufficiente. Nessun scenario dichiarato integralmente certificato per produzione.

| Test | Stato | Evidenza / residuo |
|---|---|---|
| T01 | PROVA PARZIALE | upgrade popolato, 44 proiezioni identiche; dati reali e opzionali da verificare |
| T02 | PROVA PARZIALE | rerun backfill/finalize; operatività reale ancora chiusa |
| T03 | PROVA PARZIALE | fresh e upgrade separati, non confronto completo di ogni percorso installativo |
| T04 | APERTO | ruoli per membership testati nel resolver, stesso login reale A/B mancante |
| T05 | PROVA PARZIALE | Admin senza membership negato nei servizi, HTTP da integrare |
| T06 | PROVA PARZIALE | assegnazioni esistenti, master grant/revoke; onboarding nuovi account e API da fare |
| T07 | BLOCCO | revoca locale non rispettata da /auth/me legacy |
| T08 | PROVA PARZIALE | ultimo Admin/Master protetto nel service; concorrenza reale dedicata da provare |
| T09 | BLOCCO | directory peer senza scope; altri ID e bulk/sync non certificati |
| T10 | PROVA PARZIALE | ownerless conservato, cattura same-scope da integrare |
| T11 | PROVA PARZIALE | chiavi namespace scoped, risoluzione e fallback dei writer da provare |
| T12 | PROVA PARZIALE | helper catalogo, vincoli e review; held/crafting/assegnazione via API aperti |
| T13 | APERTO | H1–16/Distribuzione e receipt actor-specifici non integrati |
| T14 | BLOCCO | fame batch cross-campagna |
| T15 | BLOCCO | battle gate cross-campagna |
| T16 | PROVA PARZIALE | effetto storico con item rimosso preservato nel restore; esecuzione skipped/expire multi aperta |
| T17 | PROVA PARZIALE | cartella scoped/grant preservati; documenti e ACL HTTP aperti |
| T18 | BLOCCO | lista luoghi cross-campagna; link POI/entità/documenti da provare |
| T19 | BLOCCO | media B accessibile; cache/revoca da provare |
| T20 | BLOCCO | lettura COM Master cross-campagna; writer, base/broadcast/tiro da provare |
| T21 | APERTO | chiavi scoped predisposte; resolver NERO/DEX/sinergia non integrato |
| T22 | APERTO | finestre e UT di R05 non implementate nel contesto CAM |
| T23 | PROVA PARZIALE | helper TS per tab/abort/stale, non UI/HTTP integrata |
| T24 | PROVA PARZIALE | audit scope nei servizi, lettura e filtri reali aperti |
| T25 | PROVA PARZIALE | regressione concorrenza R00; trasferimenti/clock multi non provati |
| T26 | APERTO | copia modelli bloccata dal gate |
| T27 | PROVA PARZIALE | browser legacy e regressioni verdi baseline; Console Admin/selector mancanti |
| T28 | PROVA PARZIALE | quarantena, dry run e controlli metadata; fail-closed runtime completo mancante |
| T29 | PROVA PARZIALE | nomina/revoca e capacità Master nei servizi; intero percorso HTTP aperto |
| T30 | PROVA PARZIALE | co-controllo e revoca selettiva nei servizi/restore; writer/CAS/UT/posizione actor-specifici aperti |
| T31 | PROVA PARZIALE | selezione risolta da helper; login/UI selettore e console separate mancanti |
| T32 | PROVA PARZIALE | helper item-access; scritture ufficiali via API da proteggere |
| T33 | PROVA PARZIALE | namespace e item-access; creazione e catalogo UI/HTTP aperti |
| T34 | PROVA PARZIALE | gate copia chiuso; comportamento della futura funzione da provare |
| T35 | APERTO | Distribuzione non integrata |
| T36 | APERTO | snapshot stock/duplicazione Distribuzione non integrati |
| T37 | PROVA PARZIALE | archive/reopen e revisioni dei servizi; UI/API/cache da integrare |
| T38 | APERTO | purge negato dal gate, journal DB/storage e conferma da implementare |
| T39 | APERTO | non implementare clone campagna; verifica finale della superficie API dopo CAM-E |
| T40 | PROVA PARZIALE | dati invariati e regressioni single-campaign; writer multi-campaign ancora aperti |

## Ordine operativo
1. CAM-D runtime: autenticazione/revisioni, contesto obbligatorio per i percorsi gioco, isolamento letture/scritture/clock/COM/media; ripetere sette probe come veri criteri di accettazione, estendere a tutti i percorsi. Conservare comportamento single-campaign durante preparazione, non attivare nuova autenticazione prima del cutover coerente.
2. CAM-E: API e UI, gestione account/campagne e dipendenze; gate creazione/copia/purge chiusi fino a collaudo.
3. CAM-F: implementare i contratti nei domini R03–R05 quando disponibili; non inventare nuovi writer. COM-37/38 restano da recepire prima di R01 come già disposto dall'utente.
4. CAM-G: matrice integrale, concorrenza, browser e restore, preflight privato sui dati reali prima di ogni attivazione. Nessuna autorizzazione di deploy/merge derivante da questo verbale.

**Esito:** fondazione e migrazione sintetica collaudate; applicazione multicampagna NON certificata. CAM-G resta aperta.
