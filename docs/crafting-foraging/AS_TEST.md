# R05 — Test di accettazione Attività Secondarie v3.1
I test CF precedenti restano in TEST.md. Questa matrice integra i cinque adattatori e il ledger. Eseguire end-to-end solo su ambiente isolato e dopo i gate R00–R04; non dichiarare collaudo dalla sola prova pura.
| ID | Scenario | Atteso |
|---|---|---|
| A01 | Giorno canonico 0 e clock nullo | 0 valido; nullo blocca nuove operazioni, non inventa giorno |
| A02 | Due PG con budget 8, uno spende 3 | residui 5 e 8 |
| A03 | Master modifica budget individuale e attiva tutti/singolo | permessi server, altri PG non alterati |
| A04 | Master riduce budget sotto speso | rifiuto o rettifica esplicita, storico intatto |
| A05 | Chiudi e riapri stessa giornata | residuo identico, niente refill |
| A06 | Giorno successivo | budget nuovo, storico precedente intatto, niente credito residuo |
| A07 | Finestra chiusa, shortcut/map/API diretta | nuovi avvii bloccati, no mutazioni |
| A08 | Preview/rifiuto/annullamento prima inizio | zero UT e zero risorse |
| A09 | Crafting no_roll e tiro fallito | stesso costo previsto, nessun reroll gratuito, nessuna scarica batteria per UT/uso modulo |
| A10 | Foraging zero successi e raro disabilitato | costo UT, no premio; filtri e nucleo blocklist |
| A11 | E18 loot fisso | approvazione Master per raccolta, no UT implicite, non chiama Foraging |
| A12 | Riposo Extra a residuo 3 | 3 UT narrative, nessun effetto automatico su PS, Will, clock o batteria (nessuna ricarica da riposo) |
| A13 | Collaborazione valida 2 UT | +1 dado, 2 UT entrambi, un solo output |
| A14 | Aiutante senza consenso/UT/presenza | blocco atomico, nessun addebito parziale |
| A15 | Aiuto multiplo e Pokémon non pertinente | max un bonus allenatore e uno Pokémon, requisito alternativo non cumulato; niente ledger Pokémon |
| A16 | Aiutante contemporaneamente in altra attività/battaglia | blocco/revalidazione, non doppia partecipazione |
| A17 | Doppio click/retry dopo timeout | una receipt e un costo per persona; hash differente 409 |
| A18 | Cambio giorno/finestra/stato Entità dopo preview | nuove esecuzioni respinte, replay storico valido |
| A19 | Rollback a metà addebito multi-PG/inventario | nessun saldo/capacità/output parziale |
| A20 | Cambio conto/client stale, CAS Borsa | nessuna sovrascrittura risultati server |
| A21 | UI desktop/mobile | unico menu cinque voci, budget individuale, Console esistente, gate SILPH |
| T01 | Selezione N Pokémon distinti propri | costo 2×N; duplicato o owner diverso rifiutato |
| T02 | Richiesta libera e rifiuto Master | niente costo/TP/tentativi |
| T03 | Master definisce prove per ciascun Pokémon | attributo/skill/difficoltà/modificatori autorizzati, non editabili dal PG |
| T04 | PG prova non autorizzata o su Pokémon altrui | 403/404, nessuna mutazione; legacy masterActions non allentata |
| T05 | Primo avvio, retry, prova trainer | addebito 2 UT una sola volta per Pokémon |
| T06 | Pokémon primo tentativo fallisce, secondo riesce | prova trainer, stessa prova Pokémon |
| T07 | Due fallimenti Pokémon | terminale failed, nessun TP/Will, costo rimane |
| T08 | Prova Pokémon riesce, trainer zero successi | TP pari alla difficoltà, bonus come successi |
| T09 | D3 e 4 successi trainer | 7 TP; low 3 TP |
| T10 | Disobbedienza alta | rifiuta, nessun avvio/addebito |
| T11 | Pokémon già allenato oggi, anche fallito/trasferito | blocco, niente doppia sessione |
| T12 | 2 Pokémon, uno riesce e uno fallisce | 4 UT se entrambi iniziati, risultati indipendenti |
| T13 | Will dopo successo e al cap | +2 entro cap per Pokémon riuscito; trainer al massimo +2 una volta al giorno al primo successo (AS14 approvata) |
| T14 | Modalità digitale/manuale/successi | stesso risultato dato stesso numero successi; zero valido, assente/overflow/face 7 respinti |
| T15 | Cambio modalità o retry di prova terminale | nessun nuovo RNG/TP, replay identico |
| T16 | Interruzione dopo avvio | addebito e tentativi conservati, regia riprende/chiude senza reroll, no rimborso automatico |
| T17 | Sessioni legacy di test al cutover AS15 | eliminare stato training e marker giornaliero, nessuna ripresa/mapping legacy; TP/Will/storico contabile e altre chiavi invariati |
| T18 | Award/bonds/rank/mosse/evoluzione | nessuna nuova autorità PG, regressioni assenti |
| R01 | Riparazione configurata costo 1/2/3/altro positivo | costo Master, stesso attempt Entità, non recipe parallela |
| R02 | Minigioco o prova | uno solo, non tiro aggiuntivo; azione semplice senza tiro |
| R03 | Esito minigioco prima conferma | nessuna mutazione mondo/inventario definitiva |
| R04 | Master applica conseguenze e componenti | atomico, una volta; consumo/installazione/restituzione secondo ENT |
| R05 | Retry/reset o doppio ingresso | nessun doppio debit stesso attempt, nuovo tentativo nuovo costo quando autorizzato |
| R06 | Interazione esplorativa REPAIR | nessuna UT implicita, scope Moduli invariato |
| R07 | Entità fuori luogo/guasta cambiata/partecipante in battle | revalidazione, niente bypass |
| R08 | Portatile senza bersaglio canonico | nessun sistema usura implicito; scope da concordare |
## Casi supplementari v3.1 (runtime da eseguire)
| ID | Scenario | Atteso |
|---|---|---|
| T19 | Quattro training riusciti stesso trainer/giorno | 8 UT, TP per ciascuno, trainer +2 totale entro cap, ciascun Pokémon +2 entro cap |
| T20 | Primo training fallisce, successivo riesce | fallimento non usa recupero, primo successo +2 trainer |
| T21 | Primo successo trainer al cap o a max-1, poi spende Volontà | recupero 0/1 al primo, marker giorno impostato; nessun recupero aggiuntivo o credito |
| T22 | Due trainer distinti nello stesso giorno | guardie giornaliere indipendenti |
| T23 | Giorno 0, poi nuovo giorno canonico | 0 distinto da null; un recupero al giorno, nessun bypass legacy |
| T24 | Retry stessa receipt o ID nuovo per training già terminato | niente TP/Will duplicati, mismatch payload 409 |
| T25 | Concorrenza tra due completamenti trainer stesso giorno | guardia atomica, massimo +2 complessivo; DB reale due connessioni |
| T26 | Start simultanei stesso Pokémon/giorno e cessione | uno solo addebita 2 UT; slot giornaliero indipendente da owner |
| T27 | Cutover con training attivo/completo/fallito e marker legacy | rimuovere soltanto due chiavi previste, non importare sessioni, nessun addebito |
| T28 | Cutover con progressione JSON nulla/invalida | null preservato, invalido fail-closed e rollback |
| T29 | Seconda esecuzione cutover dopo nuovo training | marker migrazione impedisce cancellazione dei dati nuovi; nessun mutamento |
| T30 | TP, Will, rango, mosse, award/allocazioni e storico misto | invarianti prima/dopo cutover; non TRUNCATE pokemon_training_history |
| T31 | Vecchia richiesta di training pre-cutover dopo attivazione | non ripristina sessione né assegna ricompensa; nuovi avvii solo flusso AS |
| T32 | Errore storage tra start/UT e tra TP/marker/receipt | rollback completo, nessuna ricompensa o addebito parziale |
| T33 | Identico requestId di attori distinti; hash diverso stesso attore | scope attore, replay identico, collisione semantica rifiutata |
| T34 | Revision obsoleta dopo altro tentativo/avvio | nuova operazione respinta, receipt storica rimane leggibile |

