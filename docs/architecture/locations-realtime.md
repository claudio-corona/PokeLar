# Luoghi: sincronizzazione attuale e futura architettura realtime

## Implementazione attuale

Le viste giocatore e Regia Master condividono `SceneSync`: un solo GET simultaneo per canale, letture periodiche senza lock delle azioni e deduplicazione delle letture manuali/periodiche. Le azioni HTTP restano serializzate dal lock esistente. Prima di una scrittura viene invalidata la generazione delle letture già partite: le loro risposte, anche gli errori, non possono sostituire la scena successiva. Dopo l'azione si recupera una proiezione corrente. Un aggiornamento richiesto nella nuova generazione aspetta la vecchia lettura senza sovrapporne una seconda.

Il server conserva l'autorità: revisioni attese, autorizzazioni, posizione e ricevute idempotenti non vengono riscritte dal client. Un conflitto resta un conflitto, senza ripetere automaticamente una mutazione con una revisione nuova. Risposte identiche mantengono lo stesso oggetto React. Il cambio di contesto disattiva il precedente sincronizzatore; selezioni e viewport non dipendono dai tick del timer. La mappa resta montata anche mentre cambia il blob autorizzato: i vecchi pixel vengono nascosti subito. Il polling viene sospeso quando la pagina non è visibile e riprende al focus. La cronologia delle interazioni ha un canale separato, anch'esso senza sovrapposizioni.

## Proposta futura: SSE centralizzato, non implementato

Per un gioco a turni con comandi HTTP già idempotenti, SSE è preferibile a WebSocket: servono soprattutto notifiche server → client, riconnessione e aggregazione degli aggiornamenti. WebSocket avrebbe senso solo introducendo vera comunicazione bidirezionale frequente, presenza collaborativa o cursori condivisi. Non spostare i comandi di gioco sul trasporto realtime.

Una sola connessione per sessione applicativa, gestita da un provider centrale sopra Luoghi, notifiche e Console Master. Nessuna connessione per marker, finestra o componente. Usare uno stream fetch con Bearer e contesto campagna: EventSource nativo non supporta gli header già usati. Non mettere token in query string. Il provider distribuisce invalidazioni ai canali HTTP esistenti, con coalescenza e una sola lettura aggiornata per vista.

Flusso proposto:

1. La transazione di un comando registra un evento dopo la mutazione, tramite un outbox transazionale futuro. Nessuna nuova tabella viene aggiunta da questa modifica.
2. Un worker separato pubblica nel broker (ad esempio Redis Streams). Lo stream non deve occupare un worker PHP-FPM per ogni utente.
3. Un servizio SSE dietro Nginx autentica sessione, appartenenza e contesto; verifica periodicamente le revisioni di autorizzazione e riceve le revoche.
4. Il client riceve solo un'invalidazione autorizzata; recupera il DTO attraverso le API attuali. Le proiezioni Master non vengono mai inviate ai giocatori.

Non trasmettere coordinate nascoste, nomi, ID interni o revisioni globali negli eventi. Anche la frequenza delle invalidazioni può rivelare attività in luoghi segreti: filtrare i destinatari usando la visibilità effettiva; in alternativa usare notifiche aggregate a intervallo fisso. I cursori di ripresa devono essere opachi e vincolati a utente, campagna e sessione, mai un contatore globale del database.

Alla riconnessione effettuare una rilettura completa della proiezione autorizzata prima di riattivare le azioni. Se il cursore è scaduto, invalidare la cache invece di riprodurre eventi arbitrari. Alla revoca chiudere lo stream e svuotare scena e immagini protette. Durante il funzionamento normale una notifica non deve azzerare bozze, selezioni o zoom. Le mutazioni mantengono requestKey e revisioni anche in presenza di riconnessioni.

## Esercizio su Cloudways

Verificare supporto al processo persistente separato e configurazione del proxy, buffering disabilitato, heartbeat, timeout, limiti connessioni e backpressure. Con più processi usare un broker condiviso, non un elenco di connessioni in memoria PHP. Aggregare gli eventi ripetuti e imporre code limitate: un client lento riceve un'invalidazione completa, non una coda infinita. Valutare un leader per schede browser multiple tramite BroadcastChannel, senza condividere dati fra account o contesti diversi.

Mantenere il polling come fallback con backoff e jitter, disattivandolo solo quando lo stream è sano; evitare doppio polling più SSE. Prima di un'implementazione futura confrontare latenza, connessioni simultanee, costo operativo e gestione delle revoche. Occorrono verifiche mirate di riconnessione, isolamento campagna, perdita permessi e recupero dopo il riavvio del servizio. Questa proposta non configura servizi, proxy, broker o migrazioni.
