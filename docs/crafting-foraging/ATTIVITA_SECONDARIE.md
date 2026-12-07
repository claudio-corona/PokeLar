# Attività Secondarie — dossier R05 v3.1
Decisioni utente del 7 dicembre 2026 in chat tematica. Baseline documentale precedente CF v2.3, commit 8cec5f73536c138d8b5054145f68b5cf9778c1a4; coordinamento consultato al commit fd744cee40c0c31318e39effe1276448c3c3cb14. Questo dossier estende la cartella di competenza, non sposta gli altri pacchetti. Le nuove approvazioni tematiche sono da recepire nel registro centrale dalla regia. Nessun runtime, SQL, merge o deploy autorizzato.

## Decisioni approvate (AS01–AS15, numerazione locale)
| ID | Decisione |
|---|---|
| AS01 | Budget UT individuale per allenatore; i PG possono agire in parallelo senza planner orario. |
| AS02 | 8 UT per giorno narrativo come default, modificabili dal Master per ciascun PG. |
| AS03 | Master abilita/disabilita Attività Secondarie globalmente e per PG; chiudere/riaprire nello stesso giorno non ricarica UT. |
| AS04 | Allenamento: PG propone liberamente attività e sceglie uno o più Pokémon, costo 2 UT per Pokémon; Master stabilisce sfida e prove di ciascuno, PG lancia. Meccaniche ufficiali complete, NON una sola prova, NON formula TP nuova. |
| AS05 | Una sessione di allenamento per Pokémon al giorno. |
| AS06 | Riparazioni configurate nelle Entità, senza secondo catalogo riparazioni; riuso interazioni esistenti. |
| AS07 | Durata riparazione definita dal Master; modalità semplice, prova o minigioco secondo Entità. |
| AS08 | Riposo Extra narrativo: UT non impiegate diventano riposo narrativo, nessun recupero automatico o tiro, Master decide eventuali effetti. |
| AS09 | Aiutante allenatore pertinente +1 dado, spende le stesse UT; massimo un bonus da allenatore. |
| AS10 | Pokémon pertinente +1 dado oppure soddisfa un requisito, non entrambi; massimo un bonus Pokémon, nessun ledger UT Pokémon. |
| AS11 | Attività svolta consuma UT anche in fallimento/critico; consultazione, preview, rifiuto o annullamento prima di iniziare non consumano. |
| AS12 | Master approva solo dove richiesto dalla policy; Crafting/Foraging ordinari non richiedono approvazione di ogni output. |
| AS13 | Clock della campagna separato; nessun avanzamento automatico, effetti di fame/sazietà/sonno invariati. |
| AS14 | Approvata: l'allenatore recupera al massimo 2 punti Volontà tramite allenamento al giorno, anche con più Pokémon. Conservare guardia primo successo entro cap; Pokémon riusciti +2 ciascuno entro cap. |
| AS15 | Approvata: vecchie sessioni di allenamento sono test, eliminarle al cutover R05, non migrarle o riprenderle. Pulizia mirata stato training e marker giornaliero; non azzerare TP, Will o altri dati, preservare audit contabile. |

AS-01–04 del registro centrale (E18, menu unico, domini) rimangono in vigore: non confondere quella numerazione con AS01–AS15 locali. Le decisioni locali aggiornano funzionalmente le AS-Q della versione 0.3 del coordinamento; rimane il lavoro tecnico di riconciliazione.

## Struttura giocatore
Un menu unico «Attività Secondarie», cinque voci: Crafting (cucina inclusa), Foraging, Riparazioni, Riposo Extra, Allenamento Pokémon. Disponibilità server, non semplice flag UI. Mostrare giorno narrativo, UT disponibili/spese, attività e storico. Luoghi/POI sono sorgente del contesto, eventuali scorciatoie aprono la stessa operazione. Nessuna nuova mappa, inventario, orologio, progressione o Console. E18 raccolta specifica resta Luoghi, sempre autorizzazione esplicita per ogni raccolta, niente UT implicite, mai stock casuale.

## UT e finestra
Proposta tecnica coerente con approvazioni: registro unico per (trainer_id, canonical_game_day) con budget default 8, spent, revision; available=budget-spent. Giorno da clock server (floor(campaign_hour/24), verificare indice nel dominio Tempo), zero valido, clock nullo blocca nuove operazioni. Master può cambiare budget e attivazione globale/individuale; non confondere budget totale con residuo. Evitare budget sotto spent: rifiuto/riconciliazione esplicita auditata, nessuna cancellazione dello storico. Nessun limite artificiale 12 UT derivato dal mockup; range server da validare. Nuovo giorno nuovo record, nessun credito residuo trasferito, riposo residuo narrativo. Toggle globale e abilitazione individuale entrambi necessari; apertura/chiusura non resetta, variazioni revisionate. Nuovo giorno non riapre implicitamente la finestra: proposta fail-closed fino ad abilitazione Master. Master può selezionare tutti o singoli; PG non si autoabilita. Il costo è in UT intere, non ore né tempo reale.
Nessun planner o blocchi orari obbligatori: differenti PG spendono separatamente. Una stessa persona non può svolgere due tentativi simultanei che impegnano la sua partecipazione; nessuna duplicazione di un Pokémon in allenamento/supporto/battaglia. La capacità locale Foraging (se adottata) è distinta dal budget UT, decrementata per l'impegno effettivo secondo profilo; non adottare la vecchia formula del tempo gruppo max.

