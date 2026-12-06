# PokéLar — Luoghi: integrazioni e responsabilità condivise

> Revisione documentale 1.1: applicare [DECISIONI.md](DECISIONI.md) A1–F20, approvate il 6 dicembre 2026. Le specifiche tecniche restano proposte da validare.

> v0.1 | 6 dicembre 2026 | Contratti concettuali da allineare con le chat competenti.
> Fonti: [LUOGHI.md](LUOGHI.md) §§4,11–12, [AUDIT.md](AUDIT.md) §§6–7, [DATABASE.md](DATABASE.md) §§5–12.

## 1. Fonte di verità

| Dato | Sistema proprietario | Luoghi |
|---|---|---|
| Identità PG/PNG | trainers | Referenzia, proietta secondo permessi. |
| Identità/esemplare Pokémon, proprietà, salute, slot | trainer_pokemon e sistemi competenti | Referenzia, posizione e stato esplorazione. |
| Posizione fisica, visibilità esplorativa | Luoghi | Fonte canonica; accesso server per altri domini. |
| Stato operativo terminale/macchinario | Entità, contratto da definire | Mostra POI e stato derivato. |
| Contenuto e permessi documenti | ARCHIVE | Riferimento, nessuna concessione implicita. |
| Quantità e possesso oggetti | Inventario/location_loot | Raccolta transazionale, nessuna seconda borsa. |
| Capacità moduli, analisi e risultati | Moduli/Sinergie | Fornisce contesto e bersagli, non risolve prove. |
| Stato combattimento e regole | Combattimenti | Non importa turni o motore tattico. |

```mermaid
flowchart TD
  L[Luoghi: contesto fisico e visibilita] --> E[Entita: interazioni e stato]
  L --> M[Moduli e sinergie: analisi]
  L --> B[Combattimenti: partecipanti]
  E --> M
  E --> L
  B --> L
  L --> I[Inventari e ARCHIVE]
```

Le frecce sono dipendenze concettuali, non chiamate API o sincronizzazione bidirezionale di copie dei dati.

## 2. Entità / Terminali–Macchinari

**Verificato nell'audit:** `/rocket/terminal` è una funzionalità specifica del Modulo Nero con cartella e documenti; non prova l'esistenza di un registro generale di entità. `LUOGHI.md` riporta il progetto di unificare Terminale-Silph con PokéLar; il catalogo e le interazioni dettagliate non sono approvati da questa chat.

**Contratto da concordare (D04):** identificativo stabile della singola entità fisica, relazione con POI e posizione canonica, sistema che possiede stato/azioni/requisiti, accesso autorizzato, evento o invalidazione quando cambia stato. Un terminale collocato non va copiato in un POI autonomo; se il POI è collegato, `state_label` non è una seconda fonte. Una porta controllata da entità ha un solo stato operativo: il link usa stato effettivo derivato, non una seconda serratura indipendente. Il nome e la descrizione del POI possono rappresentare ciò che è osservabile, senza esporre il nome segreto della scheda. E16: PokéLar accede a un terminale a distanza nella stessa stanza, rispettando requisiti. E17: Pokémon proprio presente selezionabile come soggetto di interazione fisica; non trasmette automaticamente informazioni o aggira E16.

Esempio non canonico: il Master colloca il POI «Generatore», associato all'entità G. REPAIR modifica G attraverso il sistema competente; Luoghi rilegge lo stato autorizzato. Se G governa un accesso, la policy concordata consulta G quando viene tentato il passaggio. Nessuna concatenazione automatica di circuiti richiesta dalla baseline Luoghi. Finché il contratto manca, implementare soltanto POI e link autonomi; non inventare FK o tabelle Entità.

## 3. Moduli e Sinergie

Nel commit di audit `docs/module-synergies.md` dichiara operative DEX+RADAR, DEX+MED, SCAN+REPAIR, CAMERA+TRACE; otto MAP rimandate. Registro comune `public/api/module-synergies.json`; `synergy_routes.php`, `PlayerSynergies.tsx`, `MasterModules.tsx` e UI attuali sono punti di riuso. Non introdurre risposte o operazioni duplicate.

| Modulo | Contesto possibile (non nuova capacità approvata) |
|---|---|
| MAP | Planimetrie precedenti conosciute e autorizzate tramite MAP (non ARCHIVE); informazioni spaziali ulteriori secondo specifica. Luoghi = planimetria corrente senza MAP. |
| RADAR | Presenze rilevabili secondo regole del modulo, anche se non visibili fisicamente. |
| SONAR | Contesto spaziale/cavità autorizzate. |
| DEX / MED | Riferimento esemplare/soggetto, non nuova scheda. |
| SCAN / REPAIR | Bersaglio POI/entità e accesso alle interazioni compatibili. |
| CAMERA / TRACE | Immagini e tracce; rispettare ARCHIVE, privacy e origini. |
| Altri | Nessuna capacità nuova in assenza di specifica della chat competente. |

Contratto minimo server (nomi logici, non funzioni approvate): risoluzione di contesto fisico per attore autenticato, risoluzione bersaglio stabile con autorizzazione, disponibilità azioni/capacità per modulo installato, restituzione risultato pubblico dal motore esistente, invalidazione proiezione se cambia il mondo. I nomi `worldGetContext`, `moduleGetCapabilities` ecc. elencati in LUOGHI §11 sono proposte pregresse da coordinare, non endpoint. Non usare la proiezione PG visiva come unico filtro di rilevamento tecnico: una sinergia può rivelare dati specificamente autorizzati senza rendere automaticamente visibile l'intera entità.

