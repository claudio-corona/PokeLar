# Riferimenti locali per Pokelar

> Archivio storico. Per il lavoro corrente consultare [STATUS](../../STATUS.md). Le procedure qui riportate non sono istruzioni operative.

Questi documenti derivano dal Corebook Pokérole 3.0 fornito dall'utente. Sono riferimenti di lavoro, non un database validato. Non utilizzare valori dei videogiochi, PokéAPI o altre edizioni per colmare dati mancanti.

## Priorità delle fonti

1. `Mosse-Pilota-IT.md`: dieci schede a p. 442 controllate contro il manuale, con nomi italiani, formule ed effetti tradotti. Usare questo file per il primo test.
2. `Mosse-3.0.md`: 853 schede individuate automaticamente (comprese manovre), con riferimenti di pagina. Testo EN, non verificato integralmente. 294 schede segnalate per possibili anomalie, tra cui trattini di potenza non rilevati. Il conteggio non prova la completezza.
3. `Abilita-3.0.md`: 42 schede individuate nelle pp. 536–541; mancano pp. 542–581.
4. `Strumenti-3.0.md`: pp. 116–130, testo inglese estratto in ordine spaziale; colonne da verificare.
5. `Regole-3.0.md`: capitoli tecnici disponibili; mancano pp. 542–641 nel materiale ricevuto. Le icone non sono trascritte sistematicamente.

## Regole per l'agente

- Preservare ID e relazioni già presenti. Lavorare in un branch separato e su dati di test.
- Non inventare nomi, valori, effetti o interpretazioni in caso di incertezza: indicare pagina e chiedere verifica.
- Per la traduzione conservare le chiavi tecniche EN e tradurre solo i campi destinati all'utente, coerentemente con i termini di Pokelar.
- Non importare in massa estrazioni automatiche. Usare i PDF originali per controllare i simboli e le anomalie, e verificare ogni record prima di un aggiornamento definitivo.
- Non inviare materiali del manuale o della campagna a servizi esterni. Non pubblicarli su GitHub senza autorizzazione.
- Chiedere autorizzazione prima di migrazioni, modifiche distruttive, commit, push e merge.

## Installazione

Estrarre la cartella `docs` nella radice di Pokelar. Aggiungere `docs/pokerole/` al `.gitignore` se non si desidera versionare i riferimenti. Attenzione: il gitignore non rimuove file già tracciati.

Prompt iniziale: "Leggi docs/pokerole/README.md e docs/pokerole/Mosse-Pilota-IT.md. Analizza il repository e proponi un aggiornamento delle sole dieci mosse pilota. Non modificare la struttura del database senza approvazione."
