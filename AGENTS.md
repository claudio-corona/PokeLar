# PokeLar 5.0 · Regole obbligatorie per gli agenti

Priorità unica: completare e verificare su Cloudflare tutte le funzionalità esistenti di PokeLar, senza dipendenze operative da PHP e MariaDB. Limita il lavoro alle fasi 0.00–3.00 e alle funzionalità già avviate e approvate. Riusa ciò che funziona.

## Prima di lavorare

1. Controlla `git status -sb`, esegui `git fetch origin cloudflare` e verifica il ramo con `git branch --show-current`. Lavora esclusivamente su `cloudflare`.
2. Preserva le modifiche locali. Con albero pulito usa `git merge --ff-only origin/cloudflare`. Se le storie divergono, segnala il problema. Registra il commit di partenza.
3. Leggi nell’ordine questo file, [ROADMAP](ROADMAP.md) e [STATUS](STATUS.md), poi solo i riferimenti tecnici pertinenti.
4. Codex, Google AI Studio e Qwen locale possono lavorare contemporaneamente su qualunque area delle quattro fasi. Nessuna specializzazione, preassegnazione o sequenza obbligatoria. Contano solo dipendenze tecniche reali, incarichi in corso, conflitti e approvazioni necessarie.
5. Scegli un task libero, controlla le patch in corso e registra ID, ambito e agente in STATUS e IN_PROGRESS in ROADMAP. Rendi visibile la presa in carico agli altri. Se c’è sovrapposizione, scegli altro lavoro libero. Quando sei autorizzato a procedere autonomamente, passa al successivo senza attendere. Conserva gli aggiornamenti degli altri agenti.

## Perimetro

- Nessun agente può prendere in carico un task DEFERRED. Tutte le espansioni dalla fase 4.00 sono congelate. Solo il proprietario può sbloccarle esplicitamente, anche dopo la chiusura delle fasi attive.
- Preserva requisiti e codice congelato. Sono ammesse solo correzioni indispensabili alla compilazione, alla sicurezza o al funzionamento attuale. Registrale nel task attivo interessato.
- Applica i criteri di rilascio in ROADMAP. Il passaggio in produzione e la dismissione dell’ambiente precedente richiedono verifica e approvazione esplicita del proprietario. La prima approvazione non autorizza la seconda.

## Durante il lavoro

- KISS, YAGNI, DRY. Scegli la soluzione minima, circoscritta e riutilizzabile. Niente riscritture immotivate, astrazioni o dipendenze superflue.
- Rispetta il task. Segnala subito blocchi e parti incomplete. Non ampliare il prodotto. Chiedi approvazione per cambi architetturali importanti o operazioni distruttive sui dati.
- Preserva autorizzazioni, isolamento, integrità, ricevute e revisioni. Escludi segreti, estratti privati e materiale del manuale da Git e dai servizi esterni.
- Usa [GAME_RULES](docs/GAME_RULES.md). Nessuna regola inventata. Mantieni ID e chiavi tecniche, traduci i testi destinati agli utenti.
- Usa il router Hono e gli helper già disponibili. Confronta il contratto con main senza modificarlo. Conserva la UI quando basta intervenire sul backend.
- Introduci architetture, dipendenze, test o documenti solo per necessità concreta. Le note d’archivio documentano il passato.

## Interfaccia e verifiche

- Applica [SILPH_UI_GUIDELINES](SILPH_UI_GUIDELINES.md). Riferimento AI Studio `3d64c595685c7395dfc43054f5cea2b2e6c8044a` e screenshot approvati. Conserva DEX, Status, Borsa, grafica immersiva, tema, JSX, Tailwind, icone, animazioni e controlli dedicati. Niente editor JSON generici per i giocatori.
- Mantieni distinti Console Master, PokéLar giocatore e Battle Organizer. Chiedi approvazione per ridisegni o estensioni ad altre viste. Verifica gli usi condivisi, desktop e mobile alla risoluzione di riferimento, screenshot solo se richiesti.
- Riusa i controlli [esistenti](README.md). Nessun nuovo framework di test, obiettivo artificiale di copertura, mock complesso o test banale. Mantieni test utili e controlli CI. Per grafica preferisci verifica visiva e funzionale.
- Esercita l’ingresso reale. Per regole e calcoli confronta prima e dopo, inclusi casi senza effetto. Per permessi controlla anonimo, revoca, ruoli, proprietà e altra campagna. Per mutazioni verifica concorrenza, ripetizione ed errori senza scritture parziali.
- Usa dati sintetici isolati. Se cambia il router verifica health, media, bootstrap ed errori. Se cambia PHP legacy esegui `php -l` sui file modificati. I test devono fallire con codice non nullo.

## Consegna

1. Esegui le verifiche pertinenti, dichiara quelle non eseguibili. Aggiorna ROADMAP e sostituisci in STATUS le informazioni superate. Aggiorna solo i riferimenti tecnici necessari.
2. DONE richiede obiettivo raggiunto, perimetro rispettato, controlli superati, nessuna regressione nota, documenti coerenti e lavoro pronto alla consegna. Usa IMPLEMENTED se manca verifica sufficiente.
3. Controlla diff, file nuovi e ignorati e workflow attivati. Prepara un commit circoscritto. Commit e push solo quando autorizzati. Verifica SHA remoto ed esito CI. Rispetta i controlli obbligatori e l’approvazione prima del deploy.
4. Distingui implementato, verificato e pubblicato. Aggiorna solo la tua presa in carico e liberala alla consegna. Lo storico resta in Git.
