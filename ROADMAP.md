# PokeLar 5.0 · Migrazione Cloudflare

Obiettivo unico: tutte le funzioni esistenti e approvate devono funzionare stabilmente su Cloudflare senza dipendenze operative da PHP, MariaDB o Cloudways. Nessuna espansione.

Le direttive vincolanti di [AGENTS](AGENTS.md) si applicano a tutte le attività: nessun nuovo file di test automatici, caso automatico durante la normale implementazione, mock, fixture o infrastruttura di testing; nessun documento operativo aggiuntivo come attività ordinaria. Usare verifiche esistenti pertinenti, TypeScript, build e collaudo funzionale in staging; i riferimenti storici a smoke, fixture e planner descrivono lavoro già svolto, non prescrivono di crearne altri.

Le quattro macrofasi attive procedono in parallelo. Codex, Google AI Studio e Qwen locale possono scegliere qualsiasi task libero seguendo [AGENTS](AGENTS.md). Le dipendenze riguardano solo le operazioni che richiedono davvero il risultato indicato. Controllare le prese in carico in [STATUS](STATUS.md).

TODO disponibile anche se parziale · IN_PROGRESS preso in carico · IMPLEMENTED implementato da verificare · DONE criterio verificato · BLOCKED prerequisito mancante · DEFERRED congelato e non assegnabile.

## 0.00 — Organizzazione e consolidamento del progetto

| ID | Task e obiettivo | Dipende da | Stato | Criterio di completamento |
| --- | --- | --- | --- | --- |
| 0.01 | Consolidare documenti, responsabilità e priorità | — | DONE | Markdown censiti, riferimenti locali validi, diff solo documentale sulla base GitHub |

## 1.00 — Completamento della migrazione Cloudflare

| ID | Task e obiettivo | Dipende da | Stato | Criterio di completamento |
| --- | --- | --- | --- | --- |
| 1.01 | Verificare che un push non autorizzato alla scrittura non alteri staging | 0.01 | DONE | Separazione fra controllo e operazioni remote approvata. Verificati i percorsi con e senza token, inclusi migrazioni e stock |
| 1.02 | Confermare l’ingresso modulare Worker | 0.01 | DONE | Ispezionati i router registrati, middleware e risposta 501 senza inoltro PHP. Esclusa la parità delle singole API |
| 1.03 | Verificare isolamento e sessioni Google | 1.01, 1.02 | DONE | Login dopo refresh, revoca, contesto scaduto, archivio, lettura media e ticket sync provati con ruoli e campagne diversi. 0084 normalizza la revisione campagna importata come decimale. Ripristino dopo ricarica verificato in Chromium con workerd e Google simulato per Master e giocatore. Il proprietario ha confermato il ripristino con login Google reale e ricarica in staging su 14362bb |
| 1.04 | Riconciliare dati D1 e copertura R2 | — | DONE | Contenuti aggiornati in staging dal dump privato. Verificate 38 mappe complete e 74 oggetti R2. Ritratti PG e PNG collegati alla Regia Master. Stato sessione e autorizzazioni preservati. |
| 1.05 | Verificare il nuovo caricamento audio manuale | — | DONE | Caricamento, salvataggio e rilettura su workerd con D1/R2 locali e 23 riferimenti senza file verificati. Ricollegamento manuale da Libreria. Il proprietario ha confermato il funzionamento in staging dopo la correzione `05aadbd` |
| 1.06 | Chiudere la parità amministrativa | — | IMPLEMENTED | Icone strumenti e ritratti Master migrati. Richieste effettive di account, campagne, membri, cataloghi e gestione Master raggiungono handler autorizzati senza 501. Isolamento tra campagne richiesto. Verificate letture amministrative e ciclo attiva/archiviata, verificati inviti, ruoli, revoche e creazione idempotente. Impatto parziale in sola lettura e metadati collegati. Scritture strumenti e gestione locale dei membri verificate in SQLite. Dashboard, registro e conteggi storici collegati, effetti esclusi conservati separatamente (0080). Restano verifica media e collaudo D1. Consegna Qwen locale: CRUD cataloghi Master (`{species,natures,moves,move-properties,abilities,items}` + `DELETE /:id`) e acquisti Borsa/mensa (contratto di distribuzione a nome dismessa, 409 senza effetti collaterali) implementati e verificati con smoke del Worker e TypeScript. Scritture inventario (`PATCH/DELETE /api/admin/inventory/:id`), private workspace (`POST /admin/private-workspace/roll` + `PUT .../notes`, 0083) e pulizia campagna (`POST /admin/campaign/cleanup`: conferma, ambiti, transizioni di reset, guardie di ritenzione e isolamento verificati) completati con smoke dedicati. Famiglie Luoghi/Entità (scritture luoghi, `/admin/requests`) rimandate per sovrapposizione con 3.04 in corso. Completamento Qwen locale: archiviazione allenatori (`PATCH /api/admin/trainers/:id/archive`, flag in `trainer_sheets` con ricevute audit) e inserimento strumenti dal catalogo alla borsa dell'allenatore (`POST /api/admin/trainers/:id/inventory`, parità PHP: modello univoco, impilabilità, registro dosi, CAS borsa e bundle ricostruito) verificati con TypeScript e smoke |
| 1.07 | Verificare copertura API e indipendenza | — | IMPLEMENTED | Centro richieste Master e registro sessioni collegati al Worker. Verificare le viste montate su staging, inclusi i cataloghi durante la sincronizzazione, prima di confermare la copertura completa. |
| 1.08 | Sicurezza, staging e multiplayer | 1.03 per le prove autenticate | DONE | [Guida al collaudo](docs/COLLAUDO_CLOUDFLARE.md). Worker e D1 verificati in staging, accessi anonimi respinti. SILPH LIVE confermato dal proprietario con una planimetria caricata in staging. Permessi, isolamento, asset privati, Durable Objects e riconnessione verificati su workerd con tre connessioni e due campagne. Immagini storiche in 1.04 |
| 1.09 | Provare migrazione finale e ripristino (già 7.01) | 1.04, 1.05 con traccia di prova | IMPLEMENTED | Procedura completa di backup, import D1 e R2 su copia, verifica contenuti, ripristino e ritorno alla versione precedente documentata in docs/DATABASE.md con comandi wrangler 4.50.0 verificati; conversione e import `--check` già provati in CI a ogni push. Resta l'esecuzione isolata su copia di staging in ambiente autorizzato. |
| 1.10 | Passaggio in produzione (già 7.02) | Criteri di rilascio | TODO | Solo con approvazione esplicita del proprietario. Backup, dati finali riconciliati, CI positiva, controllo post-rilascio e ripristino disponibile |

