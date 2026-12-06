# Test di accettazione — da implementare ed eseguire

70 casi. Usare fixture sintetiche, input controllati e assert lato API + UI dove pertinente. Per ciascun caso verificare anche stato persistito, log, costi e autorizzazioni; per fallimenti confrontare snapshot e inventario. Non sono risultati di test eseguiti.

| ID | Scenario | Atteso |
|---|---|---|
| Z01 | Trainer legacy senza inArena | Zona protetta, resta active, non turno ordinario |
| Z02 | Trainer in mischia in draft non ufficiale | Esposto dall’avvio; iniziativa Master preservata |
| Z03 | Entrata richiesta a metà round | Rimane protetto fino al prossimo round |
| Z04 | Uscita richiesta a metà round | Esposto fino alla fine round, poi protetto |
| Z05 | Annulla transizione | Stato originale invariato |
| Z06 | Match ufficiale | Ingresso mischia rifiutato server |
| Z07 | Nessuna zona sicura | Master può iniziare tutti in mischia; uscita non consentita senza conferma |
| Z08 | Finestra trainer protetto | Agisce nel turno proprio Pokémon e prima di fine round, non duplica turno |
| E01 | Comando protetto con 5 azioni già spese | Gratuito, contatori invariati; pending non riserva |
| E02 | Comando in mischia | 1 azione trainer anche se client countsAction=false |
| E03 | Comando in mischia a budget esaurito | Rifiutato senza mutazioni |
| E04 | Cura protetta: entrambi a 0 azioni | +1 trainer, +1 Pokémon curato |
| E05 | Cura in mischia | +1 trainer, +0 destinatario |
| E06 | Cura protetta: trainer 2 spese, Pokémon 0 | Difficoltà Medicina almeno 3; entrambi +1 |
| E07 | Cura protetta: trainer o Pokémon a 5 | Rifiuto; inventario immutato |
| E08 | Cura fallita dopo tiro | Consuma azioni del tentativo, non dose se regola esistente non la consuma |
| E09 | Cura annullata | Libera entrambe prenotazioni; nessun consumo |
| E10 | Cura protetta: Pokémon ha già agito nella stessa opportunità | Impedire seconda azione ordinaria |
| E11 | Strumento tenuto curativo | Nessuna azione secondo profilo |
| E12 | Richiamo + schieramento protetti, quota 0 usata | 2 operazioni gratuite, trainer resta attivo |
| E13 | Cambio protetto dopo 1 operazione | 1 azione trainer |
| E14 | Cambio in mischia | 2 azioni trainer, nessun addebito al Pokémon |
| E15 | Cambio in mischia con 4 azioni già spese | Rifiutato senza modificare roster |
| E16 | Richiamo dalla scheda allenatore con due Pokémon | Solo recallKey disattivato, trainer e altro Pokémon attivi |
| E17 | Cambio con membro del roster mai partecipante | Creato/attivato entrante, readyRound successivo se a metà round |
| E18 | Richiamo altrui o bloccato | Rifiutato; risorse e stato intatti |
| E19 | Due richieste simultanee per ultima quota gratuita | Nessuna doppia prenotazione; costo coerente |
| E20 | Evento legacy e azione risolta multi-target | Conteggio storico invariato e nessuna doppia azione |
| C01 | Ricerca riuscita | 1 azione, riparo individuato, ancora in mischia |
| C02 | Ricerca fallita | 1 azione, niente riparo |
| C03 | Raggiungi senza ricerca valida | Rifiutato |
| C04 | Raggiungi riparo valido | 1 azione, inArena=false, vantaggi zona allenatori |
| C05 | Abbandona riparo | Transizione al confine round |
| C06 | Master distrugge riparo | Immediato ritorno in mischia, costo comandi cambia |
| C07 | Copertura alleato esistente | Non cambia inArena o quota trainer; nessuna regressione |
| B01 | Grapple con un nemico valido | 0/1 poi 1/1; submit consentito se tiro pronto |
| B02 | Grapple seleziona secondo nemico | Sostituisce primo |
| B03 | Grapple payload due bersagli | Server rifiuta |
| B04 | Grapple self/alleato | Disabilitato e rifiutato server |
| B05 | Grapple target fuori portata | Ragione visibile, rifiuto |
| B06 | Proteggi un alleato senza attacco pendente | Non selezionabile |
| B07 | Aiuto con azione pendente idonea | Alleato derivato, niente selezione libera |
| B08 | Fuga/Evasione | Nessun selettore manuale bersagli |
| B09 | Cattura di Pokémon altrui | Rifiuto anche via API |
| B10 | Mossa fisica singola su trainer in mischia | Candidato e risoluzione danno su HP trainer |
| B11 | Mossa speciale su trainer in mischia | Difesa speciale umana; nessuna scrittura Pokémon nulla |
| B12 | Mossa area con trainer esposto | Conta come bersaglio compatibile nel limite Rank, danno progressivo coerente |
| B13 | Attacco trainer protetto | Escluso con motivo |
| B14 | Toggle fuori portata globale | Tutti gli attaccanti ordinari esclusi; self resta compatibile |
| B15 | Toggle off durante Volo | Charge continua a escludere bersaglio ordinario |
| B16 | Tuono contro Volo | Eccezione automatica e vulnerabilità secondo profilo |
| B17 | Terremoto contro Fossa | Eccezione automatica secondo profilo |
| B18 | Override Master singolo bersaglio | Valido solo per azione autorizzata; non rimuove flag |
| B19 | Override giocatore o riuso request | Non autorizzato / no doppia applicazione |
| B20 | Mossa field/side/random/self e target segreto | Modalità preesistenti e visibilità preservate |
| U01 | Ogni kind visibile lato Master/player | Descrizione specifica presente o fallback esplicito, non vuoto |
| U02 | Seleziona Grapple | Mostra prova, opposizione, costo, blocco, limite, durata e 0/1 |
| U03 | Mossa fisica Ranged e non Ranged | Etichette distinte coerenti con motore |
| U04 | Mossa speciale e supporto | Etichette distanza/supporto corrette |
| U05 | Mobile/tastiera e combattente non identificato | Spiegazioni senza hover, accessibili, nessun nome segreto |
| M01 | Presa vinta vs opposizione | Effetto Blocco, chi trattiene non può agire |
| M02 | Presa in parità | Resistenza vince, nessun effetto |
| M03 | Libera la presa come owner | Gratuito, rimuove solo il proprio blocco |
| M04 | Libera presa altrui come player | Rifiutato |
| M05 | KO/ritiro/scena del trattenente | Nessuna presa residua ingiustificata |
| M06 | Aiuto tre soggetti e sei dadi | Cap e conteggio soli 6 |
| M07 | Stabilizzazione con ferite letali | Sottrai successi, non guarisce PS, limite orario |
| M08 | Imboscata dopo iniziativa | Rifiutata |
| M09 | Fuga da bloccato | Rifiutata |
| M10 | Protezione con Lealtà 2 | Rifiutata, durata e redirezione testate per Lealtà >2 |