**MAP/CAMERA legacy:** `fetchPublishedLocationsFromDb` alimenta entrambi; preservare immagini autorizzate e adattare caricamento protetto. Se serve compatibilità singola mappa, derivare prima autorizzata dal nuovo archivio. CAMERA non viene migrata a planimetria. Non consentire raccolta diretta, anche in presenza, senza autorizzazione Master; niente accesso a originali tramite vecchie rotte. Consultazione precedente soltanto tramite MAP. Le otto sinergie MAP non sono parte di questo pacchetto.

## 4. Combattimenti

Riutilizzare il principio di proiezione di `pokelar_battle_projection` e polling/revisione di `usePlayerBattle`, non il motore battaglia. Il combattimento conosce schede reali; Luoghi mantiene posizioni e identificazioni esplorative individuali. L'anonimato in combattimento non è automaticamente una ACL di esplorazione e viceversa. Proposta D05: mantenere posizione canonica in Luoghi e trattare `battle_profile_json.location` testuale come legacy/nota, non seconda posizione modificabile. Non migrare testo a FK per deduzione.

| Evento | Comportamento funzionale approvato D13–D15 |
|---|---|
| Avvio battaglia | Pulsante live, seleziona presenze esistenti; zone/distanze gestite da Combattimenti. |
| Battaglia attiva | Sospendere azioni esplorative dei partecipanti; gli altri PG continuano. |
| Fine battaglia | Restituire controllo senza reset delle posizioni o identità. Master regola posizione finale. |
| Cattura | Flusso esistente aggiorna proprietà; catturato nella Pokéball del nuovo proprietario. |
| Fuga | Pokémon/PNG rimosso dalla scena, scheda preservata. |
| KO | Resta presente finché il Master non interviene. |
| Richiamo / ancora in campo | Richiamato resta nella ball; ancora in campo resta fuori. |
| Cambio proprietario/riserva | Revocare vecchi comandi e riconciliare stato: contratto tecnico ancora da definire. |

La chat Combattimenti deve validare agganci, transazioni e rappresentazione; i comportamenti funzionali sono approvati. Nessuna nuova simulazione tattica.

## 5. Inventari, ARCHIVE e media

`location_loot` esistente resta fonte di raccolta; verifica posizione, visibilità, accessibilità e autorizzazione Master specifica dentro transazione con lock inventario/loot. Ogni richiesta PG resta pendente fino ad approvazione; nessuna eccezione per loot libero o legacy. Coordinare coda, assegnazione e retry con Inventari. Niente nuova quantità da `item_id` del POI. Il PATCH Master del flag raccolta va trattato come correzione esplicita e coordinato con Inventari; non duplica o sottrae quantità in automatico. ARCHIVE conserva assegnazioni e copia documenti: la presenza di un documento in un POI non concede il diritto di leggerlo/copiarlo. Il sistema competente assegna o autorizza quando previsto. Il Modulo Nero mantiene la propria policy.

Media: riuso `media_assets` e file storage, originali protetti, endpoint autorizzati e redazione server. Verificare `fetchAuthorizedMediaBlobUrl` (oggi specifico ARCHIVE) prima di estenderlo con allowlist interna. Non inviare segreti in URL o file names; proteggere anche immagini usate da altri moduli.

## 6. Console Master e coordinamento globale

Preparazione ed editor appartengono all'archivio della campagna; gestione live alla Sessione in corso. Riutilizzare autenticazione, selettori e stile della Console, senza implementare una dashboard parallela. La chat globale coordina struttura definitiva, migrazioni, priorità e assegnazione dei file condivisi.

**D09 (concorrenza):** stabilire ordine comune dei lock fra runtime Luoghi, campagna, combattimenti, entità e inventario; verificare i lock attuali prima di scegliere. Le mutazioni che attraversano più domini devono aggiornare le fonti competenti e invalidare la proiezione nello stesso commit o tramite meccanismo affidabile concordato. Niente chiamate remote o rendering immagini sotto lock. Non fissare un ordine incrociato senza ispezionare tutte le route.

## 7. Checklist di allineamento per la chat globale

| Dipendenza | Esito da ottenere prima della relativa fase |
|---|---|
| D04 Entità | Identità, FK/associazione, proprietario dello stato, controller link. |
| D05 Combattimenti | Posizione legacy, sospensione azioni, cattura/fuga/cambio proprietà. |
| D06 MAP | Mappa principale, proiezione protetta, consultazione vs presenza; nessuna sinergia inventata. |
| D07 Inventari | Raccolta contestuale e correzione amministrativa. |
| D08 Media | Supporto rendering, storage sicuro, limiti e migrazione immagini. |
| D09 Trasversale | Contratto di invalidazione, ordine lock, idempotenza, integrazione API. |
| Console Master | Collocazione delle due viste senza duplicazione. |

L'assenza di un accordo non blocca le fasi indipendenti di archivio/mappe; blocca la specifica integrazione non definita. Registrare decisioni approvate in LUOGHI e documenti tecnici; nessuna nuova feature implicita.