## 2.00 — Consolidamento del motore Pokérole 3.0

| ID | Task e obiettivo | Dipende da | Stato | Criterio di completamento |
| --- | --- | --- | --- | --- |
| 2.01 | Validare interpretazioni e cataloghi Pokérole | — | IN_PROGRESS | Decisioni A–E approvate in docs/GAME_RULES.md. Etichetta su Grazia anche nella scheda Pokémon. Regola B verificata su prove Entità e area privata Master. Restano gli altri chiamanti e i cataloghi. Scostamenti classificati in GAME_RULES |
| 2.02 | Collegare Torre di Comando e abilità di forma | — | IMPLEMENTED | Torre di Comando collegata al Worker. Chiavi forma e risoluzione per numero Pokédex disponibili (0081). Pancialterna collegata a fine round. Accendilotta con scelta Master, statistiche e PS condivisi verificata localmente. Gelofaccia verificata in SQLite. Stato Zen verificato localmente per le due varianti. Banco verificato localmente per attesa, arrivo e annullamento. Sciamefusione verificata su due incontri. Restano selvatici e collaudo D1. Confrontati i due planner. Abbinamento singolo e multiplo, bonus, danno, vincolo e rilascio atomici senza dati altrui |
| 2.03 | Verificare danni, reazioni e automazioni | — | IMPLEMENTED | Precisione, quattro danni, difese, area progressiva, Volontà, rinuncia, fine round e registro concordano nei casi approvati |
| 2.04 | Completare risoluzione e persistenza delle battaglie | 2.01, 2.02, 2.03 | IN_PROGRESS | Collegati i comandi Mega originali e il recupero strumenti. A04 e A05 integrati nei flussi Worker: invio ordini collegato al controllo d'uso del planner (mosse, schivate, contrasti, reazioni, oggetti, cattura e manovre), eventi di resolve con i campi di registro del PHP e messaggi italiani verbatim; blocco d'uso verificato end-to-end su SQLite. Profili richiesti per mosse, abilità, strumenti, condizioni, cattura e Mega risolti dal Worker. Rientro, doppia conferma e fine scena preservano schede e inventari. Verificati localmente effetti Master multi-bersaglio, immunità, attrazione, Piedisvelti e recupero Volontà. TypeScript e suite smoke verdi. Planner conforme a `check_move_usage` PHP senza il blocco pending_action all’invio (modello a prenotazione: pendini accodati, limiti al roll/risoluzione); smoke ri-allineati ai confini di turno PHP. Il react dopo azioni terminate è riprodotto dal budget del planner con il messaggio originale; i 501 per effetti Master restano volutamente riservati al Master fino ai cataloghi autorevoli. Restano la prova multiutente e il collaudo D1 su staging. |

