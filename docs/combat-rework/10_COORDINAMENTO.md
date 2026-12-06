# Consegna al coordinamento — Combattimenti / COM-01–20

Data: 6 dicembre 2026. Competenza: `docs/combat-rework/`. Branch documentale comune: `docs/implementation-plans`. **Pronto per revisione incrociata, non per attivazione runtime.**

## Provenienza e inventario

Audit applicativo: main `3d1639b76ff0a2d1e677357e7620b6295a6f3456` (blob puntuali in [01_AUDIT_CODICE.md](01_AUDIT_CODICE.md)). Pacchetto originario: commit `f25dffd19f7e7b0404f2b87884855d13a0c656cc`. Il ramo comune conteneva già i 27 file originali: verificata identità del tree Git `bd56f23ec79c95fc705394667d791105f5d60d50` prima della consegna. Nessuna duplicazione. Esempi UI resi anonimi nel presente commit; nessun dato di produzione necessario.

| Materiale già disponibile | Percorso |
|---|---|
| Introduzione, audit, regole, specifiche | 00_README.md, 01_AUDIT_CODICE.md, 02_REGOLAMENTO.md, 03_SPECIFICHE.md |
| Catalogo azioni (31) e matrice bersagli | 04_AZIONI.json, 05_BERSAGLI.json, build_catalog.py |
| Specifiche UI | 06_INTERFACCIA.md |
| 70 scenari di accettazione, regressioni, sei prompt | 07_TEST.md, 07_TEST.json, 08_REGRESSIONI.md, 09_PROMPT_CODEX.md |
| Piano di integrazione, guida, prompt preliminare, esiti test | level2/INTEGRAZIONE.md, level2/README.md, level2/PROMPT_INTEGRAZIONE.md, level2/TEST_RESULTS.txt |
| Contratti API sintetici | level2/examples/API_CONTRACT.json |
| Prototipi isolati PHP (4) | level2/php/ActionLedger.php, IntegrationBridge.php, TargetPolicy.php, TrainerPosition.php |
| Prototipi isolati TS/React (2 moduli, 2 componenti nello stesso TSX) | level2/ts/actionPreview.ts, targetSelection.ts, CombatActionInfo.tsx |
| Suite pura | level2/tests/php_tests.php, ts_tests.ts, run.sh |

## Decisioni approvate dalla chat Combattimenti

| ID | Esito |
|---|---|
| COM-01/02/03 | Arena e zona allenatori visibili, posizione chiara, ingresso/uscita secondo le regole del round. |
| COM-04 | Escluso nuovo algoritmo di iniziativa: mantenere la gestione del Master; correggere l'integrazione dei turni protetti. |
| COM-05A/B/C | Comandi a costo automatico; cura medica a due pagatori dalla zona protetta e a uno in mischia; verifica e correzione attribuzione costi formazione. |
| COM-06 | Cerca copertura, raggiungi, abbandona; raggiungimento integrale = zona allenatori provvisoria automatica; perdita protezione gestita dal Master. |
| COM-07/08/09 | Fuori portata generale Master oltre al filtro individuale; bersagli visibili con motivi; allenatori in mischia attaccabili quando compatibile; preservare eccezioni automatiche e autorizzazione singola Master. |
| COM-10 | Indicatori contatto/distanza/supporto, senza metri. |
| COM-11 | Esclusi griglia, movimento spaziale tattico e zone personalizzate. |
| COM-12/13/14/15 | Descrizioni delle manovre e azioni, regole e cardinalità coerenti UI/API, Lotta in presa a un solo bersaglio avversario. |
| COM-16/17/18/19 | Menu Allenatore, schieramento/richiamo/cambio espliciti, anteprima costo. |
| COM-20 | Rendere evidente il rilascio della presa; riuso dell'endpoint esistente. |

