# Estratto tecnico del candidato v2 — non eseguibile
Il precedente master_live.php era chiamato dentro il dispatcher /admin/ dopo pokelar_require_master. Implementazione candidata: verifica actor.id/role, header Cache-Control no-store. Notes GET legge notes/revision per user_id, default vuoto/rev0; PUT valida stringa e revision, INSERT IGNORE riga iniziale, UPDATE condizionato su revision, 409 se rowCount diverso da 1. Rolls GET ultimi 50 per user_id; POST valida integer pool 1–50, label non vuota max 500 byte, kind check/raw/chance, difficulty 1–50 solo check, usa pokelar_roll_pool e per chance conta i 6, inserisce storico e restituisce risultato. Nessun uso di saveModuleRoll. Il candidato originale manca di receipt/idempotency su POST e va corretto prima di integrare.

Pseudocodice:
    actor = requireMaster(session)
    assert active account
    validate request
    if notes:
        compare-and-swap(actor.id, revision, text)
    if rolls:
        idempotency lookup(actor.id, requestId, hash) [da progettare]
        result = existing_roll_pool(pool)
        classify check/raw/chance
        persist private receipt in transaction [da progettare]
    return authorized projection only

Schema proposto, non DDL eseguibile: vedi 03_INTEGRAZIONE.md. Nessuna SQL eseguita o allegata come migrazione attiva. Integrazione e policy retention/race gestite dalla regia.
