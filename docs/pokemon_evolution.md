# Evoluzioni permanenti

Nella sezione Evoluzione della scheda Progressione l’allenatore sceglie un ramo, legge l’anteprima e invia la richiesta. Il Master apre la stessa scheda dalla Console, verifica le condizioni al tavolo e conferma o rifiuta. Il costo in TP e l’eventuale consumo dello strumento vengono registrati insieme all’evoluzione. Le preparazioni già pagate con il flusso precedente restano valide quando il ramo è univoco. Se vengono ritirate, il sistema rimborsa il costo documentato nello storico.

La nuova specie fornisce basi e limiti. I punti guadagnati si conservano anche quando producono un valore superiore al nuovo limite. In questo caso il valore è visibile nell’anteprima e il nuovo limite impedisce ulteriori assegnazioni all’attributo. PS e Volontà attuali vengono limitati al nuovo massimo e un Pokémon KO resta a 0 PS. Le mosse apprese e preparate restano sulla scheda e il repertorio evoluto alimenta le opzioni esistenti di apprendimento. Le abilità condivise conservano i propri dati. Le altre vengono aggiornate secondo il catalogo della specie di arrivo.

## Dati del catalogo

Il motore legge le linee `To:` e `From:` di `pokemon_species.evolution_json.description`. Per dati verificati aggiornati separatamente, lo stesso JSON accetta anche le direzioni strutturate `to` e `from`. Ogni direzione strutturata, quando presente, sostituisce le righe testuali in quella direzione. Ogni ramo contiene `speciesId`, un oggetto `conditions` e, facoltativamente, `text`. Due condizioni diverse possono puntare alla stessa specie.

- `speed` usa le velocità già previste dal motore, `Fast`, `Medium` e `Slow`.
- `stat` con `value` verifica le soglie documentate di Felicità, Lealtà e Bellezza. I confronti privi di soglia interpretabile richiedono il Master.
- `gender` e `move` verificano genere e mossa appresa sulla scheda.
- `item` o `stone` identificano uno strumento di catalogo. `itemMode` distingue `bag` da `held`. Il booleano `consumeItem` permette di documentare esplicitamente il consumo. Gli strumenti di Borsa sono consumati per impostazione predefinita. Il requisito di tenere uno strumento verifica l’equipaggiamento e lo conserva se il consumo non è documentato.
- Condizioni quali luogo, rito, scambio o uso di una mossa in lotta richiedono verifica del Master. Una specie di arrivo ambigua o un profilo privo dei dati essenziali deve essere completato nel catalogo. `temporary: true` esclude una specie o un ramo dalle evoluzioni permanenti.

I dati sono archiviati nelle colonne esistenti. La modifica non richiede una migrazione SQL.
