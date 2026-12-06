# Integrazione e dipendenze — proposta, non contratto definitivo
Riferimento vincolante per raccolta: ../coordination/README.md. Non modificare altri pacchetti. La sequenza definitiva spetta a Codex: Ordine e Prompt.

| Dominio proprietario | Console consuma | Console NON fa |
|---|---|---|
| Combattimento / ../combat-rework | card contestuale, partecipante, proiezione, revision, action preview e operazioni autorizzate | nessun ledger/turno/target policy parallelo; tiro libero non è azione; non scrivere PS persistenti da scheda in battaglia; nessuna griglia. |
| Tempo | CampaignTimePanel e revision, giorno/fase/effetti | niente orologio alternativo, nessuna modifica implicita UT o fame. |
| Luoghi | locations.id, POI, presenza, accessi e proiezioni autorizzate | niente nuove posizioni, mappe, loot o inferenza da inArena. |
| Entità | riferimenti all'identità dell'oggetto e operazioni autorizzate | non duplicare guasti/alimentazione/stato porta. |
| Moduli e sinergie | MasterModules, slot/risposte/operazioni esistenti | niente bonus globali, nuovi referti, sinergie o tiro modulo da tiro libero. |
| Crafting/Foraging | accessi live dopo disponibilità del dominio | nessuna gestione ricette, UT, output o inventario paralleli. |
| Inventario / Progressione | borsa e profili, skill, derivati, forme/Mega | nessuna scrittura cieca; skill cleanup coordinato con rollback e manutenzione. |

## Adattatori candidati
- MasterAdminModal ospita page Dashboard e stato quickTarget; ResourceEditor/TrainerEditor ricevono callback onQuick. Conservare editor, query, callback onSaved e invalidazione cache. App.tsx passa account scope. Pannello rapido unificato, focus da definire.
- MasterLiveDashboard: configurazione UI, non fonte dati. MasterLiveCatalog: adapter read-only per bootstrap/admin list/detail; fetch lazy, IDs, non nomi. MasterQuickView: dettaglio e scheda; MasterLiveTools: tiro libero e note. Nomi non obbligatori.
- Il precedente pacchetto propone due endpoint nuovi sotto /api/admin/live/notes e /api/admin/live/rolls; NON sovrascrivere /api/admin/dashboard. Riutilizzare apiRequest, pokelar_require_master e pokelar_roll_pool. Risposte private con Cache-Control no-store; nessuna esposizione in COM, bootstrap player, log generici o storage locale. Autorizzazione server dall'actor, mai dal campo userId inviato.
- Notes GET {notes,revision}, PUT {notes,revision} con compare-and-swap e 409 su revisione obsoleta; limite prototipo 60.000 byte. Roll POST {label,kind,pool,difficulty}; kinds check/raw/chance. GET storico ultimi 50 per account (proposta; paginazione/retention da approvare). Inserire idempotency key prima del rilascio. Vedi JSON per esempi sintetici.
- Schema candidato additivo: master_live_notes(user_id PK/FK app_users, notes MEDIUMTEXT, revision INT UNSIGNED, updated_at); master_live_rolls(id PK, user_id FK, label TEXT, kind ENUM check/raw/chance, pool, difficulty nullable, faces_json TEXT, successes, created_at, index user_id/id). Retention e FK cascade aperti. Integrare schema/install/upgrade coerentemente, non eseguire SQL in questo branch.
- Skill migration: pure plan (skills_json + progression_json) -> skills/state/refund/removed/warnings. Controllare JSON, canonical key e integer, pending/allocated. Valore effettivo una sola volta, non sommare alias/allocazione; rimuovere chiavi/allocazioni e incrementare pending.skills. Se anomalie nessuna applicazione. Dry-run senza UPDATE su staging, backup, manutenzione, niente battle/training attivo, lock righe e rollback integrale; verificare forme/Mega e snapshot prima. Nessuna operazione di migrazione su produzione senza approvazione. Prototipo locale non esegue SQL.

## Gate
Centralizzare prima le proiezioni/azioni del Combat Rework; poi adattare Console Master, con MC-02 verificato prima di usare le skill aggiornate in tiri/progressione. Nuovi collegamenti Luoghi/Entità/Moduli/Crafting solo quando i loro contratti siano disponibili, senza bloccare la dashboard base. Intro separabile. Regia decide l'ordine effettivo. Qualunque decisione tecnica incompatibile con documenti centrali va segnalata, non risolta unilateralmente.
