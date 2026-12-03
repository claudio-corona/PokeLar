# Fase 3 — implementazione e decisioni circoscritte

## Azioni multiple

I nove profili estendono il registro di azioni già presente. La catena è identificata da round, turno, mossa e bersaglio del combattente. Si distinguono tentativi confermati non cancellati e colpi realmente applicati: fallimenti, immunità, Schivata e Contrasto non danno premi. Per Triplo Axel e Triplocalcio l'ordinale è quello dei tentativi, anche dopo un fallimento intermedio; è la scelta operativa esplicitata dal pacchetto. Gli effetti v1 si risolvono per singola azione. Ricciolscudo viene registrato solo su successo; il bonus di Potenza scade col round, la Difesa segue la durata v1.

Verifica: `python3 tests/move_timing_v3.py multiple`, A01–A14.

## Carica

I sedici profili conservano il tiro iniziale e si agganciano a `turnSequence` e al registro esistenti: nessun avanzamento di turno parallelo. Ogni preparazione e il rilascio costano un'azione; una nuova preparazione o il rilascio richiedono un'altra occasione di turno del Pokémon. I bersagli e il numero di preparazioni sono fissati alla dichiarazione. Non ci sono difese contro la preparazione, ma Schivata resta possibile contro attacchi in arrivo durante la carica, salvo vulnerabilità specifiche. Contrasto con la mossa caricata consuma la carica; un'altra mossa è rifiutata.

Vigorerba salta una preparazione effettivamente necessaria e si consuma solo sulla conferma valida. Non si consuma al sole, dopo un annullamento o dopo una richiesta ripetuta. Il fallback degli strumenti privi di profilo temporale conserva il comportamento precedente. Ambiguità guidate: il pacchetto non stabilisce come Vigorerba salti due preparazioni speciali né il bonus di inizio carica quando tale carica viene saltata; il salto di due preparazioni richiede il Master e non viene automatizzato, e non si inventa un bonus di inizio carica in assenza di preparazione. Il percorso ordinario senza erba resta disponibile.

Fuori portata e vulnerabilità usano le whitelist del pacchetto; +2 è danno finale, non dadi. Le vulnerabilità escludono reazioni, campi di forza e coperture, conservando le immunità di tipo. Spettrotuffo al rilascio ignora le protezioni indicate, conserva Difesa e immunità ordinarie. Capocciata proietta Difesa solo durante la carica; Raggiometeora applica il bonus una volta all'inizio. KO, ritiro e fine scena rimuovono la carica.

Verifica: `python3 tests/move_timing_v3.py charge`, tutte le 16 preparazioni/rilasci e C01–C18, inclusa Vigorerba.

I quattro record `decision_required` restano esclusi dal seed e dall'automazione completa.

## Ricarica e debiti

I dieci profili accodano un debito per uso connesso, non per destinatario. Il debito è salvato per ID del Pokémon e round dovuto; resta esigibile se il Pokémon è assente, viene richiamato o rientra con una nuova chiave di partecipante. Non si estingue fuori campo: viene pagato alla successiva occasione disponibile. Le azioni obbligatorie usano il registro e il tetto di cinque azioni esistenti, una per occasione ordinaria; non sono penalità di precisione. Il comando Passa già disponibile viene interpretato come ricarica quando vi sono debiti, senza nuovi controlli grafici. Gli altri tentativi di azione o reazione sono bloccati fino al pagamento.

Scelta esplicita sul colpo: un contatto con effetto valido genera debito anche a danno zero; immunità di tipo, Schivata, Contrasto e uso come Contrasto non lo generano. Un Sostituto conserva il percorso separato preesistente, senza inferire un colpo sul Pokémon protetto.

Fragortempo addebita 1 Volontà alla dichiarazione valida di ogni azione tentata, anche se il tiro fallisce. Con Volontà insufficiente il tentativo è rifiutato. La durata di un round include quello di applicazione, come i campi con durata del resolver: il costo scade al successivo round, senza modificare il massimo Volontà. Una dichiarazione annullata dopo il tentativo non rimborsa il costo.

Verifica: `python3 tests/move_timing_v3.py recharge`, tutti i dieci profili e R01–R05, inclusi accumulo, sostituzione con nuova chiave, costo prima dell'esito e scadenza.

## Danno continuato, Blocco e Ricciolscudo

Dieci profili installano Danno continuato; Ricciolscudo usa il gestore v1 e la registrazione di successo. Il tick usa due dadi senza tipo e nessuna Difesa, una volta per round anche dopo ricaricamento dello stato. Il round di applicazione conta come primo dei quattro: il quarto tick conclude l'effetto. La prima fonte non viene sommata, sostituita o rinnovata. Un Blocco di una seconda mossa resta indipendente; Tenaglia collega entrambi i partecipanti, Pietrattacco non blocca nessuno. La difficoltà di Schivata non viene aumentata senza scelta Master.

Salt Cure rende il colpo diretto superefficace contro Acqua o Acciaio, una sola volta anche per il doppio tipo; il tick aggiunge un danno, non un dado. Rimangono attive le immunità e le regole del motore: Magicscudo permette il Danno continuato; Magidifesa conserva il trattamento della fonte senza tipo.

KO o ritiro del destinatario e fine scena rimuovono l'effetto e i Blocchi collegati. Il richiamo della sola fonte non ha una regola completa nel pacchetto: si conserva la durata della prima fonte già registrata, senza rinnovi o trasferimenti; eventuale interruzione per quel caso resta una decisione Master. Il ritorno del destinatario non ricrea un effetto rimosso. I debiti di ricarica, distinti da questi effetti, restano invece dovuti al rientro e si cancellano a fine scena.

Verifica: `python3 tests/move_timing_v3.py ongoing`, tutti gli undici profili della famiglia e D01–D08.

## Verifica conclusiva

- `python3 tests/move_timing_v3.py all`: tutti i 49 ID di accettazione verificati, con PHP reale e MariaDB temporaneo solo socket. Include G01–G04 e i percorsi dei 46 profili proposti. Il database usa una propria directory per i file temporanei.
- SQL v3 verificato senza modificare il seed: anteprima predefinita e doppio flag, 46 meccaniche e 5 gruppi v1 aggiuntivi, riesecuzione idempotente, rifiuto globale per conflitto o identità alterata. Hash dei 211 profili v1 e dei 54 v2 invariati sia dopo il seed sia dopo i test funzionali. I quattro `decision_required` restano NULL; i flag SQL su disco restano a zero.
- `python3 tests/move_mechanics_v2.py all`: regressione dei 40 casi v2, inclusi gli HTTP delle cure e l'idempotenza delle richieste.
- `python3 tests/battle_ability_selection.py`: test funzionali e HTTP della selezione, autorizzazioni, lock, rientro, sostituzioni legali, Gas Reagente e conservazione della scheda.
- Verificati anche gli effetti per colpo con Leggiadro/Polvoscudo, la rinuncia con Forzabruta e il singolo dado di Metronomo, oltre a Vigorerba. Un attaccante fuori portata torna raggiungibile per Contrasto al rilascio; le manovre generiche non aggirano la preparazione.
- `npm run build`, sintassi PHP/Python e controllo del diff superati. Nessun merge, deploy o SQL su produzione.
