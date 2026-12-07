# Prototipo isolato di proiezione dati
Estratto di world_facts.php dal prototipo Luoghi 2.0, limitato alla proiezione di proprietà già autorizzate. Nessun accesso a DB o rete, nessun dato di campagna. Non importare nel runtime senza review. La versione MVP può essere più semplice; non richiede un motore di proprietà a soglie né nuove tabelle. Il sistema Entità/Luoghi deve fornire i dati già filtrati per soggetto, revisione, attore e osservabilità; questo helper NON autentica, non valida slot/credenziali reali, non applica effetti, non gestisce storico, non costituisce da solo una barriera di sicurezza. Non passare dati del client come autorizzazioni. Non tratta ACCESS, apertura porte, crafting o altri effetti meccanici. La geometria e l'editor non appartengono a questo dossier.

Esecuzione locale (solo PHP CLI):
- php -l world_facts.php
- php -l test_world_facts.php
- php test_world_facts.php

Risultato 6 dicembre 2026: sintassi OK per entrambi, 10/10 controlli superati (fallimento, difficoltà, modulo mancante, soglie, valore zero, dati riservati/non osservabili, modulo estraneo, esito diretto, parametri incompleti, ambiguità). Nessun DB o test runtime. I due blob pubblicati devono coincidere con gli hash Git dei file testati: a93ae9152a0c48575b5b2dc80749e7594311a819 e 5c39a2530bd015ffa28bdcddb49ad9b8cd570f0a.

## Nuovo nucleo candidato R04 — 7 dicembre 2026
Vedi [IMPLEMENTAZIONE.md](IMPLEMENTAZIONE.md). Contiene due helper backend/frontend con test CLI (47 PHP + 22 TypeScript/Node), integrabili senza nuovo motore dei dadi o schema Entità parallelo. Il precedente world_facts resta facoltativo. Nessuna patch runtime.
