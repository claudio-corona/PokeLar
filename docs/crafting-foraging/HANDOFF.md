# Consegna a Codex: Ordine e Prompt
Pacchetto docs-only in docs/crafting-foraging/, ramo comune docs/implementation-plans. Audit baseline main 3d1639b76ff0a2d1e677357e7620b6295a6f3456. Consultare ../coordination/README.md e DECISIONI.md prima di qualsiasi implementazione. Rileggere audit dopo modifiche degli altri pacchetti; non toccare le loro cartelle. Non creare branch ulteriori per questa consegna, non fare merge/deploy, non modificare runtime o workflow. Nessun seed SQL eseguito. Non importare dump o pubblicare dati riservati.

Dati: 126 ricette, 13 profili D10 con 780 slot, 12 ambienti, 6 specializzazioni, 144 riferimenti generici; valori da playtest segnalati. Controlli statici su fixture (VERIFICA_DATI.json), manifest ricalcolato dopo sanitizzazione. La v2 sostituisce ricettario v1 come base postazioni, non cambia fonti private o effetti item.

Questioni aperte: UT/clock, livelli/durate esatte, loot tier/quantità e mirata, capacità/rigenerazione, moduli, lock order cross-feature, contratto Luoghi/Entità e preflight catalogo. Non attivare finché gate condivisi chiusi. Possibile prototipo motore puro dietro feature flag; no redesign UI, economia rinviata. La regia gestisce revisione incrociata, prompt Codex e ordine finale.

Criterio completamento implementativo: seed validato, prove TEST.md eseguite su ambiente isolato, no conflitto con luogo/accessi/entità/tempo, nessuna perdita/duplicazione inventario, review prima del merge/deploy. Nessun test runtime dichiarato superato.
