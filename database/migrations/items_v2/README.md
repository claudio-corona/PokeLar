# Strumenti v2

I tre seed sono in anteprima. Dopo il deployment, eseguirli integralmente in HeidiSQL prima con @applica=0. Verificare gli esiti e impostare @applica=1 e @motore_compatibile=1 per scrivere. I profili preesistenti diversi restano conservati.

I potenziatori usano effect_definitions_json, version 1 e trigger held. Il bonus dipende dall'ID dello strumento effettivamente tenuto e dal tipo effettivo della mossa. Il profilo passivo non passa dall'utilizzo di un consumabile.

Le vitamine usano campaignTrait e durationHours=720. respectAttributeLimit conserva il controllo del limite applicabile. Due applicazioni sovrapposte della stessa fonte e parametro vengono rifiutate prima di consumare la seconda dose.

PP-Su usa la decisione confermata dal Master: +2 alla Volontà massima per 720 ore. La corrente non viene ricaricata. Alla scadenza l'eventuale eccedenza viene limitata al massimo rimasto valido. PS-Su aumenta i PS base temporanei senza guarigione automatica.

04_seed_caramella_rara_DOPO_SUPPORTO.sql aggiunge soltanto il contratto Caramella Rara quando il profilo è NULL. Alla somministrazione il giocatore sceglie il parametro. Il nuovo bonus sostituisce il precedente nel registro, non modifica la base e non consuma punti progressione. È permanente, può superare il limite e si somma alla vitamina. La scelta e la sostituzione sono confermate dal Master.

00_schema.sql aggiunge effect_definitions_json soltanto se manca. Eseguirlo prima dei seed. I due seed originali e quello della Caramella Rara richiedono @applica=1 e @motore_compatibile=1 per scrivere. Eseguire ogni file prima in anteprima. I risultati diagnostici segnalano eventuali descrizioni o ID diversi.

I nove profili cure e gli altri 56 strumenti contenuti nel pacchetto sono esclusi da questo aggiornamento.
