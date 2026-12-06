# Audit individuale minigiochi e mappa porting
Fonte privata: Terminale-Silph main 859f63e797f38d76a50d822fafdb5b042fc638cd; letti i componenti React, tipi, validator e circuitEngine. Nessun sorgente o asset privato ripubblicato. Selezione approvata: 12 tipi, 11 componenti, escluso node_connection. Q04: minigioco = prova, niente doppio tiro. Q06: nessun effetto mondo automatico. Catalogo [Puzzles.json](catalog/Puzzles.json): nomi di campo originali, non API definitive. Numeri difficoltà derivano dal generatore, non bilanciamento approvato.

| Tipo | Componente | Raccordo / rischio |
|---|---|---|
| rotating_circuits | RotatingCircuitsGame.tsx | Griglia 4×4 identica nei cinque livelli; verifica raggiungibilità, tipo e soglia delle destinazioni. |
| memory_sequence | MemorySequenceGame.tsx | Lunghezza 4–8, velocità 790–350 ms, 2/3 round. |
| cipher_decode | CipherDecodeGame.tsx | Frase predefinita per livello; non vera casualità. |
| mastermind | MastermindGame.tsx | 4/5 posizioni, 4–6 simboli. |
| data_reconstruction | DataReconstructionGame.tsx | 3×3 oppure 4×4; sorgente immagine fissa. |
| frequency_sync | FrequencySyncGame.tsx | Tolleranza 9–5 per i cinque livelli; target variabili. |
| energy_stabilization | EnergyStabilizationGame.tsx | Tenuta 4–8 s, drift dipendente dal livello. |
| timing_precision | TimingPrecisionGame.tsx | Velocità 1.4–3, zona 25–13, hit 2–4. |
| system_repair | SystemRepairGame.tsx | Tre slot (due guasti), nessuna variazione per livello nel generatore. |
| flow_balancing | FlowBalancingGame.tsx | 120 budget, tre circuiti, stesso layout a tutti i livelli. |
| genetic_recomposition | GeneticRecompositionGame.tsx | Lunghezza 5–8, frammenti a partire dalla soluzione. |
| energy_circuit | RotatingCircuitsGame.tsx | Condivide componente e validatore; nessun case generatore dedicato. |
 
## Mappa integrazione
- PuzzleHost.tsx: 11 componenti riutilizzabili, rimuovere registrazione/import NodeConnectionGame; non rimuovere energy_circuit. Tipi, theme, audio da adattare. RotatingCircuitsGame serve entrambi, anche embedded. Sostituire props VirtualItem con proiezione autorizzata inventario, senza trasferire catalogo globale.
- MemorySequenceGame contiene fetch diretto memory-challenge; adattare a cloudDbClient e operazione autenticata, challenge legato a tentativo e round. CipherDecodeGame, MastermindGame, DataReconstructionGame, FrequencySyncGame, EnergyStabilizationGame, TimingPrecisionGame, SystemRepairGame, FlowBalancingGame, GeneticRecompositionGame usano onSubmit; sostituire solo adattatore dati e callback dove possibile. Conservare visuale, accessibilità e controlli, rimuovere fallback con contenuti predefiniti/privati.
- server/puzzleValidator.ts: logica valutazione da portare in PHP, non copiare trust client. I tipi statici possono essere ricalcolati, ma per tempi/hold occorre evidenza server oppure giudizio Master esplicito (decisione tecnica da convalidare). Non inviare soluzione/config Master in payload; i puzzle visuali possono comunque essere risolti via analisi client, non promettere anti-cheat assoluto.
- Generatore random storico è in larga parte deterministico per livello; energy_circuit non ha case dedicato e ritorna oggetto vuoto. No seed con frasi o immagini private. Test di solvibilità per ciascuna difficoltà e configurazione manuale; non dichiarare generazione casuale validata finché non eseguito.
- Circuit engine: porte reciproche, sink destinazione, conversione, resistenza, boost, energia tipizzata. Audit: override non rispetta locked nel motore puro, requireExactMatch dichiarato ma non applicato, slot compatibilità/ownership fuori dal motore, accumulo per ricircolo e scelta tra energie concorrenti da testare; safetyCounter 2000 può troncare. Non cambiare arbitrariamente fisica. Il prototipo isolato supporta solo una sorgente e topologia aciclica; rifiuta esplicitamente le altre, non significa che siano vietate nel gioco.
- Valori vuoti: sequence/mastermind/genetic e repair/flow possono dare successo vacuo se config vuota; testare lunghezze e chiavi. Flow accetta valori Number convertiti, NaN aggira confronti; repair match ID non verifica integrità/possesso. Correggere lato server. Timing e stabilizzazione non si validano solo con hits/heldSeconds client.
- Nessun premio in validator; risultato registrato e consegnato a regia Q06. Eventuali nuovi accessi, item e stati sono effetti espliciti Master. Suggerimenti, timer e limiti server secondo Q05; policy esatta su tentativi Mastermind e round da convalidare.
- Verificare su desktop/mobile e accessibilità (drag/drop touch, tastiera, audio, reduced motion). Non importare interfacce di editor già sostituite da PokéLar. Conservare AGENTS.md e SILPH_UI_GUIDELINES.md.
