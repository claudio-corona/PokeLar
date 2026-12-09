# UI-16 — Minigiochi: APPROVATA
Decisione esplicita dell'utente: «Approvo la revisione grafica 16 — Minigiochi.» Approvazione del recupero/conservazione della grafica originale e della cornice proposta; non certificazione del porting, dei test o del rilascio. Audit proposta: PokéLar work/r00-r01 2317e6b4e619ed633c4c79d96edbac95a4175b6f, PuzzleHost.tsx, PuzzleAttempt.tsx, PuzzleEditor.tsx e manifest; Terminale-Silph 859f63e797f38d76a50d822fafdb5b042fc638cd. Riferimenti: ../entities/MINIGIOCHI.md, CONTRATTO_REGIA_DATI.md, ENT-Q04–06, runtime docs/puzzles_r04.md, UI-11–15, gate 08. UI-17–19 restano da approvare.

## Conservazione dei giochi
- Dodici tipi canonici, undici componenti: rotating_circuits ed energy_circuit (RotatingCircuitsGame), memory_sequence (MemorySequenceGame), cipher_decode (CipherDecodeGame), mastermind (MastermindGame), data_reconstruction (DataReconstructionGame), frequency_sync (FrequencySyncGame), energy_stabilization (EnergyStabilizationGame), timing_precision (TimingPrecisionGame), system_repair (SystemRepairGame), flow_balancing (FlowBalancingGame), genetic_recomposition (GeneticRecompositionGame). node_connection escluso. Presenza dei file verificata; hash non identici a quelli originali, confronto individuale delle classi interrotto per limite chiamate GitHub. Non dichiarare fedeltà visiva certificata.
- Recuperare e preservare renderer, animazioni, palette locali, controlli e suoni originali; confrontare ciascun gioco prima di correggere delta, riusare audio PokéLar. Non sostituire i giochi con le miniature SVG del mockup. Adattare dimensioni, tastiera, touch, focus, reduced motion e modalità accessibile secondo contratto, senza alterare difficoltà/tempi/soluzioni. Non importare infrastrutture, asset privati, soluzioni o inventario virtuale originale. Per circuiti raccordo renderer puro UI-15, unico valutatore canonico. Conservare challenge memory scoped per round, non ripristinare fallback. 
- Minigioco = prova, niente doppio tiro. Valutazione autorevole server; evidenze temporali/hold soggette a review Master come già previsto. Successo registrato distinto da conseguenza applicata. Nessun premio, accesso, consumo, operatività o mutazione del mondo automatica. Conservare tentativi, riserva, timer/errori, replay, hint/messaggi/reset/override e conseguenze tramite unica regia UI-12.

## Cornice comune approvata
- PuzzleAttempt è wrapper scoped del tentativo, PuzzleHost ospita esattamente il gioco effettivo. Header locale con modulo/contesto, titolo e bersaglio se autorizzati, chiusura esistente. Non introdurre shell globale, nuovo overlay obbligatorio o seconda coda. Evitare header doppi: conservare titolo, difficoltà e descrizione di PuzzleHost. 
- Sequenza: indicatore fase corrente/totale e avanzamento compatto, passi completati emerald, attivo cyan, futuri slate; nomi futuri soltanto se già autorizzati dal payload. Se il server non fornisce titoli dei passi futuri, mostrare numeri/segmenti, non recuperare la configurazione Master. Nessuna navigazione arbitraria fra fasi. Numero passi e errori effettivi. Max errori solo se dato autorizzato; 0 illimitato secondo contratto. Nessun valore demo predefinito.
- Timer: residuo da deadline e serverNow esistenti, aggiornamento visuale; nessuna scadenza client autorevole. Se tempo libero, testo dedicato, nessun timer fittizio. Amber in urgenza (soglia visuale, non regola), eventuale barra solo se denominatore affidabile. Timer distinto da tempo narrativo/UT. Correggere layout per viewport, evitare copertura del gioco e dei comandi; conservare stato quando arrivano poll/messaggi/hint e quando cambia viewport. Reset/generation/step dal server, non per semplice rerender.
- Messaggio Master cyan, suggerimenti amber in pannelli compatti, mostrare solo contenuti autorizzati; feedback e stato pending/error/receipt espliciti, aria-live senza annunciare ogni tick. Chiusura/abbandono/ripresa/replay secondo contratto, non annullare o riavviare arbitrariamente il tentativo. Conservare requestKey, version, scope, revisioni, retry idempotente, cleanup polling/timer, revoca, batteria e sospensione. Quando concluso mostrare «Tentativo concluso · decisione Master» o ricevuta reale, mai successo del mondo anticipato. I pulsanti del mockup (fase successiva, hint, messaggio, tempo critico, errore) erano controlli dimostrativi, non funzionalità PG.

