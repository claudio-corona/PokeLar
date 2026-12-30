# PokeLar 5.0 · Regole obbligatorie per gli agenti

Principio fondamentale: **fallo com'era prima, ma che funzioni su Cloudflare.**
PokeLar è un'applicazione già esistente: non progettiamo un nuovo prodotto, migriamo l'originale.
Il codice PHP originale è il riferimento funzionale della migrazione. La priorità è un'applicazione funzionante, non un'architettura perfetta: se una funzionalità funzionava nel vecchio PokeLar, deve funzionare allo stesso modo nel nuovo.

## Perimetro

- Lavora esclusivamente sul branch `cloudflare`; allinea con `origin/cloudflare` prima di iniziare.
- Priorità alle fasi 0.00–3.00. Le espansioni dalla fase 4.00 sono congelate: nessun agente può prenderle in carico senza sblocco esplicito del proprietario.
- Mantieni il comportamento originale e i contratti API esistenti, con frontend e regole di gioco invariati salvo modifiche esplicitamente approvate. Conserva la UI quando basta intervenire sul backend.
- Adatta direttamente il codice a Workers, D1 e R2 e riutilizza il codice Cloudflare già funzionante (router Hono, helper, smoke e controlli esistenti).
- Non riprogettare funzionalità esistenti senza necessità tecnica concreta. Correggi i problemi reali che riscontri; non ampliare il prodotto.

## Metodo

- Privilegia l'implementazione rispetto all'analisi prolungata. Evita riletture ripetitive degli stessi file.
- Non produrre documenti intermedi, specifiche, planner, astrazioni o test ridondanti se non strettamente necessari.
- Confronta il contratto con il PHP di riferimento senza modificarlo; mantieni ID e chiavi tecniche e i testi per gli utenti in italiano così come nell'originale.
- Usa [GAME_RULES](docs/GAME_RULES.md): nessuna regola inventata.
- Esegui verifiche proporzionate a complessità e rischi: smoke locali e TypeScript quando cambiano codice o rotte, `php -l` solo sui file PHP modificati, dati sintetici isolati nei test.
- Privilegia il collaudo funzionale in staging rispetto all'accumulo di verifiche teoriche e verifica che la funzionalità sia realmente utilizzabile.
- Aggiorna ROADMAP e STATUS in modo sintetico: registra la presa in carico all'inizio e aggiorna solo la tua sezione alla consegna.

## Coordinamento

- Codex, Google AI Studio e Qwen locale possono lavorare in parallelo su qualunque task libero. Nessuna specializzazione o sequenza obbligatoria: contano solo sovrapposizioni reali.
- Se un incarico è in corso su un'area, scegli un altro task libero e conserva gli aggiornamenti degli altri agenti.
- Quando sei autorizzato a lavorare in autonomia, passa al task successivo senza attendere.

## Obbligatorie in ogni caso

- Sicurezza, autorizzazioni e isolamento tra campagne.
- Integrità dei dati e protezione delle operazioni sensibili (ricevute, revisioni, concorrenza, ripetizione).
- Regole Pokérole e decisioni di gioco approvate.
- Protezione dei dati e delle credenziali: niente segreti, estratti privati o materiale del manuale in Git o nei servizi esterni.
- Operazioni distruttive sui dati, cambi architetturali importanti e pubblicazione in produzione richiedono approvazione esplicita del proprietario. La prima approvazione non autorizza la seconda.
- Commit e push solo quando autorizzati; dopo il push verifica SHA remoto ed esito CI.

## Consegna

1. Esegui le verifiche pertinenti, dichiara quelle non eseguibili e aggiorna ROADMAP e STATUS in modo sintetico.
2. DONE solo con obiettivo raggiunto, perimetro rispettato, controlli superati e nessuna regressione nota; altrimenti IMPLEMENTED.
3. Commit circoscritto, push autorizzato, SHA remoto e CI verificati. Distingui implementato, verificato e pubblicato; lo storico resta in Git.
