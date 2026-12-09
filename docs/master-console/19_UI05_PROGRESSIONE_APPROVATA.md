# UI-05 — Progressione Allenatori e Pokémon: APPROVATA
Decisione esplicita dell'utente, 9 dicembre 2026: «Approvo la revisione grafica 05 — Progressione Allenatori e Pokémon.» Approvazione dell'impostazione e del mockup, non del rendering runtime né del rilascio. Riferimenti vincolanti: MC-07 (09 e 11), MC-09 (13), catalogo 10, gate 08, UI-04. Ambito: ProgressionPanel inline giocatore; non autorizza restyling dei dialoghi amministrativi. Audit sorgente della proposta: work/r00-r01 09b8e56ebf501948f87822be6d9b1dee044f430b, ProgressionPanel.tsx 83–99,366–375,423–457,467–592. Presentazione condivisa già parzialmente implementata: mantenere griglie, ProgressionStat/Title, NumberStepper, colori dei budget e flussi; completare pallini, tipografia e palette Skill. Non riscrivere il motore.

## Impostazione approvata
- Riepilogo: rango Allenatore; Pokémon anche TP, rango Allenatore e mosse note/limite. Tre budget distinti attributi/sociali/skill, saldo residuo evidente; nessun TP Allenatore.
- Attributi e sociali: celle come Status/PokemonCardStats, abbreviazione, valore centrale, limite effettivo se disponibile, pallini e nome esteso, stepper. Mostrare punti correnti e aggiunti distintamente, senza confondere assegnati con bozza. Cella di allocazione non è un pulsante di tiro. Il mockup mostrava sociali in sola lettura per semplicità dimostrativa: mantenere tutti gli stepper sociali previsti. Non inferire cap dai pallini né inventare limiti. Nessuna modifica delle chiavi allocabili.
- Skill: categorie con icona, bordo, separatore e badge/conteggio secondo catalogo 10; righe e stepper coerenti; mantenere Empatia/Medicina Allenatore, rimuoverle dai Pokémon secondo MC-02, niente gruppo vuoto o EXTRA Pokémon. MC-08: Felicità in punti, Affiatamento, nessuna percentuale Felicità.
- Pokémon: Salita di rango, Re-Training, Mosse/Over-Ranking/MT/TR, Evoluzione, Mega, Storico TP in sezioni richiudibili con titolo e ChevronDown/Up, usando gli stessi flussi già implementati. Aprire automaticamente la sezione necessaria quando un'azione esistente la richiede (es. configureMega, richiesta evolutiva); non perdere bozze/preview o stati al collasso. Non introdurre nuovi wizard obbligatori. Controlli di rango, costi, preview, salvataggi, richieste/ritiri, Mega, mosse e storico completi; i contenuti segnaposto del mockup non autorizzano rimozioni. Conservare Mega/equipaggiamento Allenatore quando disponibile.
- Numero di colonne adattato alla larghezza del pannello; due colonne prima di comprimere stepper, griglie 3/4/5 solo se entrano. Nessuna modifica alle schede player esterne o al Master. Nessuna duplicazione del motore.

## Classi precise
Le definizioni complete di 11_MC07_CLASS_MAP.md e 13_MC09_PROGRESSIONE_POKEMON.md restano normative; i nomi candidati non sono necessariamente classi runtime. I seguenti dettagli integrano la resa approvata.
| Elemento | Classe / definizione |
|---|---|
| Wrapper | silph-container; sezioni indipendenti silph-container @container, evitare bordi ridondanti |
| Header | silph-titolo-container; heading flex items-center gap-2 font-mono text-xs font-bold uppercase text-cyan-300; TrendingUp h-4 w-4 |
| Riepilogo | ProgressionStat, cella statistica catalogo 10; label text-[10px] text-slate-400 font-bold uppercase, valore text-lg font-extrabold mt-0.5; rango amber, TP cyan |
| Budget | grid grid-cols-1 gap-2 sm:grid-cols-3 font-mono; attributi text-cyan-200, social text-amber-200, skill text-emerald-200; zero esplicito |
| Cella primaria | min-w-0 p-2.5 rounded-lg bg-slate-900 border border-slate-800/80 text-center font-mono; label text-[10px] text-slate-400 font-bold; valore text-lg font-extrabold text-cyan-200 mt-0.5 |
| Cella sociale | min-w-0 p-2 rounded-lg bg-slate-900 border border-slate-800/80 text-center font-mono; label come primaria, valore text-base font-extrabold text-amber-200 mt-0.5 |
| Nome esteso | text-[9px] text-slate-400 font-mono mt-1; non troncare dati essenziali |
| Pallini | flex flex-wrap justify-center gap-0.5 mt-1.5; w-1.5 h-1.5 rounded-full; assegnati bg-cyan-400 shadow-[0_0_4px_rgba(6,182,212,0.6)] oppure bg-amber-400 shadow-[0_0_4px_rgba(251,191,36,0.6)]; bozza bg-emerald-300 (dettaglio tecnico coerente col mockup); vuoti bg-slate-800. aria-hidden sui pallini, valori numerici e delta leggibili. Non inventare numero pallini oltre quanto supportato dai dati o standard Status. |
| Stepper | NumberStepper master=false, preservare min/max/disabled/aria-label e validazioni; niente pulsante annidato |
| Gruppo Skill | min-w-0 space-y-1.5 p-2.5 rounded-lg bg-slate-900/60 border + palette esatta catalogo 10; @container quando necessario |
| Titolo Skill | flex items-center justify-between border-b pb-1.5 + divisore categoria; text-[11px] uppercase font-bold tracking-wider flex items-center gap-1.5 + colore; icona w-3.5 h-3.5; badge text-[9px] font-mono px-1.5 py-0.2 rounded border + palette |
| Riga Skill allocazione | grid min-w-0 grid-cols-1 items-start gap-1 rounded p-1.5 text-left @min-[24rem]:grid-cols-[minmax(0,1fr)_minmax(8rem,auto)]; nome text-[11px] text-slate-300 leading-snug; valore text-[10px] font-bold + categoria |
| Sezione richiudibile | details/summary o button aria-expanded con silph-titolo-container, heading semantico ProgressionTitle, ChevronDown/Up w-4 h-4; non inserire controlli interattivi in summary/button |
| Azioni | silphAction conferma; silphSecondary anteprima/annulla/retraining; selettori e confronti esatti MC-09 |
| Storico | grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 border-b border-slate-800 py-1.5 text-[11px] font-mono; data text-[10px] text-slate-400; saldo text-cyan-300 font-bold |

Palette Skill: FIGHT rose, SURVIVE emerald, SOCIAL amber, KNOW sky, EXTRA purple. Usare stringhe complete del JSON 10, non classi Tailwind costruite dinamicamente. Titoli mosse rose, rango amber, evoluzione cyan, Mega purple, legami amber. Le varianti nuove dei dettagli/chevron sono proposte tecniche per attuare il mockup, da collaudare; non autorizzano un nuovo tema. 

## Gate e limiti
PP01–09 (13_MC09_TEST.json) e MC-07, screenshot desktop/mobile su stessa fixture con cap/zero/null/nomi lunghi, allocazione primaria/social/skill, punti aggiunti e limite, reset/retraining, sezioni richiudibili senza perdita bozza, flussi rank/learn/over/MT/TR/evoluzione/Mega/storico, refresh, requestId, 409, permessi, regressioni dei dialoghi Master e dei consumer condivisi. Nessuna meccanica o endpoint modificato per grafica. Gate visivo NOT_RUN in questa consegna. Nessun codice applicativo, SQL, merge o deploy modificato. La regia coordina la fase di applicazione.
