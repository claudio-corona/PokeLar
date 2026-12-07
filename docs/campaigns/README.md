# PokéLar — Dossier Campagne v0.4
7 dicembre 2026 · consegna tecnica candidata, **21/21 decisioni funzionali approvate**, nessun runtime, SQL, merge o deploy. Raccordo con H1–H16 Luoghi e con la regia. Fonte canonica delle decisioni: ARCHITETTURA_CAMPAGNE.md v0.3; i documenti v0.4 precisano i dettagli tecnici e, per Distribuzione, recepiscono H4–H16 successivi (in particolare H6 elimina limiti, H14 copia stock corrente). Non modificare i dossier altrui autonomamente.
| Documento | Contenuto |
|---|---|
| [ARCHITETTURA_CAMPAGNE.md](ARCHITETTURA_CAMPAGNE.md) | Q01–21, matrice 46 tabelle, 40 scenari integrati non eseguiti |
| [DATABASE.md](DATABASE.md) | schema candidato, namespace, ownership, membership condivise, raccordo Distribuzione |
| [API_ACL.md](API_ACL.md) | capability, API, contesto, revoca, co-controllo, cache/receipt |
| [CONSOLE_ADMIN.md](CONSOLE_ADMIN.md) | navigazione, permessi, gestione e SILPH gate |
| [MIGRAZIONE_E_ROADMAP.md](MIGRAZIONE_E_ROADMAP.md) | sequenza proposta, backfill, rollback, ciclo vita e purge |
| [prototypes/README.md](prototypes/README.md) | riferimento puro JS e test isolati, limiti |
Runtime audit: 3d1639b76ff0a2d1e677357e7620b6295a6f3456. Snapshot documentale consultato: 94dfa4aecd71e7635e962e3168f48bcc3ba78c6b. Il coordinatore sceglie sequenza e integra contratti condivisi, non la chat tematica. Non è un prompt operativo. Nessuna nuova decisione funzionale implicita. Scelte fisiche candidate: riuso campaign_config, PK membership composta, scope catalogo non nullo per namespace, gestione lifecycle fail-closed. Gate residui: schema MariaDB effettivo, tutti i consumer, concorrenza reale, UI e backup/restore/purge; H16 e writer Distribuzione con Entità/Inventario; bootstrap/revoche e policy archiviata da validare. Non attivare seconda campagna prima dell'isolamento completo.
