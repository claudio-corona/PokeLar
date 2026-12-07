# Attività Secondarie — dossier R05 PokéLar
Versione 3.1 documentale · 7 dicembre 2026. Destinazione esclusiva: `docs/crafting-foraging/` sul ramo `docs/implementation-plans`. Non runtime.

Audit statico baseline main `3d1639b76ff0a2d1e677357e7620b6295a6f3456`. Leggere prima [regia](../coordination/README.md): leggere anche [DECISIONS.md](../coordination/DECISIONS.md), [MASTER_ROADMAP.md](../coordination/MASTER_ROADMAP.md) e [R00_PREFLIGHT.md](../coordination/R00_PREFLIGHT.md). I contratti condivisi prevalgono su proposte locali. Non eseguire SQL, non modificare codice o workflow, niente merge/deploy. Nessun dato di campagna, credenziali, dump o link privati. Fonti funzionali: ricettario della chat tematica, supplemento di campagna sulle attività e UT (riferimento privato omesso), audit repository.

## Indice
- [ATTIVITA_SECONDARIE.md](ATTIVITA_SECONDARIE.md): 15 decisioni approvate, ledger individuale, finestra, collaborazione, riposo e Console.
- [ALLENAMENTO.md](ALLENAMENTO.md): regole ufficiali, audit e adattatore training.
- [RIPARAZIONI.md](RIPARAZIONI.md): adattatori Entità e Riposo Extra.
- [AS_CONTRACT.json](AS_CONTRACT.json): contratto funzionale e proposte tecniche distinte.
- [AS_TEST.md](AS_TEST.md), [AS_VERIFICA.json](AS_VERIFICA.json): 63 scenari di accettazione R05 e report 974 assert sintetici eseguiti (251 precedenti +723).
- [prototypes/as-reference.mjs](prototypes/as-reference.mjs), [prototypes/test-as-reference.mjs](prototypes/test-as-reference.mjs): prototipo puro ledger/allenamento e test isolati v3.0.
- [prototypes/as-training-cutover.mjs](prototypes/as-training-cutover.mjs), [prototypes/test-as-training-cutover.mjs](prototypes/test-as-training-cutover.mjs): supplemento v3.1, reset selettivo idempotente, start/completion atomici simulati, cap Will giornaliero e regressioni.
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

## Raccordo v3.1 — AS-01–04 e AS01–AS15 (R05)
Il dossier assume la responsabilità di tutte le Attività Secondarie. AS01–AS15 locali sono approvate il 7 dicembre; il registro centrale precedente richiede aggiornamento da parte della regia. Budget individuale 8 UT default Master-configurabile, finestra globale e individuale, training ufficiale con prove Master e lanci PG autorizzati, costo 2 UT per Pokémon, riposo narrativo, riparazioni Entità, collaborazione. Vedere ATTIVITA_SECONDARIE.md per separazione tra approvazioni e proposte tecniche. Il ledger è unico. E18 resta Luoghi. I dati CF v2.2 (126 ricette/780 slot) e il validatore originale restano identici; VERIFICA_DATI.json è il report storico dei dati CF, non il collaudo v3.1. Nessuna modifica runtime.

AS14/15 (7 dicembre): recupero trainer max +2 Will per giornata tramite training, anche con più Pokémon; eliminazione delle sole sessioni test preesistenti e marker giornalieri al cutover. Nessuna migrazione delle sessioni storiche, nessun azzeramento TP o altri dati. Vedere ALLENAMENTO.md e AS_TEST.md; nessuna cancellazione eseguita sul DB, solo specifiche per R05.