Regole di riferimento e interpretazioni applicative in 02_REGOLAMENTO.md. Le firme proposte e gli esempi non sono API già attive. In particolare singolo avversario per Grapple è policy applicativa; due operazioni gratuite complessive in zona protetta preserva interpretazione esistente; nessun nuovo automatismo su regole non approvate.

## Proposte tecniche da validare

- Ledger server-authoritative multi-pagatore `actionCharges`, quote lineup prenotate, FIFO e ricalcolo dopo annullamento, separazione attore/pagatore/bersaglio; fallback per storico, gestione esplicita pending legacy. Non cristallizzare struttura o ordine lock prima dell'audit condiviso.
- `pendingArena`, `coverLocated`, `coverRef`, `manualOutOfRange` e grant monouso per requestId: nomi candidati, non campi obbligatori. CoverRef è riferimento tattico locale, non una seconda entità fisica. Invalidate immediato per perdita copertura, normale rientro al confine del round.
- `targetOptions` con ragioni pubbliche, compatibilità `targetCandidates`, `recallKey` e `deployPokemonId` separati. Conservare autorità del backend, no sostituzione delle regole dinamiche.
- I sei prompt sono fasi **interne** del combattimento, non l'ordine globale definitivo. Il ramo documentale non è ramo di implementazione. Qualunque istruzione pregressa di eseguire il prompt o estrarre lo ZIP va letta come istruzione per un futuro checkout autorizzato dalla regia, non per questo branch.

## Dipendenze e confini (da coordinare, non nuovi contratti approvati)

Fonti di raccordo: [README centrale](../coordination/README.md), [Luoghi — integrazioni](../luoghi/INTEGRAZIONI.md) e [decisioni](../luoghi/DECISIONI.md) D13–D15. Gli altri domini restano proprietari dei loro dati. Nessuna modifica alle rispettive cartelle.

| Dominio | Dipendenza / responsabilità |
|---|---|
| Luoghi (D05, D13–D15) | Confermate decisioni funzionali della chat Luoghi: selezione delle presenze reali all'avvio; azioni esplorative sospese solo per partecipanti; KO resta presente; cattura nella ball del nuovo proprietario; fuga rimuove dalla scena ma conserva scheda; richiamato resta in ball, ancora in campo resta fuori; Master regola posizione finale. `inArena` e copertura non rappresentano presenza fisica. `battle_profile_json.location` resta testo legacy/nota finché D05 definito; nessuna FK inventata. Agganci transazionali, pausa/sospensione, ownership e invalidazione ancora da concordare. |
| Inventario (CF-INT-03, D07/D09) | Riutilizzare helper, profili, dosi, stack, proprietà, riserve, held, cattura e factory canoniche. Distinguere prenotazione azioni da consumo effettivo oggetto. Una transazione per effetti economici e di battaglia; rispettare requestId/revision e rollback. Audit globale lock necessario prima di modificare percorsi condivisi; non attendere approvazione Master sotto lock. |
| Tempo | Stabilizzazione usa ora canonica della campagna, nessuna modifica clock dalla lotta; round non è ora né UT. Non resettare limiti orari a fine round. |
| Crafting/Foraging (CF-INT-02/04) | UT e actionCharges distinti. Nessun consumo di risorse concorrente per partecipanti in lotte attive/sospese nella prima integrazione secondo regia; eccezioni da approvare. Nessuna interazione crafting implicita dal menu battaglia. |
| Entità | Se riparo corrisponde a entità fisica, integrità/stato operativo appartengono a Entità; battaglia usa riferimento/invalidazione autorizzata. Finché D04 aperto, copertura locale Master, niente registro macchinari, HP o FK paralleli. |
| Moduli/Sinergie | Preservare moduleRules/moduleGrants, slot, risposte e operazioni esistenti. Non introdurre nuovi bonus, sinergie o uso modulo gratuito per effetto della revisione ledger. Le capacità e autorizzazioni spettano ai rispettivi domini. |
| Console Master | Riutilizzare BattleControl/BattleView e componenti live, niente seconda gestione combattimenti. Regia decide collocazione, mantenere filtro Master/PG e compatibilità mobile. |

