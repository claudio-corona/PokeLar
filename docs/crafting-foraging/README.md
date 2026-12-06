# Crafting e Foraging — pacchetto di integrazione PokéLar
Versione 2.1 documentale · 6 dicembre 2026. Destinazione esclusiva: `docs/crafting-foraging/` sul ramo `docs/implementation-plans`. Non runtime.

Audit statico baseline main `3d1639b76ff0a2d1e677357e7620b6295a6f3456`. Leggere prima [regia](../coordination/README.md): i contratti condivisi prevalgono su proposte locali. Non eseguire SQL, non modificare codice o workflow, niente merge/deploy. Nessun dato di campagna, credenziali, dump o link privati. Fonti funzionali: ricettario della chat tematica, supplemento di campagna sulle attività e UT (riferimento privato omesso), audit repository.

## Indice
- [DECISIONI.md](DECISIONI.md): approvate, proposte e questioni aperte, gate.
- [AUDIT.md](AUDIT.md): 14 evidenze e rischi.
- [REGOLE.md](REGOLE.md): regole di gioco e formalizzazione proposta.
- [DATABASE.md](DATABASE.md), [API.md](API.md): contratti proposti, non migrazioni applicate.
- [INTERFACCIA.md](INTERFACCIA.md), [INTEGRAZIONI.md](INTEGRAZIONI.md): UI e confini dei domini.
- [RICETTE.json](RICETTE.json): 126 ricette, soglie, ingredienti, postazioni.
- [POSTAZIONI.json](POSTAZIONI.json): sei specializzazioni, livelli.
- [FORAGING_TABLES.json](FORAGING_TABLES.json): 13 profili riutilizzabili, sei fasce D10 ciascuno (780 slot), 12 ambienti.
- [CATALOGO_RIFERIMENTI.json](CATALOGO_RIFERIMENTI.json): 144 riferimenti generici (ID diagnostico, slug, nome, categoria).
- [MATERIALI_SOLO_DOPO_VERIFICA.sql](MATERIALI_SOLO_DOPO_VERIFICA.sql): 12 definizioni generiche, bozza da verificare.
- [TEST.md](TEST.md), [VERIFICA_DATI.json](VERIFICA_DATI.json), [verify_data.py](verify_data.py): 34 casi di accettazione, controlli statici e validatore isolato.
- [ROADMAP.md](ROADMAP.md), [HANDOFF.md](HANDOFF.md): consegna alla regia.
- MANIFEST.sha256: hash dei file pubblicati, escluso il manifest stesso.

Le strutture di ricette, profili e catalogo conservano i dati della v2.0; la documentazione è stata allineata al README centrale e sanitizzata. I parametri da playtest non sono decisioni irrevocabili. Nessun prototipo UI eseguibile richiesto: le schermate sono specificate, non integrate.
