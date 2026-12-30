# PokeLar 5.0 · Migrazione Cloudflare

**Fallo com'era prima, ma che funzioni su Cloudflare.**

Il codice originale di PokeLar su `main` è la specifica funzionale.
Conserva funzioni, comportamento, interfaccia e contratti API salvo modifiche esplicitamente approvate.
Rispetta Pokérole e le [decisioni di gioco approvate](docs/GAME_RULES.md). Segnala eventuali ambiguità prima di cambiare una regola.

## Coordinamento

- Codex, Google AI Studio e Qwen locale lavorano sul branch `cloudflare`.
- Controlla lo stato locale e allineati a `origin/cloudflare` senza sovrascrivere il lavoro altrui.
- Consulta le voci pertinenti di [ROADMAP](ROADMAP.md) e [STATUS](STATUS.md). Verifica dipendenze, incarichi e patch in corso.
- Scegli un task libero delle fasi 0.00–3.00. Contrassegnalo come IN_PROGRESS e indica agente e ambito in STATUS.
- Lavora in parallelo su ambiti distinti. Se c'è sovrapposizione, coordinati o scegli un altro task.
- Le funzionalità future dalla fase 4.00 e i task DEFERRED restano congelati fino a sblocco esplicito del proprietario.

## Implementazione

- Individua il flusso originale, confrontalo con quello migrato e implementa subito ciò che manca.
- Adatta direttamente il codice a Workers, D1 e R2. Riusa router Hono, componenti e funzioni Cloudflare già operativi.
- Mantieni ID e chiavi tecniche. Evita dipendenze operative da PHP e MariaDB.
- Riprogetta solo quando un vincolo tecnico concreto lo richiede. Limita la modifica al problema riscontrato.
- Evita analisi prolungate e riletture di file invariati. Crea documenti intermedi, specifiche, planner o astrazioni solo se indispensabili.

## Sicurezza e dati

- Verifica sul server identità, autorizzazioni e isolamento tra campagne per ogni accesso a dati e file.
- Proteggi le operazioni sensibili da scritture parziali, concorrenti o duplicate. Conserva revisioni e ricevute.
- Tieni credenziali, dati privati ed estratti del manuale fuori da Git, log e servizi esterni.
- Richiedi approvazioni esplicite e separate per operazioni distruttive, cambi architetturali importanti,
  pubblicazione in produzione e dismissione dell'ambiente precedente.

## Verifica e consegna

- Dimensiona i controlli in base a complessità e rischio. Usa dati sintetici isolati nei test locali.
- Privilegia il collaudo funzionale in staging. Riproduci il flusso originale con i ruoli interessati.
- Correggi i problemi concreti, riprova e segnala le verifiche rimaste aperte.
- Controlla il diff. Esegui commit e push solo se autorizzati. Verifica SHA remoto ed esito della CI.
- Aggiorna sinteticamente ROADMAP e STATUS e libera il tuo incarico. Distingui implementazione, verifica e pubblicazione.
- Usa IMPLEMENTED se manca il collaudo. Usa DONE solo a obiettivo verificato e senza regressioni note.
- Se autorizzato a lavorare in autonomia, passa subito al prossimo task disponibile.