## 3.00 — Completamento e stabilizzazione delle funzionalità esistenti

| ID | Task e obiettivo | Dipende da | Stato | Criterio di completamento |
| --- | --- | --- | --- | --- |
| 3.01 | Completare schede, progressione ed evoluzioni | — | IN_PROGRESS | PG, PNG e Pokémon salvabili con limiti ed eccezioni. Punti storici conservati, anteprima e decisione Master disponibili su D1. Presa in carico Qwen locale: rotte `GET/POST /api/progression/{me,pokemon/:id,trainer/:id}` (gap 1.07) — payload GET e pipeline POST implementate su schema D1 `item_progression` (13 azioni con gate, ricevute e CAS; `train_*` in cutover). Sheet Mega nel payload GET completata in `cloudflare/progression-evolutions.ts` (catalogo → opzioni → validazione profilo → anteprima → riepilogo; blocco lotta condiviso con le azioni POST); azioni POST `preview_mega` e `configure_mega` implementate sulla stessa pipeline (ricerca opzione verificata, validazione profilo, anteprima pura, salvataggio in `megaProfiles` con ricevuta). Candidati di evoluzione (B.6) nel payload GET in `cloudflare/progression-evolution-options.ts` (contratto PHP `pokemon_evolution.php`: opzioni, requisiti, piano, anteprima e token). Azioni POST `prepare_evolution`, `cancel_evolution` e `evolve` implementate sulla stessa pipeline (ramo verificato con token anteprima, costo TP, richiesta in attesa e rimborso, consumo strumento con CAS borsa, record proiettato e abilità sostituiti). TypeScript e suite smoke completa (114 file) verdi. Fixture di evoluzione nello smoke `cloudflare/progression.smoke.mjs`: candidati GET (specie senza dati di evoluzione → lista vuota), validazione ramo e token anteprima, gate costo TP su evolve e prepare (PHP :421), gate Master, prepare/pending/cancel senza rimborso, evolve con errore strumento e consumo pietra con CAS borsa, record proiettato, abilità sostituite e storico. Corretta in `planEvolutionRequirements` la resa delle chiavi condizioni assenti (prima `undefined` produceva un requisito mossa spurio). Resta il collaudo D1 su staging |
| 3.02 | Completare allenamento e attività su schema D1 0075 | 3.01 per la progressione | IN_PROGRESS | Sette rotte REPAIR su 0082 verificate localmente. Tiri con Volontà su 0085 e inviti e revisioni crafting su 0087 integrati. Registro sessioni e storico di allenamento e REPAIR implementati su 0089, da collaudare in staging. Collaudare riparazione su D1 e verificare raccolta e crafting multiutente. |
| 3.03 | Verificare Borsa, squadra e sopravvivenza | — | IMPLEMENTED | Trasferimento, dosi, equipaggiamento, Centro Pokémon, pasti, riposo ed effetti temporizzati verificati su entrambe le viste |
| 3.04 | Chiudere Luoghi, Entità e SILPH LIVE | — | IMPLEMENTED | ACCESS usa il componente del profilo terminale. Anteprima PG e vincolo di selezione terminale NERO implementati. Collaudo staging da completare. Cambio e rimozione copertina verificati in SQLite per immagini validate. Verificati vincoli puzzle documentali e filtri LIVE per POI e contenitori in SQLite. Accessi, spostamenti, contenitori, terminali, enigmi e macchinari richiesti funzionano. LIVE oscura sul server e mantiene posizione e diritti |
| 3.05 | Verificare moduli, CAMERA e sinergie | 3.03, 3.04 | IN_PROGRESS | Prove con attributi reali, acquisizione CAMERA, DEX, COM, ARCHIVE e NOTE riescono solo per destinatari ammessi. Replay CAMERA autorizzato nel luogo corrente, senza doppi effetti. ARCHIVE conserva i permessi di inoltro |
| 3.06 | Chiudere distribuzione e dispositivi | 1.06, 3.03 | IMPLEMENTED | Associazioni pregresse riconciliate o escluse con approvazione. Slot, batterie e assegnazioni coerenti tra server e dispositivo Verificare bind e associate. Consegna Qwen locale: azioni `bind`/`associate` in `cloudflare/distribution-admin.ts` sul contratto PHP `campaign_distribution.php` (fingerprint, conferma scorta illimitata, corrispondenza articolo, riconciliazione con revisione, snapshot senza secondo saldo), colonne origine in `scene_distribution_stock` con migrazione 0088 ed esportatore `cloudflare/distribution.php` allineato. Percorso giocatore verificato nello smoke dedicato `cloudflare/distribution-legacy.smoke.mjs` (stazioni legacy escluse, bind idempotente, associate con riconciliazione esplicita e duplicato). Coerenza slot/batterie/assegnazioni implementata in `cloudflare/devices.ts`, da verificare su D1 LIVE |
| 3.07 | Collaudare Regia Audio e sincronizzazione | 1.05, 3.04 | IMPLEMENTED | Monitor locale separato dal mixer. Da collaudare la ripresa di libreria, mixer, luogo e battaglia dopo riconnessione su Master e giocatore |
| 3.08 | Collaudo finale applicativo (già 7.01) | 2.04 e 3.01–3.07 per chiudere | TODO | Flussi reali per ruolo su desktop e touch, carico, riconnessione e uso simultaneo verificati. Nessun blocco aperto |

