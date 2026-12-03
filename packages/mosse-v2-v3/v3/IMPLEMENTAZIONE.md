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
