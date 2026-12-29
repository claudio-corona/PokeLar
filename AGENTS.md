# PokeLar 5.0 · Regole obbligatorie per gli agenti

Completare prima di espandere. Semplificare prima di aggiungere. Riutilizzare prima di riscrivere.
Il proprietario decide priorità, funzionalità e cambiamenti strutturali.

## Prima di lavorare

1. Controlla `git status -sb`, esegui `git fetch origin cloudflare` e verifica il ramo con `git branch --show-current`. Lavora esclusivamente su `cloudflare`.
2. Preserva le modifiche locali. Con albero pulito usa `git merge --ff-only origin/cloudflare`. Se le storie divergono, segnala il problema. Registra il commit di partenza.
3. Leggi nell’ordine questo file, [ROADMAP](ROADMAP.md) e [STATUS](STATUS.md), poi solo i riferimenti tecnici pertinenti.
4. Identifica ID assegnato, dipendenze e criterio di completamento. Verifica il turno con il proprietario e lo stato dell’altro agente, incluse patch non pubblicate.
5. Gli agenti lavorano a turno. Se occupato, attendi il passaggio. Indica il task attivo in STATUS e IN_PROGRESS in ROADMAP. Analizza prima il percorso reale dalla UI ai dati.

## Durante il turno

- KISS, YAGNI, DRY. Scegli la soluzione minima, circoscritta e riutilizzabile. Niente riscritture immotivate, astrazioni o dipendenze superflue.
- Rispetta il task. Segnala subito blocchi e parti incomplete. Chiedi approvazione prima di ampliamenti, nuove funzionalità, cambi architetturali importanti o operazioni distruttive sui dati.
- Preserva autorizzazioni, isolamento, integrità, ricevute e revisioni. Escludi segreti, estratti privati e materiale del manuale da Git e dai servizi esterni.
- Usa [GAME_RULES](docs/GAME_RULES.md). Nessuna regola inventata. Mantieni ID e chiavi tecniche, traduci i testi destinati agli utenti.
- Usa il router Hono e gli helper già disponibili. Confronta il contratto con main senza modificarlo. Conserva la UI quando basta intervenire sul backend.
- Evita documenti duplicati, registri per agente o modulo e test sproporzionati. Le note d’archivio documentano il passato.

## Responsabilità preferenziali

- **Codex** segue backend, database, sicurezza, architettura, regole, integrazioni, migrazioni e revisione.
- **Google AI Studio** segue UI, UX, frontend, editor, MapStudio 2D/3D, Living World e interazioni visive.
- **Qwen Coder locale** segue verifiche, traduzioni, piccoli componenti, pulizie e correzioni circoscritte.
- Sono preferenze. Vale l’assegnazione del proprietario anche quando cambia il turno.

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
4. Distingui implementato, verificato e pubblicato. Indica il prossimo ID consigliato e libera il turno. Lo storico resta in Git.
