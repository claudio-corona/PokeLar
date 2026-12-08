# Verifica statica degli innesti (8 dicembre 2026)

Runtime verificato direttamente su GitHub: work/r00-r01 a d8d5924cab05b2c13c00c3ec4752de45bd685c57. Tutte le 19 ancore di edits.json sono state trovate una volta sola sui sette file reali; il diff candidato è stato costruito da quei contenuti e la ricostruzione delle sette versioni modificate coincide esattamente con l'applicazione delle sostituzioni. 24 hunk, 7 file esistenti + 5 file nuovi. I cinque file nuovi non esistono nell'albero del commit runtime indicato. Nessuna modifica runtime pubblicata.

| Sorgente | Blob | Ancore |
|---|---|---:|
| public/api/battle_routes.php | 7de810ed4c36dcd8fcbeddb879665e6e6a4190af | 6 |
| public/api/battle_effects.php | f3aab9a2d0b2e6fc61a3b9d2c5445f65dd7ff6db | 4 |
| public/api/battle_will.php | 8714be44666e833ef0d595d7b8a0dc1241a3515b | 1 |
| public/api/battle_move_profiles.php | 6fe5e7e0314ae4859e011dcb8a9ff327d0e31e70 | 2 |
| src/components/TypeEffectivenessChart.tsx | 64e27e43eb3a2f43e6047184fb964cafc889dcca | 2 |
| src/components/battle/battleModel.ts | 558340c81ef5093709f7da4567c4739d6d8978e6 | 1 |
| src/components/battle/BattleView.tsx | 76db0eb7279d06ff131a49be9f01be9b7addd764 | 3 |

Diff pronto: COM32-COM36.patch (non include COM31/35; applicare prima il loro patch secondo ordine regia). Verificare git apply --check sul checkout autorizzato; la verifica statica non sostituisce quel gate. Il generatore prepare_patch.py è un'alternativa read-only se gli offset cambiano, non una seconda patch da applicare. Verificato con git apply --check e apply su fixture sintetica; rifiuta riapplicazione. I risultati numerici sono nel log RESULTS.txt; non sono test end-to-end. Nessun SQL, merge, deploy, modifica runtime o nuovo branch.
