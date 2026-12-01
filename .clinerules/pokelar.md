# Regole di sviluppo PokéLar

- Prima di toccare il router confronta il ramo di lavoro con main. Per aggiungere una rotta usa il dispatcher esistente. Verifica health, Media, bootstrap e gestore delle eccezioni dopo la modifica.
- Per una mutazione identifica l’attore con la sessione server, verifica il ruolo e filtra ogni risorsa per proprietario. Prova accesso anonimo, account revocato, inventario altrui e bersaglio altrui.
- Confronta colonne e tipi con lo schema SQL corrente. Cerca prima gli helper del progetto per gli HP derivati, le condizioni, le transazioni, il log e le dosi per flacone.
- Mantieni consumo, effetti multipli e log nella stessa transazione. Un effetto sconosciuto o un errore SQL deve causare rollback. Verifica sia la ripetizione della stessa richiesta sia due richieste concorrenti sullo stesso inventario.
- Rivendica una funzionalità soltanto dopo averla esercitata dal suo punto di ingresso. Per una modifica delle statistiche o una cura, confronta il valore della scheda prima e dopo. Prova anche il caso in cui nessun valore può cambiare.
- Se il requisito coinvolge il Master o il giocatore, completa il flusso nel frontend. Usa selettori e campi dell’interfaccia Silph. Prova una configurazione composta, una selezione di bersaglio e un doppio clic.
- Esegui php -l su tutti i file PHP modificati. I test devono terminare con codice diverso da zero quando un’asserzione fallisce. Usa un database creato dal test e credenziali sintetiche. Verifica che il bootstrap non possa caricare la configurazione reale.
- Verifica ogni valore meccanico nel regolamento indicato o nelle istruzioni del proprietario. Tieni i dati di esempio nelle fixture. Se manca un prerequisito come il tempo di gioco, segnala la lacuna prima di estendere il sistema.
- Separa schema, eventuale migrazione dati, verifica e rollback. Controlla il diff e i file ignorati prima della consegna. Escludi materiale del manuale, dump e configurazioni private. Prima di pubblicare su un branch, controlla quali workflow vengono attivati.