## Criteri di rilascio

Prima di 1.10 servono tutte le funzioni attive utilizzabili, regole approvate rispettate e blocchi risolti. Verificare build, TypeScript, controlli esistenti pertinenti, collaudo funzionale in staging, API Worker, sicurezza, multiplayer, migrazione e recupero dei dati D1 e degli asset R2. L’assenza di test dedicati non blocca il rilascio e non richiede autorizzazioni per crearli: non crearli. L’applicazione deve funzionare senza il backend precedente. L’approvazione esplicita del proprietario è obbligatoria. Mantenere il vecchio ambiente per il ripristino. Valutarne la dismissione insieme agli strumenti di conversione solo dopo verifica, finestra di ripristino e autorizzazione esplicita separata.

## SVILUPPI FUTURI — CONGELATI

Nessun agente può prendere in carico attività DEFERRED. Conservare requisiti e codice esistente senza ampliarlo. Intervenire solo se indispensabile per compilazione, sicurezza o funzionamento attuale. Serve lo sblocco esplicito del proprietario anche a migrazione conclusa. I riferimenti storici 7.01 e 7.02 sono stati trasferiti in 3.08 e 1.09–1.10 per il rilascio.

### 4.00 · MapStudio 2D

| ID | Task e obiettivo | Dipende da | Stato | Criterio di completamento |
| --- | --- | --- | --- | --- |
| 4.01 | Verificare provenienza e diritti delle risorse 2D e 3D | 0.01 | DEFERRED | Proprietario conferma fonti e permessi per sprite, modelli, animazioni e versi effettivamente utilizzabili |
| 4.02 | MapStudio 2D ed editor delle mappe | 3.04, 4.01 | DEFERRED | Mappa creata, salvata e riaperta con sprite nello stile di Rosso Fuoco. Posizioni e visibilità corrispondono a Luoghi |

### 5.00 · MapStudio 3D

| ID | Task e obiettivo | Dipende da | Stato | Criterio di completamento |
| --- | --- | --- | --- | --- |
| 5.01 | Rappresentare la scena in 3D | 4.02 | DEFERRED | Stessa scena in prima persona con luce dinamica, modelli nello stile di Scarlatto, idle, camminata e verso, senza rivelare soggetti nascosti |

### 6.00 · Living World

| ID | Task e obiettivo | Dipende da | Stato | Criterio di completamento |
| --- | --- | --- | --- | --- |
| 6.01 | Integrare movimento di PNG e Pokémon | 5.01 | DEFERRED | Movimento coerente in Regia e viste autorizzate anche dopo ricarica, senza duplicare lo stato di Luoghi |
| 6.02 | Gestire eventi ambientali dinamici | 6.01 | DEFERRED | Trappole, incendi, allagamenti, frane e modifiche ambientali osservabili nelle viste previste, secondo decisioni approvate |

| 6.03 | Ulteriori funzionalità ed espansioni | — | DEFERRED | Perimetro da definire solo dopo approvazione esplicita |
