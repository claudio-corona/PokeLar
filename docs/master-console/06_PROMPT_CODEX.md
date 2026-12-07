# Handoff alla regia Codex: Ordine e Prompt
Questo è un piano, non un comando di deploy o di esecuzione immediata. Leggere ../coordination/README.md e tutto il dossier. Prima di ogni patch confrontare HEAD runtime con baseline, codice e altri pacchetti; non usare un vecchio apply script alla cieca. Verificare se ciascuna funzione esiste già.

1. Unificare MC-01/04/05/06: aggiungere una sola dashboard, raggruppare voci attuali, specie/forma, quick view condivisa e link; preservare editor, ricerca, progressione, callback e stili. Collegare dati/API esistenti. Adattare al Combat Rework senza duplicare ledger o azioni.
2. Integrare tiro libero e appunti master-only con contratti revisionati; riusare RNG, formule, guardie, cache e protezione media. Chiudere privacy, retry, retention, bozza e cambio account. Completare PS/Will, condivisione pubblica e schede multiple solo dopo contratto/approvazione; non fare mutazioni in battaglia fuori motore.
3. MC-02: correggere allowlist e consumer Pokémon, lasciare trainer/medicinali invariati; audit dati, test di bonifica e rimborso, rollback, backup e manutenzione. Nessuna esecuzione produzione senza autorizzazione esplicita.
4. MC-03: bonus SVG/CSS usando asset autorizzato, skip/reduced motion, verificare accesso. Non bloccare altri interventi.
5. Validare il piano test e gli altri domini, produrre diff piccoli e commit separati per Console Master, competenze e bonus SOLO sul ramo runtime che la regia indicherà. Nessuna scrittura runtime ora, nessun merge o deploy dal ramo docs. Non applicare SQL reale. Restituire SHA/test effettivi e lacune al coordinatore.

Il pacchetto completo v2 della chat è un riferimento concreto, non prova di compilazione. Prototipi sotto docs sono isolati. Nuovi modelli/tabelle/route sono proposte da riconciliare, non obblighi. Nessuna informazione riservata nelle fixture.

Leggere [10_SILPH_CLASS_CATALOG.md](10_SILPH_CLASS_CATALOG.md) e [JSON](10_SILPH_CLASS_CATALOG.json); mappare ogni nuovo elemento al ruolo/classe esatto, non inventare stili; per MC-07 applicare [11_MC07_CLASS_MAP.md](11_MC07_CLASS_MAP.md). Le estrazioni sono proposte, non runtime già presente.

## Aggiornamento 7 dicembre — gate visivo e MC-07
Includere [08_SILPH_STYLE_GATE.md](08_SILPH_STYLE_GATE.md) in ogni prompt runtime, dalla prima fase, e usare la [checklist](08_SILPH_STYLE_GATE.json). Prima leggere AGENTS.md e SILPH_UI_GUIDELINES.md. Lo stile raggiunto non è da ridisegnare. Screenshot prima/dopo desktop/mobile, consumer condivisi e regressioni visuali sono gate obbligatorio; se non eseguiti, NOT_RUN e review, non PASS. [MC-07](09_MC07_PROGRESSIONE.md): l'utente segnala Progressione nello Status Allenatore come non conforme; correggere presentazione inline secondo Status/DEX senza cambiare meccaniche e senza restyling Pokémon/Master. Regia decide collocazione, utente valida la resa. Nessun runtime in questa consegna.

## MC-08 — Condizioni Pokémon
Applicare la correzione circoscritta descritta in [12_MC08_FELICITA_PERCENTUALE.md](12_MC08_FELICITA_PERCENTUALE.md): rimuovere riga percentuale e fallback percentuale da TrainerCampaignConditions, conservare Felicità/Affiatamento, sazietà, classi e dati. Nessuna modifica DB/API. Testare null/zero, consumer e resa grafica.