## Prototipo isolato
`node docs/crafting-foraging/prototypes/test-as-reference.mjs` riproduce le funzioni pure. Eseguita in questa consegna la stessa funzione test in ambiente JS del connettore: 251 assert superati. Non eseguito il file Node nel checkout, né DB, API, UI, PHP, RNG, lock reali o migrazioni. I comandi sono sintetici/trusted: il prototipo non è un'autorizzazione, non accettare identità, pool, hash, esiti digitali o approvazioni dal client. Il limite di recupero trainer già conservato nella v3.0 è ora approvato esplicitamente AS14. Per la v3.1 sono state eseguite le esatte funzioni del supplemento `node docs/crafting-foraging/prototypes/test-as-training-cutover.mjs` in ambiente JS del connettore: 723 assert superati, 96 combinazioni di quattro sessioni con successi/fallimenti e Will iniziale 0–5. Il runner Node nel checkout non è stato eseguito in questa chat. Il supplemento simula cutover selettivo idempotente, start+debit+slot e completion+TP+Will+marker+receipt atomici su copie di stato, revision e scope attore. Non è prova di concorrenza DB né migrazione reale; input sintetici normalizzati. Totale 63 scenari AS runtime (47 precedenti aggiornati +16); da eseguire, non equivalgono agli assert puri.
