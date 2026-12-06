# Roadmap indicativa
L'ordine definitivo spetta alla chat Codex: Ordine e Prompt. Non implementare automaticamente dopo la pubblicazione.
1. Raccogliere pacchetti e verificare contratti cross-domain (Luoghi, Entità, Moduli, Combattimento, Console, inventario e tempo). Chiudere gate D04/D05/D07/D09, Q01–Q06 del registro.
2. Preflight inventario/dati/tempo; convalidare UT e mapping postazioni, nuclei e compatibilità sfere, profili/mirata e filtro famiglie rare. Piano lock unico; seed 12 materiali + 3 nuclei solo dopo test isolati.
3. Migrazioni additive e validatori dati. Integrazione con Luoghi (editor/API accesso), postazioni e stato Entità. Test schema/autorizzazioni.
4. Motore puro craft/foraging: D6/D10/no_roll, outcome immediato, filtro rare, consumo, ledger, receipt; API idempotente/atomica. Possibile sviluppo isolato prima dei prerequisiti, non attivazione.
5. UI Master e giocatore, Crafting e accesso contestuale Foraging. Test desktop/mobile, regressioni Borsa/MAP/Moduli/Battle/clock. Feature flag se Luoghi non pronta.
6. Playtest quantità/progressione; economia/costi potenziamento rimandati; niente lavori incompleti, scadenze, fonti produttive, commercio o baratto. Attivazione dopo approvazione della regia, niente deploy automatico.
