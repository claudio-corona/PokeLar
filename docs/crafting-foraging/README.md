# Crafting e Foraging — pacchetto di integrazione PokéLar
Versione 2.3 documentale · 6 dicembre 2026. Destinazione esclusiva: `docs/crafting-foraging/` sul ramo `docs/implementation-plans`. Non runtime.

Audit statico baseline main `3d1639b76ff0a2d1e677357e7620b6295a6f3456`. Leggere prima [regia](../coordination/README.md): leggere anche [DECISIONS.md](../coordination/DECISIONS.md), [MASTER_ROADMAP.md](../coordination/MASTER_ROADMAP.md) e [R00_PREFLIGHT.md](../coordination/R00_PREFLIGHT.md). I contratti condivisi prevalgono su proposte locali. Non eseguire SQL, non modificare codice o workflow, niente merge/deploy. Nessun dato di campagna, credenziali, dump o link privati. Fonti funzionali: ricettario della chat tematica, supplemento di campagna sulle attività e UT (riferimento privato omesso), audit repository.

## Indice
- [DECISIONI.md](DECISIONI.md): approvate, proposte e questioni aperte, gate.
- [AUDIT.md](AUDIT.md): 14 evidenze e rischi.
- [REGOLE.md](REGOLE.md): regole di gioco e formalizzazione proposta.
- [DATABASE.md](DATABASE.md), [API.md](API.md): contratti proposti, non migrazioni applicate.
- [INTERFACCIA.md](INTERFACCIA.md), [INTEGRAZIONI.md](INTEGRAZIONI.md): UI e confini dei domini.
- [RICETTE.json](RICETTE.json): 126 ricette attive, due ID ritirati, modalità di tiro, soglie, ingredienti, postazioni.
- [POSTAZIONI.json](POSTAZIONI.json): sei specializzazioni, livelli.
- [FORAGING_TABLES.json](FORAGING_TABLES.json): 13 profili riutilizzabili, sei fasce D10 ciascuno (780 slot), 14 ambienti (13 profili riutilizzati). Famiglie rare opt-in.
- [CATALOGO_RIFERIMENTI.json](CATALOGO_RIFERIMENTI.json): 147 riferimenti generici (ID diagnostico, slug, nome, categoria), inclusi tre nuclei speciali.
- [MATERIALI_SOLO_DOPO_VERIFICA.sql](MATERIALI_SOLO_DOPO_VERIFICA.sql): 12 definizioni generiche e 3 nuclei speciali, bozza da verificare.
- [TEST.md](TEST.md), [VERIFICA_DATI.json](VERIFICA_DATI.json), [verify_data.py](verify_data.py): Casi di accettazione e regressione aggiornati, controlli statici e validatore isolato.
- [ROADMAP.md](ROADMAP.md), [HANDOFF.md](HANDOFF.md): consegna alla regia.
- MANIFEST.sha256: hash dei file pubblicati, escluso il manifest stesso.

La v2.2 recepisce il confronto con il supplemento di design del 3 novembre e le decisioni esplicite del 6 dicembre, mantenendo l'architettura v2.1. I 780 slot originali sono invariati; la policy rare modifica la disponibilità effettiva. Le due ricette non compatibili con il manuale sono ritirate; due alternative da reagenti le sostituiscono nel conteggio. Le versioni storiche restano nella cronologia Git. Nessun sistema di lavorazioni incomplete, scadenze, produzione periodica o commercio. I parametri da playtest non sono decisioni irrevocabili. Nessun prototipo UI eseguibile richiesto: le schermate sono specificate, non integrate.

## Raccordo v2.3 — AS-01–04 (R05)
Crafting (cucina inclusa) e Foraging sono due attività del menu unico Attività Secondarie, insieme a Riparazioni, Riposo Extra e Allenamento Pokémon. Attività Secondarie possiede finestra, budget UT, preventivi e receipt; Crafting/Foraging possiede ricette, capacità postazioni e profili, non un secondo ledger. Luoghi fornisce contesto e configurazione; E18 approva esplicitamente ogni raccolta fisica e non entra nel Foraging. Le decisioni AS-Q01–06 restano aperte, inclusi budget individuale/gruppo e regole riposo/training. Le fixture v2.2 restano identiche; v2.3 modifica solo i contratti documentali.
