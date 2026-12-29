# PokeLar 5.0 · Piano di rilascio

Il turno corrente è in [STATUS](STATUS.md). L’ordine segue sicurezza, dipendenze e parità funzionale. Il proprietario autorizza il passaggio dalla Fase 0 alle attività operative e separatamente la produzione.

TODO da iniziare o parziale · IN_PROGRESS in lavorazione · IMPLEMENTED codice presente da verificare · DONE obiettivo verificato · BLOCKED prerequisito esterno mancante. La dipendenza indica l’ordine di chiusura. Un task DONE riguarda soltanto il criterio indicato.

## 0 · Organizzazione

| ID | Task e obiettivo | Dipende da | Agente | Stato | Criterio di completamento |
|---|---|---|---|---|---|
| 0.01 | Consolidare documenti, responsabilità e priorità | — | Codex | DONE | Markdown censiti, riferimenti locali validi, diff solo documentale sulla base GitHub |

## 1 · Cloudflare e dati

| ID | Task e obiettivo | Dipende da | Agente | Stato | Criterio di completamento |
|---|---|---|---|---|---|
| 1.01 | Verificare che un push non autorizzato alla scrittura non alteri staging | 0.01 | Codex | DONE | Separazione fra controllo e operazioni remote approvata. Verificati i percorsi con e senza token, inclusi migrazioni e stock |
| 1.02 | Confermare l’ingresso modulare Worker | 0.01 | Codex | DONE | Ispezionati i 15 router registrati, middleware e risposta 501 senza inoltro PHP. Esclusa la parità delle singole API |
| 1.03 | Verificare isolamento e sessioni Google | 1.01, 1.02 | Codex | IMPLEMENTED | Login dopo refresh, revoca, contesto scaduto, archivio, lettura media e ticket sync provati con ruoli e campagne diversi. Controlli locali superati, manca OAuth reale dopo ricarica completa |
| 1.04 | Riconciliare dati D1 e copertura R2 | 1.03 | Codex | IN_PROGRESS | Migrazioni, marcatori, proprietari, conteggi, riferimenti e file confrontati su copia autorizzata. Ripetizione senza duplicati. Verificati localmente reinvio media, CAMERA e confronto sintetico. Registro e scorte storiche verificati in CI. Restano effetti esclusi, copertura media e audit su copia completa |
| 1.05 | Recuperare libreria audio esclusa dal dump | 1.04 | Codex | BLOCKED | Fonte completa autorizzata disponibile, tracce, parti e mixer riletti e confrontati in staging |
| 1.06 | Chiudere la parità amministrativa | 1.03 | Codex | IN_PROGRESS | Richieste effettive di account, campagne, membri, cataloghi e gestione Master raggiungono handler autorizzati senza 501. Isolamento tra campagne richiesto. Verificate letture amministrative e ciclo attiva/archiviata, verificati inviti, ruoli, revoche e creazione idempotente. Impatto parziale in sola lettura e metadati collegati. Scritture strumenti e gestione locale dei membri verificate in SQLite. Dashboard, registro e conteggi storici collegati, effetti esclusi conservati separatamente (0080). Restano verifica media e collaudo D1 |

## 2 · Regole e Battle Organizer

| ID | Task e obiettivo | Dipende da | Agente | Stato | Criterio di completamento |
|---|---|---|---|---|---|
| 2.01 | Validare interpretazioni e cataloghi Pokérole | 1.04 | Codex | BLOCKED | Pagine autorizzate o decisioni del proprietario disponibili per i punti dubbi. Scostamenti classificati in GAME_RULES |
| 2.02 | Collegare Torre di Comando e abilità di forma | 1.03 | Codex | IN_PROGRESS | Torre di Comando collegata al Worker. Chiavi forma e risoluzione per numero Pokédex disponibili (0081). Pancialterna collegata a fine round. Accendilotta con scelta Master, statistiche e PS condivisi verificata localmente. Restano le altre forme e collaudo D1. Confrontati i due planner. Abbinamento singolo e multiplo, bonus, danno, vincolo e rilascio atomici senza dati altrui |
| 2.03 | Verificare danni, reazioni e automazioni | 1.04 | Codex | IMPLEMENTED | Precisione, quattro danni, difese, area progressiva, Volontà, rinuncia, fine round e registro concordano nei casi approvati |
| 2.04 | Completare risoluzione e persistenza delle battaglie | 2.01, 2.02, 2.03 | Codex | TODO | Profili richiesti per mosse, abilità, strumenti, condizioni, cattura e Mega risolti dal Worker. Rientro, doppia conferma e fine scena preservano schede e inventari |

## 3 · Funzioni esistenti

