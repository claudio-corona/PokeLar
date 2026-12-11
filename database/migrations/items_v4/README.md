# Strumenti v4 — SQL applicabile dopo pubblicazione del codice

57 nuovi profili: 25 tenuti, 7 Poké Ball, 4 moduli Tecnobotto, 6 MT/DT, 15 consumi. I nove seed mantengono i contratti del pacchetto approvato. Nessun oggetto evolutivo viene modificato. Nessuna nuova tabella o colonna richiesta da v4.

## Importazione con HeidiSQL

Dopo il deployment del codice compatibile, fare backup e selezionare il database corretto. Eseguire `03_verifica_preliminare.sql` in sola lettura. Sono necessarie le migrazioni pregresse per profili, ricevute d'utilizzo e tempo di campagna. Se manca soltanto `items.effect_definitions_json`, lo schema additivo è in `../items_v2/00_schema.sql`; non rieseguire i seed v1–v3 già applicati.

Per ogni famiglia, aprire il relativo file `seed_*_DOPO_SUPPORTO.sql` ed eseguirlo **interamente** con i flag predefiniti a zero. Verificare incoerenze, righe attese e profili diversi. Solo dopo esito positivo impostare `@applica := 1` e `@motore_compatibile := 1`, quindi eseguire nuovamente il file intero. I seed scrivono soltanto profili NULL, confrontano ID/slug/descrizione e conservano i profili non nulli. Non eliminare profili diversi per forzare l'importazione. Le tabelle temporanee sono limitate alla sessione.

| Famiglia | Supporto e SQL |
|---|---|
| Tenuti e numeri | `seed_tenuti_eventi_DOPO_SUPPORTO.sql`; potenza distinta dal danno, cumulabilità più forte per direzione tra mosse/strumenti, abilità separate, proiezioni senza modifiche alla base. Scelte mossa/parametro nel Battle Organizer, legate al portatore e all'esemplare. |
| Opportunità | Stesso seed tenuti: Dado Truccato, Roccia di Re, Affilodente. Un tiro per gruppo, cache per destinatario, nessun tiro per deterministici e nessuna condizione duplicata. |
| Reattivi e fine round | Stesso seed tenuti: danni, immunità, sostituzioni guidate, ripristino malus e trasferimenti. Nessun cambio senza sostituto valido. Slot occupato/Antifurto impediscono il trasferimento della Viscospina e generano una nota Master. |
| Poké Ball | `seed_cattura_DOPO_SUPPORTO.sql`. Il Master conferma notte/caverna e il peso mancante nella risoluzione esistente. Master Ball garantisce il sigillo dopo lancio valido, non aggira bersaglio o difese. Chic Ball modifica Felicità 0–5. |
| Bevande | `seed_bevande_DOPO_SUPPORTO.sql`. Consumo singolo e cura sospesa; nella Console Campagna il Master conferma almeno un'ora di riposo e ferite normali, anche all'interno della fase di 8 ore. L'avanzamento da solo non cura. |
| Cure PS | `seed_cure_ps_DOPO_SUPPORTO.sql`. Premio da sano consentito; coscienza richiesta. In lotta resta il ramo bacche, con limite di un danno letale per Baccacedro. Le bacche tenute si attivano alla soglia prevista e le cure di stato dopo l'applicazione della condizione, rispettando Agitazione e la scelta Maturazione. |
| Risveglio | `seed_risveglio_DOPO_SUPPORTO.sql`. Revitalizzanti, Vitalerba e Miele Max; quest'ultimo solo fuori lotta. Le pozioni non sono modificate. |
| Erbe a dosi | `seed_erbe_a_dosi_DOPO_SUPPORTO.sql`. Riutilizzo del gestore flaconi: Radicenergia 14, Rimedio 4; quantità parziali, residui e idempotenza conservati. |
| Integratori | Già supportati da v2: sette vitamine e Caramella Rara. Nessun nuovo SQL v4 e nessuna migrazione da rieseguire se già applicata. |
| Tecnobotto | `seed_tecnobotto_DOPO_SUPPORTO.sql`. Solo Genesect/base verificata, solo Tecnobotto, tipo effettivo prima delle conversioni esistenti. ROM e trasformazioni non vengono cambiate. |
| MT/DT | `seed_insegnamento_DOPO_SUPPORTO.sql`. Compatibilità specie–strumento–mossa definita dal Master nell'editor di progressione esistente. Limiti Potenza/categoria validati; nessuna mossa disponibile senza associazione. MT resta, DT (codice interno TR) consumata solo a successo. Costi e limiti della progressione esistente conservati. |
| Temporali contestuali | `seed_esplorazione_DOPO_SUPPORTO.sql`. Repellente per 8 ore come promemoria visibile, senza immunità agli incontri o motore di esplorazione. |

## Gestione guidata e dati necessari

- **Avanzi:** il contatore usa `trainer_inventory.used_count` e gli eventuali `units_json` già presenti. Al primo recupero effettivo una sola unità viene separata dalla pila, mantenendo quantità e residui. Il contatore segue l'unità nei trasferimenti e sopravvive alle lotte; nessun consumo a PS pieni o da svenuto. Alla terza cura effettiva si consuma quell'unità. Per uno strumento storico senza collegamento all'inventario o una pila con utilizzi ambigui viene mostrata una nota Master, senza cura o consumo automatici.
- **Vigorerba:** il Master seleziona la mossa con Carica e conferma che il salto sia necessario e non già garantito. Il consumo avviene quando l'azione viene usata, non alla selezione né in caso di annullamento. Nessun nuovo motore di azioni Carica viene introdotto.
- **Strumenti Scelta:** se la Potenza risultante non ha un minimo definito, il Master usa il campo di riserva prima della Difesa già presente, con avviso esplicito. La scelta Stolascelta conferma esplicitamente Reazione 5 al posto di una Reazione preesistente. Nessuna mossa viene vietata con regole dei videogiochi.
- **Monetamuleto:** l'applicazione non ha un premio monetario automatico. Il moltiplicatore viene mostrato al Master, senza modificare il saldo o inventare una contabilità.
- **Ferite fuori lotta:** mancando ferite letali persistenti sulla scheda, il controllo dell'utilizzo consente di registrare soltanto il consumo e lasciare la cura al Master. Per le bevande la conferma del riposo include la conferma dei danni normali. Nessun incremento HP deve essere usato per rappresentare ferite letali non registrate.
- **Specie/stadio:** valgono i controlli affidabili introdotti con v3. Non si deduce uno stadio mancante o la compatibilità di forme non verificate.

Restano manuali i sei `decision_required`: Fiammasfera, Tossicsfera, Focalnastro, Facilsaglio, Golaspray e Vulneropolizza. Sono esclusi dai seed e rifiutati dal validatore. I quattordici tenuti non verificati, gli oggetti evolutivi e i sistemi di trasformazione restano fuori dall'automazione v4.

## Verifiche

`tests/items_v4.py` applica schema/seed in MariaDB temporaneo con socket e rete disabilitata, usa soltanto dati sintetici e verifica contratti, scelte, cumuli, opportunità condivise e per bersaglio, reattivi, persistenza/trasferimento Avanzi, dosi, riposo, risveglio, cattura e scadenza del promemoria. `tests/items_v4_ui.py` verifica editor e conferma riposo con API simulate e tutte le altre richieste bloccate. Regressioni mirate v2/v3, mosse e campagna preservano i gestori esistenti. Build eseguita senza accesso di rete.
