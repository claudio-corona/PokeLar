# PokéLar — Entità interattive
Versione 0.4 consolidata · 2026-12-07 · chat Codex: Terminale Silph

**Stato: baseline funzionale approvata: Q01–Q12 (12/12) e selezione minigiochi. Dossier preparatorio pronto per revisione incrociata R04; contratti tecnici, porting e collaudo ancora aperti.** Questo dossier consolida la baseline precedente v0.3 ai fini del coordinamento; contiene solo esempi sintetici. Percorso assegnato: docs/entities/. Coordinamento: [README centrale](../coordination/README.md).

| File | Contenuto |
|---|---|
| ENTITA.md | Baseline approvata, dodici decisioni confermate e gate tecnici |
| FUNZIONI_ENTITA.md | Inventario ENT-F01–F17, roadmap ENT-D01–D10 |
| AUDIT.md | Audit statico preliminare dei due repository e perimetro del recupero |
| INTEGRAZIONE.md | Dipendenze e confini tra domini, rischi trasversali |
| fixtures/entities.example.json | Esempi sintetici non canonici, non seed |
| tests/ACCEPTANCE.md | Casi di accettazione e limiti della verifica |
| tests/validate-fixtures.mjs | Validatore isolato dei soli dati dimostrativi |

Fonte funzionale: decisioni della chat Entità del 6 dicembre, documenti locali v0.1/v0.2 e approvazioni del 6 dicembre e conferma esplicita Q07–Q12 del 7 dicembre 2026. Baseline audit PokéLar: main 3d1639b76ff0a2d1e677357e7620b6295a6f3456. Terminale-Silph: audit storico f3e77af22d77d30cd5c8909eb35e67cadd574f58; editor macchinari/circuiti verificati staticamente nell'audit incrementale del commit 859f63e797f38d76a50d822fafdb5b042fc638cd. Nessun codice privato ripubblicato. Selezione approvata: mantenere 12 tipi, escludere node_connection.

La consegna NON comprende un prompt Codex, SQL, migrazioni, codice applicativo, porting di minigiochi o prototipi eseguibili degli editor: questi richiedono contratti tecnici consolidati, preflight e integrazione. Le bozze grafiche mostrate in chat erano illustrative, non componenti pronti. Non eseguire SQL, non modificare runtime o workflow, non fare merge o deploy. Il branch è pubblico: non inserirvi segreti, media privati, soluzioni di campagna, credenziali o dati reali. L'ordine definitivo compete al coordinatore.

Verifica statica dei fixture: `node docs/entities/tests/validate-fixtures.mjs` dalla radice del repository (nessuna dipendenza esterna). Non è un test runtime.

## Aggiornamento audit e approvazione v0.4
Consultato Terminale-Silph main 859f63e797f38d76a50d822fafdb5b042fc638cd: [AUDIT.md](AUDIT.md), nuova sezione. [TERMINALI_MACCHINARI.md](TERMINALI_MACCHINARI.md) registra ENT-Q07–Q12 approvate integralmente il 7 dicembre 2026. Non sono approvati automaticamente schema, API o dettagli tecnici. Nessun prototipo/porting o test runtime eseguito.

## Dossier preparazione tecnica R04 (6 dicembre 2026)
- [MINIGIOCHI.md](MINIGIOCHI.md), [catalog/Puzzles.json](catalog/Puzzles.json): audit dei 12 tipi/11 componenti e parametri sorgente.
- [CONTRATTO_REGIA_DATI.md](CONTRATTO_REGIA_DATI.md): contratto logico, mappa porting e gate, nessun DDL.
- [MODELLI_E_MATERIALI.md](MODELLI_E_MATERIALI.md), [fixtures/models.example.json](fixtures/models.example.json): cinque modelli sintetici e raccordo catalogo.
- [tests/TECHNICAL.md](tests/TECHNICAL.md), [tests/TECHNICAL_RESULTS.json](tests/TECHNICAL_RESULTS.json): 67 controlli isolati PASS, 16 gate runtime non eseguiti. Runner e prototipo puro sotto tests/ e prototypes/, fixture technical-cases.json.
Q07–Q12 sono approvate. Fixture, funzioni isolate e contratti restano esempi/proposte tecniche, non implementazione finale. Non importare codice privato o asset. Non è porting React/PHP, non è prova DB/API. Il coordinatore R04 decide schema e sequenza.

## Handoff al coordinatore (7 dicembre 2026)
Aggiornare alla prossima revisione il registro centrale DECISIONS.md, il gate R04 e INT-13: Q07–Q12 non sono più aperte funzionalmente. Non modificati i file degli altri domini. Restano D04/D07/D09 (POI, operatività/porta, concorrenza), policy NERO, raccordo AS-Q04, compatibilità item, schema/ACL/tempi/validazione e collaudo. Nessun nuovo test runtime eseguito con v0.4; 67 controlli isolati restano l'ultimo esito registrato.

## Revisione raccordi R04
[R04_RACCORDI.md](R04_RACCORDI.md): confronto con i pacchetti tematici e la regia al commit fed78a67832dca2f58bbd3e30fa99d6b26a201b8; dieci proposte di raccordo, otto gate residui con proprietari, dodici scenari di integrazione da collaudare. Nessuna nuova decisione funzionale o test runtime; sottoporre al coordinatore senza alterare i contratti degli altri domini.