## Ciclo operazione — proposta tecnica
1. Preview: valida ownership, giorno, finestra, presenza e disponibilità, prerequisiti, costi e versioni. Nessun consumo/roll.
2. Richiesta eventuale: policy di ricetta, supporto o interazione, training sempre al Master; snapshot e decisione tracciata, nessun lock o spesa. Non riservare persistentemente materiali per Crafting.
3. Inizio autorizzato: revalidare contesto/consensi/risorse e budget server. Crafting/Foraging immediati: in una transazione unica tiro/esito, UT, materiali, output/capacità e receipt. Nessuna lavorazione incompleta. Training/Riparazioni possono avere fasi già previste dai domini; proposta addebito una volta all'inizio effettivo (prima prova/minigioco), non alla semplice richiesta; nessun secondo addebito al retry/finale.
4. Commit/receipt: stesso requestId + hash restituisce esito storico; payload diverso 409; no RNG anticipato per richieste in attesa. Revalidare approvazione, giorno/finestra/revisione, ruolo, lock order, luogo, Entità, battaglia/ownership. Nessun lock mentre si aspetta Master o utente. Rifiuto prima dell'avvio gratis; fallimento dopo l'avvio consuma UT. Una rettifica dopo commit è movimento compensativo Master motivato, non modifica del passato.
5. Proposta interruzioni: chiudere finestra o cambiare giorno blocca nuovi avvii. Sessione multistep già iniziata conserva addebito e tentativi; sospendere e chiedere regia per riprendere/terminare senza reroll, doppio costo, doppia ricompensa o spill su nuovo giorno. Abbandono dopo avvio: niente rimborso automatico, Master può rettificare. Da convalidare nel collaudo AS-Q06. E18 non partecipa al ledger.

## Collaborazione
Un allenatore principale, al massimo un aiutante che concede +1 dado e spende l'intero costo UT del tentativo. Invito e consenso esplicito, presenza pertinente, entrambi autorizzati, budget sufficiente e nessun conflitto di partecipazione. Fallimento costa a entrambi; rifiuto prima avvio gratis. Addebito atomico sui due contatori (ordinamento lock coordinato R00), nessun doppio conteggio su replay; niente +1 per ciascuno di più aiutanti. Non duplicare output; CF usa una sola prova/lotto e assegna al principale, eventuale ripartizione con inventario esistente. Pokémon aiutante realmente disponibile e capacità/mossa/abilità pertinente validata dal Master: +1 oppure sostituzione di un requisito non critico autorizzato, mai entrambi, niente sostituzione nuclei, ingredienti obbligatori, ACL o livelli senza policy. Nessun ledger Pokémon. Bonus moduli secondo CF-INT-05, non nuove sinergie. Il supporto non riscrive le prove ufficiali di training: applicare solo modificatori consentiti dal regolamento e dal Master; nessun secondo allenatore che genera TP extra.
La capacità aggregata locale e l'aiuto nel Foraging sono da tarare in playtest: proposta una sola estrazione per UT del tentativo (non per aiutante), capacità consumata dalle UT effettive di chi cerca; evitare duplicare loot. Precisare prima del seed.

## Riposo Extra
Voce esplicita con residuo e descrizione narrativa; nessuna spesa obbligatoria manuale, nessun recupero PS/Volontà automatico, nessun tiro o nuovo sistema sonno. Se Master chiude per la giornata, residuo non speso è riposo extra narrativo; se riapre, budget ancora disponibile nello stesso giorno. Master può assegnare eventuali recuperi con strumenti già esistenti, nessuna formula. Il recupero Volontà ufficiale di training resta distinto.

## Console Master
Sezione nella Console live condivisa: stato giorno/finestra, abilita tutti/singolo, budget totale e residuo per PG, attività corrente/pending/storico, inviti, decisioni su supporti, prove training, esiti Entità e rettifiche auditabili. Controlli non duplicati, proiezioni autorizzate, refresh/revisioni, layout Silph secondo gate R02. Nessun dato narrativo/soluzione privata proiettato al PG.

## Confini
Crafting/Foraging: REGOLE.md e fixture v2.2 invariate; 126 ricette, 13 profili/780 slot. Allenamento: ALLENAMENTO.md. Riparazioni: RIPARAZIONI.md. Conservare scelte di semplificazione v2.2 (niente lavori incompleti, scadenze, produzione periodica, commercio). Regole approvate non riaprire; proposte tecniche e playtest non sono decisioni implicite. Nessun prompt esecutivo in questo dossier; la regia gestisce R05.

## Delta v3.1
AS14/15 chiudono i due residui funzionali del training. Cutover una tantum idempotente, no vecchie sessioni attive, niente addebiti retroattivi. Nuovo start e debit 2 UT e occupazione slot Pokémon/giorno atomici; completion e TP, Will e marker trainer/giorno atomici. Vedere ALLENAMENTO.md. Supplemento di riferimento e 723 verifiche eseguite, 96 pattern di quattro allenamenti; non sono test DB/runtime. Non eseguire SQL ora.
