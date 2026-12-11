# Evoluzioni permanenti

Nella sezione Evoluzione della scheda Progressione l’allenatore sceglie un ramo, legge l’anteprima e invia la richiesta. Il Master apre la stessa scheda dalla Console, verifica le condizioni al tavolo e conferma o rifiuta. Il costo in TP e l’eventuale consumo dello strumento vengono registrati insieme all’evoluzione. Le preparazioni già pagate con il flusso precedente restano valide quando il ramo è univoco. Se vengono ritirate, il sistema rimborsa il costo documentato nello storico.

La nuova specie fornisce basi e limiti. I punti guadagnati si conservano anche quando producono un valore superiore al nuovo limite. In questo caso il valore è visibile nell’anteprima e il nuovo limite impedisce ulteriori assegnazioni all’attributo. PS e Volontà attuali vengono limitati al nuovo massimo e un Pokémon KO resta a 0 PS. Le mosse apprese e preparate restano sulla scheda e il repertorio evoluto alimenta le opzioni esistenti di apprendimento. Le abilità condivise conservano i propri dati. Le altre vengono aggiornate secondo il catalogo della specie di arrivo.

## Dati del catalogo

Il motore legge le linee `To:` e `From:` di `pokemon_species.evolution_json.description`. Per dati verificati aggiornati separatamente, lo stesso JSON accetta anche le direzioni strutturate `to` e `from`. Ogni direzione strutturata, quando presente, sostituisce le righe testuali in quella direzione. Ogni ramo contiene `speciesId`, un oggetto `conditions` e, facoltativamente, `text`. Due condizioni diverse possono puntare alla stessa specie.

- `speed` usa le velocità già previste dal motore, `Fast`, `Medium` e `Slow`.
- `stat` con `value` verifica le soglie documentate di Felicità, Lealtà e Bellezza. I confronti privi di soglia interpretabile richiedono il Master.
- `gender` e `move` verificano genere e mossa appresa sulla scheda.
- `item` o `stone` identificano uno strumento di catalogo. `itemMode` distingue lo strumento disponibile in Borsa (`bag`), il possesso (`possess`) e il requisito di equipaggiamento (`held`). Il booleano `consumeItem` documenta il consumo. Per i rami testuali di Borsa il consumo avviene solo se il catalogo documenta il monouso. Le condizioni che richiedono possesso o equipaggiamento conservano l’esemplare salvo consumo esplicito. Pietrachiave, Megabracciale e Megapietre restano in inventario.
- Condizioni quali luogo, rito, scambio o uso di una mossa in lotta richiedono verifica del Master. Una specie di arrivo ambigua o un profilo privo dei dati essenziali deve essere completato nel catalogo. `temporary: true` esclude una specie o un ramo dalle evoluzioni permanenti.

I dati sono archiviati nelle colonne esistenti. La modifica non richiede una migrazione SQL.

## Megaevoluzione

La scheda Mega si configura nella stessa sezione Progressione. Usa i punti del Rango attuale e il catalogo della forma per basi, limiti, tipi, abilità e repertorio. La scheda è indipendente e va riconvalidata dopo un cambio di Rango. L’Allenatore sceglie in Progressione una Pietrachiave o un Megabracciale posseduti da indossare. Eventuali altri dispositivi verificati si identificano in `campaign_config.settings_json.megaDeviceItemIds` con i loro ID di catalogo.

L’associazione usa `evolution_json.mega` della specie originale, come elenco di coppie `speciesId` e `itemId`. Sono accettate anche le righe già documentate `To: … (Mega … Form), Item: …` quando specie, forma e Megapietra risolvono univocamente nel catalogo. Non si generano statistiche, schede o associazioni mancanti.

Nel Battle Organizer il giocatore può richiedere la Megaevoluzione. Il Master valuta legame e controllo senza soglie automatiche e autorizza nel turno del Pokémon. L’attivazione addebita 1 Volontà alla forma originale. Il costo è distinto dalla riserva Mega e l’attivazione non aggiunge una mossa alla coda. La Mega conserva vitamine e modificatori degli attributi, anche oltre 10. PS, Volontà, condizioni e ferite Mega sono registrati nell’incontro. A fine lotta o scena l’esemplare originale conserva i propri valori con il costo di attivazione già applicato. Se la Mega termina a 0 PS o 0 Volontà, l’originale è KO. Le ferite letali contratte in forma Mega non vengono archiviate sull’originale.

Il controllo degli alias sul catalogo disponibile ha trovato riscontro per le pietre e gli strumenti documentati, inclusi Pietranera e Neropietra come articoli distinti. Le voci Auspicious Armor e Malicious Armor richiedono verifica nel catalogo della campagna se non risolvono con un nome o slug già registrato. Nessuna associazione a uno strumento diverso viene inferita.
