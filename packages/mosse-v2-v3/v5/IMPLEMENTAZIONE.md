# Fase 5

Il ramo `sviluppo-ai` integra il pacchetto v5 sopra il codice già pubblicato su `main`. Il file allegato contiene 33 profili e 61 casi. Il totale comprende Cediregalo, Rutto e Inseguimento, con le decisioni e i nove casi aggiuntivi nel pacchetto. Curardore e Lunardanza restano fuori dal seed.

La sostituzione avviene soltanto dopo aver rivalidato il Pokémon entrante nella transazione di risoluzione. Il nuovo Pokémon eredita l’ordine e il budget di azioni del precedente per il round. Il debito di ricarica segue il Pokémon. I cambi ordinari e gli effetti d’ingresso continuano a usare i gestori esistenti. Staffetta trasferisce gli aumenti degli attributi. Tagliacoda usa il Sostituto v4 e Freddura il setter meteo v4.

Gli scambi conservano l’identità della singola unità. Gli strumenti persi possono restare non equipaggiati oppure essere lasciati sul campo con scelta del Master. Lancio conserva i dati dell’unità recuperabile e richiede una rarità esplicita per le Bacche. Dononaturale richiede il sapore verificato. L’editor propone il Bonus Caramella Rara nello stesso menu degli altri effetti e conserva il profilo `rareCandy`.

Il Master sceglie separatamente le quantità in Borsa per Ora del Tè. L’anteprima è legata a bersaglio e consistenza delle scorte, e la Borsa di ciascun Allenatore è gestita una volta per azione. Riciclo registra il riuso separatamente, richiede conferma per ripetere lo stesso episodio e non ricrea lo strumento. I casi manuali di Bacche senza effetti registrati usano una conferma del Master.

## Verifica riproducibile

- `python3 tests/move_items_v5.py all` esegue verifiche per le quattro famiglie e l’installazione del seed su MariaDB temporaneo senza rete. Controlla i profili dalla tabella reale, compresi i profili delle fasi precedenti, i flag del seed, i conflitti di identità e contenuto e la riesecuzione. Le verifiche raggruppano i casi del pacchetto per comportamento e non producono 61 esiti individuali.
- Le regressioni usano i runner v1, v2, v3, v4, selezione abilità, strumenti v4 ed editor Master.

Il seed `04_seed_SOLO_DOPO_CODEX.sql` resta con entrambi i flag a zero. Non richiede una migrazione né interventi sugli strumenti evolutivi.
