# Verifica e handoff Campagne v0.4
7 dicembre 2026. **114/114 asserzioni isolate JS superate**, eseguite nel medesimo ambiente JS che ha serializzato createPolicy e runTests nei file versionati. 7 gruppi: identità 13, ruoli 16, PG condiviso e scope 20, catalogo/copia 24, Distribuzione 15, receipt 6, lifecycle 20. Zero fallimenti. Non è esecuzione Node CLI, PHP, MariaDB o browser. Riproduzione: node prototypes/policy_test.mjs da docs/campaigns. Nessuna mutazione di gioco, dati reali, SQL, produzione o workflow.

## Copertura funzionale e gate
| Decisioni | Copertura di riferimento | Residuo |
|---|---|---|
| Q01, Q12 | login zero/una/più membership, revisione contesto | sessione reale, selector, PWA/cache, tenant query |
| Q02–03, Q07–09 | Admin separato, capability Master uguali, nomina Admin, nessun accesso segreti implicito | bootstrap, revoche, invito, gestione ultimo Admin/Master, route e audit reali |
| Q04, Q13–14 | catalogo ufficiale/locale, scrittura, visibilità e proiezione | scope SQL, import, editor, profili e controlli anti-override |
| Q05, Q19–20 | lifecycle e manifest di purge, no clone | creazione reale, secondo tenant gate, backup/restore, journal, cancellazione file |
| Q06, Q15–16 | copia autorizzata, ID nuovo, indipendenza, collisioni, rifiuto tipo non inventario | persistenza, FK/JSON/assets, lock, revoca durante copy, audit |
| Q10–11 | stesso PG per due account, assegnazione, revoca, replay differente attore | PK/FK reali, writer CAS, effetti e UT una sola fonte |
| Q17–18 | snapshot quantità finite/illimitate/zero, policy/config indipendenti, niente storico/grant | H1–16 v0.2 di Luoghi, writer, presenza, prezzi, effetti, H16, collaudo concorrenza |
| Q21 | nessun nuovo modello istanze d'inventario nel progetto | regressioni stack/dosi/held e writer effettivi |

## Matrice test integrati CAM-T01–40
Lo stato di **tutti** i test CAM-T01–40 rimane NON ESEGUITO come integrazione. Le prove pure sono indizi parziali, non equivalenze. T04–12, T23, T26, T28–39 (eccetto parti DB) hanno copertura concettuale parziale nel prototipo. T01–03 upgrade/fresh, T13–22 writer/clock/battle/asset/COM/UT, T24–25 log/concorrenza, T27 UI, T40 quantità/dosi/held richiedono necessariamente runtime isolato. Eseguire ogni scenario originale del dossier, aggiornando T13 per H6/H8/H9/H13/H16 e T35–36 per H4/H14, senza cancellare test di regressione E18 o AS. Test negativi di cross-link per ogni route e ogni writer; validare anche errori, count, autocomplete, export, asset, log, cache e richieste stale. Non dichiarare PASS per scenari non eseguiti.

## Gate regia
- confermare scelta fisica campaign_config radice (proposta), compatibilità schema/migrazione e perimetro di R02–R05; non cambiare ordine R00/R01 autonomamente;
- consolidare H1–16 e Q17–18 con Entità/Inventario; non aggiungere secondo stock o secondo motore; H6 rimuove enforcement dei limiti;
- coordinare ACTOR account e PG condiviso nei receipt e nei lock, soprattutto R00 inventario, Luoghi e UT; nessuna duplicazione scheda;
- integrare Console Admin solo dopo guardie backend, mantenere Console Master e stile SILPH; nessun gate grafico superato qui;
- risolvere bootstrap/revoche, stato archiviato, purge/retention, dipendenze media e catalogo; convalidare SQL, DB isolato, concorrenza, build/lint, browser e restore prima di ogni rilascio.

Consegna solo docs/campaigns/. Nessun prompt aggiunto, nessuna migrazione eseguibile o patch applicativa. Fonte funzionale Q01–21 nel dossier v0.3; H4–16 nel delta di Luoghi. I 77 controlli PHP del planner Distribuzione sono dichiarati dalla chat Luoghi e non sono stati rieseguiti in questo lavoro.
