# PokéLar — diagramma delle relazioni esecutive v1.2
7 dicembre 2026. Fonte: EXECUTIVE_PLAN.md §1–2, EXECUTION_CONTRACTS.md, FINAL_FUNCTIONAL_DECISIONS.md. Snapshot regia 3b78929b4a6f9b3da135ac0f1bb1b8ea0086c0e1. R00 avviata sul ramo work/r00-r01, commit 1c238453c5c93eecbc575b75fce7315db33bd424, non collaudata integralmente. Otto fasi operative e 19 dipendenze dirette (7 di sequenza +12 aggiuntive). Le relazioni transitive non sono duplicate. R06 sospesa.
```mermaid
flowchart TD
  subgraph L1["Release 1 — Stabilizzazione"]
    R00["R00 · Sviluppo concluso, CI 10/10"]
  end
  subgraph L2["Release 2 — PokéLar Core"]
    CAM["CAM · Campagne (prossima)"]
    R01["R01 · Combattimento"]
    R02["R02 · Console Master"]
  end
  subgraph L3["Release 3 — Esplorazione"]
    R03["R03 · Luoghi"]
  end
  subgraph L4["Release 4 — Interazione"]
    R04["R04 · Entità e Moduli"]
    DIST["R04-D · Distribuzione"]
  end
  subgraph L5["Release 5 — Sopravvivenza"]
    R05["R05 · Attività Secondarie"]
  end
  R00 --> CAM --> R01 --> R02 --> R03 --> R04 --> DIST --> R05
  R00 -. inventario e writer .-> DIST
  CAM -. contesto e ACL .-> R02
  CAM -. ownership .-> R03
  CAM -. scope .-> R04
  CAM -. scope e cataloghi .-> DIST
  CAM -. clock e membership .-> R05
  R01 -. presenza e ambiente .-> R03
  R02 -. console condivisa .-> R04
  R02 -. skill e progressione .-> R05
  R03 -. presenza e POI .-> DIST
  R03 -. contesto fisico .-> R05
  R04 -. riparazione e dispositivo .-> R05
  R06["R06 · Sinergie — sospesa"]
  classDef active fill:#173b33,stroke:#499b82,color:#e7f8f2;
  classDef deferred fill:#1f2937,stroke:#64748b,stroke-dasharray:5 5,color:#e2e8f0;
  class R00 active
  class R06 deferred
```
Le frecce continue indicano la sequenza; le tratteggiate dipendenze dirette ulteriori. I rilasci sono finestre proposte, subordinate ai gate, non deploy autorizzati.

| Fase | Prerequisiti diretti | Raccordo principale |
|---|---|---|
| R00 | main baseline | Sicurezza, lock, inventario, media, schema |
| CAM | R00 | Radice campagna, membership, ACL, clock e cataloghi |
| R01 | CAM | Autorizzazioni e contesto encounter |
| R02 | CAM, R01 | Console Master distinta Admin, dashboard e progressione |
| R03 | CAM, R01, R02 | Ownership, presenza/ambiente battaglia, viste Master |
| R04 | CAM, R02, R03 | Contesto, regia, POI/Entità e dispositivo |
| R04-D | R00, CAM, R03, R04 | Writer, cataloghi, presenza, istanza e operazione unica |
| R05 | CAM, R02, R03, R04, R04-D | Clock, skill/TP/Will, luoghi, riparazioni, writer e inventario |
| R06 | Sospesa | Preservare quattro sinergie esistenti, nessuna nuova |

Gate trasversali G0–G6 per tutte le fasi. Nessun branch per ogni sottotask, nessuna attivazione automatica dopo commit. I legami funzionali sono precisati nella matrice dei contratti: la mappa qui è la DAG esecutiva, non un ERD di tutte le tabelle né l'intero call graph PHP.

## Chiusura sviluppo R00 — 8 dicembre 2026
[R00_CLOSEOUT.md](R00_CLOSEOUT.md): runtime d8d5924cab05b2c13c00c3ec4752de45bd685c57, CI 12 10/10 PASS, 17 commit e 35 file da main. Backup/restore e upgrade legacy sintetico verificati. R00 baseline sviluppo conclusa, G6 deploy bloccato, T01–12 con copertura parziale esplicitata e 4 moderate dev-only residue. Prossimo CAM-A su stesso ramo, audit sola lettura; gate writer/ACL/migrazione prima delle mutazioni dipendenti. Delta COM31–36 approvato secondo dossier type-fix e ui, inserito in R01.4/5/8, nessuna modifica runtime R00. Ordine invariato.
