# Tempo della campagna

Dopo un backup, selezionare il database PokéLar in HeidiSQL ed eseguire 2026_12_02_campaign_time.sql. Lo schema riprende il contratto fornito e aggiunge hunger_percent agli Allenatori, inizialmente a 100. I valori Fame esistenti dei Pokémon sono conservati. Un valore Pokémon non impostato resta da impostare dal Master.

La Console Master contiene la pagina Campagna. Prima del primo uso di effetti temporali scegliere esplicitamente giorno e fase e premere Salva. Avanza 8 ore procede di una fase. Il tempo non dipende dall'orologio reale. Il cambio di tempo è bloccato durante lotte attive o sospese.

Lo stesso editor Effetti all'utilizzo ora offre Modifica temporanea di campagna, chiave dell'attributo o tratto sociale, quantità, ritardo e durata. Per la Giratina scegliere Forza +1, durata 24, ritardo 0 e bersaglio Allenatore o Pokémon. Salvare e riaprire lo strumento permette di leggere il profilo realmente salvato.

Per il problema specifico Giratina, campaign_giratina_profile.sql è uno script separato e facoltativo. La prima SELECT mostra descrizione e profilo correnti. La correzione riconosce soltanto la descrizione Forza per un giorno e il profilo assente o il vecchio singolo Recupera HP 1. Ogni altro profilo configurato è conservato. Il bonus si applica ai nuovi consumi. Un vecchio consumo non viene ripetuto automaticamente.

I bonus attivi sono proiezioni di lettura. Le statistiche base rimangono disponibili agli editor e alla progressione. Alla scadenza il registro passa a expired, senza sottrarre statistiche base. La stessa fonte e parametro sovrapposti richiedono la decisione del Master prima di un altro consumo. Fonti diverse restano registrate separatamente.

Incremento permanente (progressione) usa i controlli esistenti di distribuzione, i punti già disponibili e i limiti configurati. Rango, punti o limiti insufficienti impediscono il consumo. Questo profilo non assegna punti di progressione aggiuntivi.

Sazietà è configurabile indipendentemente dalla categoria. Protegge dalla diminuzione giornaliera di 33 punti e non ricarica la Fame. Le scadenze esatte a mezzanotte proteggono il giorno che sta terminando. Il pulsante collettivo applica 24 ore ai PG non archiviati e ai loro Pokémon, comprese le riserve. Una nuova Sazietà conserva la scadenza più lontana.

Le bevande con riposo continuano a richiedere la gestione del Master. Gli strumenti tenuti conservano i propri gestori passivi.

Test mirati disponibili in tests/campaign_time.py e tests/campaign_time_ui.py. Il backend usa un'istanza MariaDB temporanea con networking disabilitato. Il browser usa risposte sintetiche.
