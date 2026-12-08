# CAM-D3 — primo intervento runtime, 8 dicembre 2026

Commit applicativo `20d3b87fc1ed7660efa7a5517e8840e2ddee4fbd` su `work/r00-r01`. Main invariata `3d1639b76ff0a2d1e677357e7620b6295a6f3456`. Nessun deploy, SQL reale o merge.

## Intervento e verifica
- Default legacy single-campaign preservato finché non consolidata migrazione CAM; barriera fail closed prima di migrazioni automatiche e tutte le rotte se secondo root o marker backfill/Admin, compreso health. Il cutover richiede comunque quiescenza.
- Dispatcher HTTP distinto, solo preview privata CLI-server loopback + DB senza networking + session secret esplicito, non disponibile per produzione. Contesto e revisione obbligatori per contenuti, token firmato con UID/email/Google subject/auth revision, no fallback legacy. Nessuna rotta non convertita e nessuna mutazione eseguita in preview.
- Prima conversione: /auth/me (metadata, no legacy trainer bundle), /trainers/peers, /locations/published, /media/asset/:id (solo immagini luoghi), /admin/com/messages e /com/messages (GET). Scope SQL, redaction PG, ACL immagini e alias fisici cross-scope, no-store, verifica revoca e revisione.
- [CI CAM-D3](https://github.com/claudio-corona/PokeLar/actions/runs/48037516063); job [HTTP 147377981869](https://github.com/claudio-corona/PokeLar/actions/runs/48037516063/job/147377981869) completato success: legacy barrier PASS; T09_PEERS, T18_LOCATIONS, T19_MEDIA, T20_COM read, T07_REVOCATION PASS nel percorso preview reale; test positivi A/B, non solo rifiuti. Backup/upgrade job concluso success. Consultare lo stato complessivo della CI nel run.
- I 7 blocchi storici del verbale CAM-G restano riferimento: cinque percorsi di lettura/revoca dimostrano correzione in preview, non certificazione dell'intero scenario Txx. T14/T15 (clock/hunger e battaglia) ancora non convertiti, scritture rifiutate 503, non PASS. I test originali rimangono nel commit 686a418.

## Residui e ordine operativo
1. COM invio/broadcast/base/read/unread/delete: stesso dominio e writer, scope + revalidazione transazionale, controllo destinatari/attore e audit. Niente nuova implementazione parallela permanente.
2. Tempo: campagna canonica, clock, batch fame/sazietà/effetti, gate lotte, target e storico. Conservare regole e chiamate item/vitamine/mega/progressione/lotta; un solo motore, verifica A/B e lock. Non confondere 503 con correzione.
3. Login Google verificato e claims, registrazione/inviti, sessione e client context (selector, media/cache, polling); tutte le letture/scritture/receipt e ACL effettive, incluse Console Master, trainer bundle, inventario, DEX, ARCHIVE, media non-location, moduli, bulk. Nessuna esposizione di avatar in preview finché policy asset pronta.
4. CAM-E UI/API, CAM-F raccordo e CAM-G matrice integrale; soltanto allora cutover concordato. Nessun R01 prima di CAM e ricezione COM-37/38.

**NO-GO multicampagna invariato**. Il primo blocco di correzioni applicative è collaudato su HTTP isolato; le route residue restano chiuse.