| ID | Task e obiettivo | Dipende da | Agente | Stato | Criterio di completamento |
|---|---|---|---|---|---|
| 3.01 | Completare schede, progressione ed evoluzioni | 1.04, 1.06 | Codex | TODO | PG, PNG e Pokémon salvabili con limiti ed eccezioni. Punti storici conservati, anteprima e decisione Master disponibili su D1 |
| 3.02 | Completare allenamento e attività su schema D1 0075 | 3.01 | Qwen (assegnato dal proprietario) | IN_PROGRESS | Porting backend del Training completato e parità verificata (§6 elementi 1-10 di cloudflare/TRAINING_IMPLEMENTATION_STATUS.md; tsc exit 0, nessuna verifica D1/runtime). Restano il dominio riparazione e l'integrazione raccolta/crafting per il criterio completo |
| 3.03 | Verificare Borsa, squadra e sopravvivenza | 1.04 | Qwen | IMPLEMENTED | Trasferimento, dosi, equipaggiamento, Centro Pokémon, pasti, riposo ed effetti temporizzati verificati su entrambe le viste |
| 3.04 | Chiudere Luoghi, Entità e SILPH LIVE | 1.03, 1.04 | Codex | TODO | Copertine, accessi, spostamenti, contenitori, terminali, enigmi e macchinari richiesti funzionano. LIVE oscura sul server e mantiene posizione e diritti |
| 3.05 | Verificare moduli, CAMERA e sinergie | 3.03, 3.04 | Qwen | IMPLEMENTED | Prove con attributi reali, acquisizione CAMERA, DEX, COM, ARCHIVE e NOTE riescono solo per destinatari ammessi. Replay senza doppi effetti |
| 3.06 | Chiudere distribuzione e dispositivi | 1.06, 3.03 | Codex | TODO | Associazioni pregresse riconciliate o escluse con approvazione. Slot, batterie e assegnazioni coerenti tra server e dispositivo |
| 3.07 | Collaudare Regia Audio e sincronizzazione | 1.05, 3.04 | AI Studio | IMPLEMENTED | Mixer, libreria, monitor locale, luogo e battaglia riprendono correttamente dopo riconnessione su Master e giocatore |

## 4 · MapStudio 2D

| ID | Task e obiettivo | Dipende da | Agente | Stato | Criterio di completamento |
|---|---|---|---|---|---|
| 4.01 | Verificare provenienza e diritti delle risorse 2D e 3D | 0.01 | Qwen | BLOCKED | Proprietario conferma fonti e permessi per sprite, modelli, animazioni e versi effettivamente utilizzabili |
| 4.02 | Creare mappe in PokeLar con vista 2D | 3.04, 4.01 | AI Studio | TODO | Mappa creata, salvata e riaperta con sprite nello stile di Rosso Fuoco. Posizioni e visibilità corrispondono a Luoghi |

## 5 · MapStudio 3D

| ID | Task e obiettivo | Dipende da | Agente | Stato | Criterio di completamento |
|---|---|---|---|---|---|
| 5.01 | Rappresentare la scena in 3D | 4.02 | AI Studio | TODO | Stessa scena in prima persona con luce dinamica, modelli nello stile di Scarlatto, idle, camminata e verso, senza rivelare soggetti nascosti |

## 6 · Living World

| ID | Task e obiettivo | Dipende da | Agente | Stato | Criterio di completamento |
|---|---|---|---|---|---|
| 6.01 | Integrare movimento di PNG e Pokémon | 5.01 | AI Studio | TODO | Movimento coerente in Regia e viste autorizzate anche dopo ricarica, senza duplicare lo stato di Luoghi |
| 6.02 | Gestire eventi ambientali dinamici | 6.01 | AI Studio | TODO | Trappole, incendi, allagamenti, frane e modifiche ambientali osservabili nelle viste previste, secondo decisioni approvate |

## 7 · Stabilizzazione e rilascio

| ID | Task e obiettivo | Dipende da | Agente | Stato | Criterio di completamento |
|---|---|---|---|---|---|
| 7.01 | Collaudare l’intera applicazione e il ripristino | 2.04, 3.02, 3.05, 3.06, 3.07, 6.02 | Codex | TODO | Flussi reali per ruolo su desktop e touch, isolamento, carico, recupero D1/R2 e autonomia da PHP verificati. Nessun blocco di rilascio aperto |
| 7.02 | Effettuare il passaggio autorizzato | 7.01 | Codex | TODO | Approvazione esplicita, backup, dati finali riconciliati, CI positiva, controllo post-rilascio e ritorno alla versione precedente praticabile |

## Post 5.0

Valutare la dismissione degli strumenti di conversione e delle procedure Cloudways dopo la finestra di ripristino. Ogni ampliamento richiede una nuova decisione del proprietario.