## Editor Master
- PuzzleEditor rimane FieldGroup della scheda/interazione Entità, o sequenza accesso/avvio dove già supportata, non editor parallelo. Schede espandibili in ordine di esecuzione, riepilogo numero/numero fase, tipo, difficoltà, tempo, errori max; aggiungi/rimuovi e riordina esplicitamente con drag facoltativo e pulsanti su/giù accessibili. Rispettare limite esistente 8, identificazione stabile dei draft e non perdere configurazioni al riordino/collapse. Campi reali tipo, difficulty, timeLimitSeconds (0 libero), maxErrors (0 illimitati), hints, accessibleMode, phrase/fragments private dove supportati. Preservare configurazione per ciascun tipo, non aggiungere campi o generatori non contrattualizzati. Salvataggio esplicito tramite host, guardie dirty/conflict/readOnly e validazione server.
- Ricostruzione immagini protette, mixed-stock/elemental circuits, parametri manuali completi e mobile acceptance restano gated; questa approvazione non autorizza estensione schema/API né attivazione. Niente asset narrativi inseriti dal mockup.

## Classi precise
| Elemento | Definizione |
|---|---|
| Cornice | PuzzleAttempt + PuzzleHost; min-w-0, space-y-3, responsive |
| Host originale | bg-slate-900/95 border border-slate-700 rounded-lg overflow-hidden |
| Header | px-5 py-4 border-b border-slate-800 flex items-start justify-between gap-4; padding adattato su mobile |
| Titolo | text-lg font-semibold text-white |
| Difficoltà | text-xs font-mono text-cyan-400 |
| Segmenti | flex gap-1; h-1.5 rounded-full, bg-emerald-500/bg-cyan-400/bg-slate-700, label numerico/testuale |
| Riepilogo | grid grid-cols-3 gap-2; rounded-lg border border-slate-800 bg-slate-950 p-2 text-center; label text-xs text-slate-400 |
| Timer | font-mono text-2xl font-bold tabular-nums; cyan/amber secondo urgenza, nessuna modifica scadenza |
| Messaggio Master | rounded-lg border border-cyan-500/30 bg-cyan-950/30 p-2.5 |
| Suggerimento | rounded-lg border border-amber-500/30 bg-amber-950/20 p-2.5 |
| Editor | FieldGroup, masterField; card rounded-lg border border-slate-800 bg-slate-900 p-2; summary con numero fase, icona e testo |
| Azioni Master | silphMasterAction; silphSecondary dove già previsto; conferme SilphDialog |
Mantenere classi originali interne ai giochi. Utility complementari per integrazione, nessun tema nuovo.

## Gate
Confronto individuale degli undici componenti e dodici tipi con sorgente originale; screenshot desktop/mobile stessa fixture, classi/animazioni/audio, touch, tastiera, focus, reduced motion, modalità accessibile, griglie ampie, timer libero/scadenza, errori, fasi, messaggi/hint/reset/override, retry, polling, ripresa/revoca, scope/batteria, editor e riordino preservando dati, nessuna soluzione privata o mutazione anticipata, regressione circuiti/macchinari/terminali/regia. Rispettare gate avanzati senza attivarli. Nessun browser eseguito qui, NOT_RUN; confronto individuale non completato. Nessuna modifica runtime, SQL, merge o deploy. Regia coordina raccordi.