Le fasi puramente interne alla battaglia possono essere progettate/testate in isolamento; non attivare i collegamenti incrociati prima dei contratti stabiliti dalla regia. Non modificare la sequenza centrale.

## Questioni aperte e criticità

| Priorità | Questione | Verifica richiesta prima di chiusura |
|---|---|---|
| Alta | COM-05B doppio costo e turno | `items_v5.php` conferma vecchio pagatore singolo; migrare tutti i consumer e opportunità del Pokémon. Test fallimento, dose, reazioni, budget, rollback. |
| Alta | COM-05C/16–19 formazione | Sorgente mostra divergenza actionKey/key e ritiro legato al source; riprodurre end-to-end, verificare Pursuit, Switcher, readyRound, proprietà, roster e match ufficiale. |
| Alta | COM-08 attacchi ai trainer | Tre filtri confermati. Non basta rimuoverli: danni umani, status, reazioni, KO, area, HP, effetti specifici Pokémon e ID nulli. Matrice compatibilità e test DB; non inventare tipo umano. |
| Alta | COM-01–03/06 turni | Trainer protetti esclusi dall'ordine ordinario ma conservano opportunità nel turno proprio Pokémon e prima del nuovo round. Test focus/start/next, Trick Room, ingresso e distruzione riparo. |
| Alta | Sicurezza/consistenza | Contratto comune lock D09, autorizzazioni server, proiezioni redatte, richieste obsolete, idempotenza e salvataggi legacy. Non ricostruire costi storici. |
| Media | Regole e lessico | Insight/Intuito vs Clever/Acume: verificare mapping reale. Fuga trainer, ordini a 3+ Pokémon e casi di copertura parziale fuori scope se non già supportati; eventuali correzioni ulteriori da sottoporre al Master. |
| Media | COM-20 | Rilascio esiste già; testare pulizia blocco su KO/ritiro/scena, parità e permessi; non duplicare API. |
| Media | Contratti incrociati | D04/D05/D07/D09 non dichiarati chiusi. Confermare pausa, fine, fuga/cattura, invalidazione e ordine lock con la regia. |

## Test e gate

Risultati precedenti conservati in level2/TEST_RESULTS.txt: **57 PHP + 23 TS = 80 test puri passati**; controllo sintattico PHP/TSX; non equivalente a 70 scenari di accettazione passati. Nessun nuovo run eseguito per questa consegna documentale. Nessuna build/lint integrata, React runtime, API o test MariaDB end-to-end eseguiti. Rieseguire suite pura e poi suite applicativa autorizzata da regia con fixture sintetiche.

Casi di raccordo da aggiungere ai test futuri (non eseguiti, specifiche di accettazione):
- X01: avvio da presenze note autorizzate; ingresso/uscita arena non modifica posizione canonica.
- X02: partecipante in lotta attiva/sospesa non può consumare risorse tramite esplorazione o crafting; non partecipante continua normalmente.
- X03: KO non cancella presenza; cattura/richiamo/fuga e fine lotta aggiornano una sola fonte canonica secondo D15; nessuna perdita scheda o duplicazione.
- X04: cura, richiamo e trasferimento concorrenti con stesso inventario: autorizzazione, lock, rollback e receipt idempotente; nessuna doppia dose/azione.
- X05: orario di stabilizzazione e UT invariati da avanzamento round; cambio ora rispetta policy Tempo.
- X06: perdita copertura collegata a entità invalida solo protezione tattica, non crea/duplica posizione o stato operativo.
- X07: viste Console/PG e Moduli non rivelano identità o ragioni segrete; richieste scadute e override non riutilizzabili.

Verificare diff, hash, build e test solo nell'ambito autorizzato; non modificare runtime o workflow da questo ramo, non eseguire SQL, merge o deploy. Revisione incrociata e ordine definitivo restano a Codex: Ordine e Prompt.
