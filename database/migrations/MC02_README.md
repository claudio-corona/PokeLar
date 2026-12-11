# MC02 — Competenze Pokémon: manutenzione e gate R02.1

Implementazione sul ramo runtime work/r00-r01. Nessuna esecuzione su produzione. La rimozione di Empatia e Medicina riguarda solo i Pokémon; i resolver di alias e le competenze Allenatore restano intatti.

## Procedura privata (solo dopo autorizzazione di rilascio)
1. Verificare che lo schema CAM sia completo, i record abbiano una campagna valida e non esistano incontri o scene aperti. Sospendere tutti gli scrittori applicativi e fare backup completo, verificandone il restore su un ambiente isolato. Non lanciare in una sessione di gioco.
2. Configurare il DSN MariaDB privato e le credenziali tramite variabili di ambiente POKELAR_MC02_DSN, POKELAR_MC02_USER e POKELAR_MC02_PASSWORD. Non pubblicare credenziali, dump, output contenenti ID reali o profili.
3. Dry-run (nessuna scrittura): `php scripts/mc02_skill_cleanup.php --campaign=<ID>`. Conservare il digest e il report in privato. Verificare i punti, le origini, gli alias discordanti, Mega, training e snapshot; nessuna conversione automatica di casi ambigui.
4. Solo dopo riconciliazione e approvazione esplicita, con backup verificato e manutenzione ancora attiva: `php scripts/mc02_skill_cleanup.php --campaign=<ID> --apply --digest=<DIGEST> --backup-verified`. Il flag è una dichiarazione dell'operatore, non una verifica automatica del backup. Lo script ricontrolla tutte le righe con lock e applica tutto in una transazione; nessuna scrittura se anomalie o digest differente. Non modifica TP, rango, storico o altre campagne.
5. Ripetere dry-run: zero righe da modificare e zero rimborso. Verificare che l'aumento della riserva punti sia esattamente il valore rimosso; controllare le schede Allenatore e Pokémon. Un profilo Mega incompatibile va ridistribuito separatamente, mai accreditato alla forma normale. Se necessario ripristinare il backup completo prima di riaprire gli scrittori.
6. Gate: CI completa, incluse suite R01 mirate precedentemente non presenti nella matrice; controlli freschi/upgrade, regressioni delle schede, backup/restore e confronto grafico SILPH. La procedura non è un migratore automatico né una route HTTP.

## Limiti attuali
La prova usa fixture sintetiche e non certifica l'inventario dei dati effettivi. I record legacy devono essere riconciliati prima delle scritture che potrebbero perdere punti. Non assumere che la presenza del planner dimostri l'assenza di profili legacy in produzione. Audit di import/cache/snapshot e verifica visiva restano gate. CAM-G e gate R01 restano distinti.
