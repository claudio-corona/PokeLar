# Strumenti e consumabili

In **Console Master → Strumenti**, aprire un articolo, scegliere **Aggiungi effetto**, indicare il bersaglio e salvare. Ogni riga configura un effetto applicato allo stesso bersaglio. La rimozione di tutte le righe ripristina la gestione manuale. Un articolo della Mensa collegato a uno strumento eredita la configurazione del catalogo. Per le vecchie voci senza collegamento il sistema riconosce il nome solo quando identifica un unico articolo.

In **Borsa**, scegliere il bersaglio e premere **Usa**. Il server ricava l’allenatore dalla sessione, verifica la proprietà dell’inventario e del Pokémon e registra gli effetti effettivi. Una richiesta ripetuta restituisce la ricevuta dell’utilizzo. Un errore annulla consumo, modifiche e registrazione.

## Medicinali e alimenti

Pozione, Superpozione e Iperpozione hanno rispettivamente 2, 4 e 14 unità. Fuori lotta il giocatore sceglie quante usarne. I flaconi esauriti vengono rimossi. Per ferite letali fuori lotta selezionare **Solo consumo** e affidare al Master l’aggiornamento della scheda. Una pozione normale non risveglia un bersaglio svenuto.

In lotta gli strumenti provengono dalla Tasca. La prova per le pozioni usa Acume + Medicina. Il Battle Organizer mostra gli HP ancora curabili nel round per i bersagli visibili al proprietario o al Master. Le cure ordinarie condividono il limite di 3 HP. Il motore conserva le eccezioni Complete Heal. Per le pozioni vengono trattate prima le ferite normali e poi quelle letali, a due unità ciascuna. Le unità in eccesso sono rifiutate in lotta.

Pozione Max e Ricarica Totale sono monouso. Il Master tiene traccia del divieto di ulteriori cure fino al giorno di gioco successivo. Per le bevande energetiche l’uso in Borsa registra il consumo. Il Master applica la cura di soli danni normali dopo circa un’ora di riposo in gioco. Succo di Bacca, Acqua Fresca, Gassosa, Lemonsucco e Latte Mumu curano rispettivamente fino a 2, 4, 5, 6 e 8 HP. Il catalogo chiama le ultime due bevande anche Lemonsoda e Latte Momu. Bevande energetiche e dolci sono esclusi dalla lotta.

Riferimento per le regole dei medicinali e degli alimenti: Pokérole 3.0, pp. 63, 65, 73 e 118–121.

## Aggiornamento MariaDB tramite HeidiSQL

Sul database PokéLar già aggiornato alle migrazioni di main eseguire `database/02_item_effects_upgrade.sql`, quindi `database/migrations/item_effects_verify.sql`. Lo schema aggiunge una configurazione facoltativa agli strumenti e le ricevute degli utilizzi. Gli effetti standard sono risolti dal codice. Non occorre popolare il catalogo con valori di esempio.

Per rimuovere questa versione, ripristinare prima il codice precedente, salvare configurazioni e ricevute, poi eseguire `database/migrations/item_effects_rollback.sql`. Lo script rimuove i dati specifici della nuova funzione. Le variazioni di HP e gli utilizzi già avvenuti restano parte della campagna.

Se i vecchi script sperimentali sono già stati eseguiti, la nuova API ignora le vecchie definizioni. L’eventuale ripristino dei valori precedenti di catalogo richiede il confronto con un backup dell’installazione interessata.

## Test

Eseguire `php tests/item_effects_unit_test.php`, `python tests/item_effects_integration.py` e `python tests/item_effects_ui.py`. L’integrazione Linux richiede MariaDB server e client, PHP con PDO MySQL e strace. Il test UI richiede le dipendenze npm installate, Playwright Python e Chromium. La suite MariaDB crea e rimuove una propria istanza temporanea con socket privato. Il browser intercetta tutte le richieste su un’origine sintetica.

## Compatibilità delle categorie italiane

La Borsa riconosce Dolci, Alimenti, Bacche e Bevande energetiche insieme alle categorie inglesi precedenti. I comandi diventano Mangia, Bevi o Usa. Le copie già possedute leggono categoria ed effetti dal catalogo collegato, oppure dalla corrispondenza univoca per nome. La presenza dei pulsanti alimentari dipende dalla categoria e rimane disponibile anche quando il profilo meccanico è assente. In quel caso il consumo mostra le indicazioni dell’enciclopedia e il Master risolve l’effetto.

MC08: il selettore del Master consente soltanto la Felicità in punti (0–5), tramite l'effetto JSON happinessScore sul campo happiness. Il vecchio tipo happiness indicava la percentuale: un profilo storico che lo contiene resta consultabile, ma non può essere salvato o utilizzato automaticamente finché il Master non lo riconcilia. Il blocco riguarda tutto il profilo e non consuma lo strumento. Nessuna conversione numerica. Per un effetto facoltativo come quello dei DittoFrutti la decisione resta al Master. I bonus degli snack con durata di un giorno, il prossimo tiro di allenamento e gli effetti narrativi richiedono gestione manuale.

Dopo le riclassificazioni già eseguite, applicare soltanto database/migrations/2026_12_02_item_use_data.sql. Collega la Mensa per slug, corregge Pozione Max e Ricarica Totale e aggiunge profili immediati verificati per alcune bacche e dolci. Le definizioni già configurate vengono conservate. I vecchi campi sperimentali di Qwen restano ignorati dall’API.
