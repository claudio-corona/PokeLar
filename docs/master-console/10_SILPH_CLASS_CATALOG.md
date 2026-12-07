# Catalogo classi e componenti SILPH — 1.0
Baseline: main 3d1639b76ff0a2d1e677357e7620b6295a6f3456. Complemento a 08_SILPH_STYLE_GATE.md e alle regole root. **Le classi/esportazioni esistenti sono vincolanti; i nuovi nomi di estrazione sono proposte tecniche, non classi disponibili nel runtime.** Non aggiungere un tema parallelo. La fonte è il file originale. [JSON completo](10_SILPH_CLASS_CATALOG.json) contiene le stringhe Tailwind esatte e le palette. Verifica statica automatica: ogni stringa elencata è stata confrontata con il sorgente della baseline (salvo alias dichiarato). Nessun rendering/browser o verifica CSS generata.

## Regola di implementazione
Ogni elemento nuovo deve indicare un ruolo del catalogo, il componente/classe riusato e la vista di riferimento. Se non esiste classe condivisa, estrarre solo quando serve a più consumer, senza cambiare proprietà o comportamenti; altrimenti riusare il componente o preservare letteralmente le utility del modello. Prima di introdurre un nuovo nome cercare equivalenti e verificare tutte le occorrenze. I nomi proposti qui sono candidati: non importarli prima che esistano. Non fare una migrazione globale delle classi. Nessun tailwind costruito dinamicamente (es. border-${color}-500/30): mappa di stringhe complete, come nel JSON. Non trasformare token legacy (es. slate-850, py-0.2) senza verificare il CSS generato e l'aspetto; il catalogo riporta il sorgente, non garantisce che ogni token sia risolto.

## A. Classi/esportazioni già presenti
| Nome | Ruolo | Definizione esatta |
|---|---|---|
| `silph-container` | Contenitore informativo standard | `p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-3.5 shadow-sm` |
| `silph-titolo-container` | Intestazione interna | `flex items-center justify-between border-b border-slate-800 pb-2` |
| `silph-tasto-menu` | Menu interno | `p-1 rounded bg-slate-900 text-cyan-300 hover:text-cyan-200 border border-slate-800 hover:border-cyan-500/40 text-[10px] flex items-center gap-1 font-mono transition-colors cursor-pointer` |
| `silph-tasto-menu-attivo` | Variante attiva da sommare alla base | `bg-cyan-950 text-cyan-300 border-cyan-500/40` |
| `silph-tasto-pokelar` | Barra dispositivo | `p-1 rounded bg-slate-900/90 hover:bg-slate-800 text-slate-400 hover:text-cyan-400 border border-slate-800 hover:border-cyan-500/40 transition-colors ml-1` |
| `silph-compact-action` | Azione compatta | `inline-flex w-fit max-w-full min-h-5 shrink-0 cursor-pointer items-center justify-center gap-1 rounded-md border border-cyan-500/40 bg-cyan-950/70 px-2 py-0.5 text-left font-mono text-[9px] leading-normal font-bold text-cyan-300 transition-colors hover:border-cyan-400 hover:bg-cyan-900/80 focus-visible:outline-2 focus-visible:outline-cyan-400 disabled:cursor-not-allowed disabled:opacity-50 aria-pressed:border-cyan-400 aria-pressed:bg-cyan-900 aria-pressed:text-cyan-50` |
| `silphSurface` | Superficie modale con bordo rose; non superficie universale | `overflow-hidden rounded-3xl border border-rose-500/40 bg-slate-900 shadow-2xl text-slate-100` |
| `silphHeader` | Header esterno | `border-b border-slate-800 bg-slate-950` |
| `silphPanel` | Pannello secondario, non sostituisce silph-container | `rounded-2xl border border-slate-800 bg-slate-950/80` |
| `silphOverlay` | Overlay | `fixed inset-0 grid place-items-center bg-slate-950/85 p-3 backdrop-blur-sm` |
| `silphSecondary` | Azione secondaria | `inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-slate-200 hover:border-cyan-500/50 hover:text-cyan-200 disabled:opacity-50 aria-pressed:border-cyan-500/60 aria-pressed:bg-cyan-950 aria-pressed:text-cyan-200` |
| `silphDialogSurface` | Dialogo cyan | `overflow-hidden rounded-2xl border border-cyan-500/50 bg-slate-900 text-slate-100 shadow-2xl` |
| `silphFooter` | Footer dialogo | `border-t border-slate-800 bg-slate-950` |
| `silphAction` | Conferma/azione principale nei contesti già previsti | `inline-flex items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-cyan-500 to-emerald-500 px-4 py-2 font-mono text-xs font-bold text-slate-950 transition-all hover:from-cyan-400 hover:to-emerald-400 disabled:cursor-not-allowed disabled:opacity-40` |
| `silphRadioAction` | Comando radio | `inline-flex cursor-pointer items-center justify-center gap-1 rounded border border-slate-800 bg-slate-900 p-1 font-mono text-[10px] text-cyan-400 transition-colors hover:border-cyan-500/40 hover:text-cyan-300 disabled:opacity-50` |
| `silphTransferSummary` | Riepilogo trasferimento | `rounded-xl border border-slate-800 bg-slate-950/80 p-2.5` |
| `silphTransferNotice` | Avviso trasferimento | `space-y-1 rounded-xl border border-cyan-500/30 bg-cyan-950/30 p-2.5 font-mono text-[11px] text-cyan-200` |
| `silphClose` | Chiusura standard | `flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-slate-800 text-slate-400 transition-colors hover:bg-slate-700 hover:text-slate-100 disabled:opacity-50` |
| `silphCompactAction` | Alias azione compatta | `silph-compact-action` |
| `silphMasterAction` | Alias comando compatto Master | `silphCompactAction` |
| `masterField` | Campo amministrativo | `mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none` |

Per silph-compact-action i figli SVG mantengono `size-2.5 shrink-0`. Font display Chakra Petch; mono JetBrains Mono; sans Plus Jakarta Sans. Body #080c14, testo #e2e8f0. Titolo di dialogo display 12px; titolo informativo mono 12px; metadati generalmente mono 10px; non alterare ogni titolo per uniformare. La navigazione interna usa silph-tasto-menu; la sidebar Master ha un proprio layout (vedi C). I colori non sono intercambiabili.

## B. Estratti proposti — da introdurre solo quando necessari
Tutti i nomi in questa tabella **non sono ancora classi CSS**. La definizione Tailwind di partenza è riportata per intero per impedire interpretazioni libere. Se si sceglie di estrarre, mantenere la stringa equivalente (anche le varianti) in una utility condivisa o in una costante/componente, usando il nome coerente con le convenzioni del repo. Non duplicare stili in vari file.
| Nome candidato | Ruolo | Classi baseline |
|---|---|---|
| `silph-griglia-attributi-sociali` | Griglia esterna dei due pannelli | `grid grid-cols-1 md:grid-cols-2 gap-3.5` |
| `silph-griglia-attributi-primari` | Griglia 4 attributi Allenatore | `grid grid-cols-4 gap-2 text-center font-mono` |
| `silph-griglia-statistiche-sociali` | Griglia 5 statistiche sociali | `grid grid-cols-5 gap-1.5 text-center font-mono` |
| `silph-titolo-attributi-primari` | Titolo interno cyan + icona Zap 14 | `text-xs font-mono text-cyan-400 uppercase font-semibold flex items-center gap-1.5` |
| `silph-titolo-statistiche-sociali` | Titolo interno amber + icona Award 14 | `text-xs font-mono text-amber-400 uppercase font-semibold flex items-center gap-1.5` |
| `silph-cella-attributo-tiro` | Cella primaria che lancia dadi | `p-2.5 rounded-lg bg-slate-900 border border-slate-800/80 hover:border-cyan-500/50 hover:bg-slate-850 transition-all cursor-pointer group text-center relative` |
| `silph-cella-sociale-tiro` | Cella sociale che lancia dadi | `p-2 rounded-lg bg-slate-900 border border-slate-800/80 hover:border-amber-500/50 hover:bg-slate-850 transition-all cursor-pointer group text-center` |
| `silph-cella-statistica` | Cella statistica non interattiva | `p-2.5 rounded-lg bg-slate-900 border border-slate-800/80 transition-all group text-center relative` |
| `silph-etichetta-attributo` | Abbreviazione di attributo primaria | `text-[10px] text-slate-400 group-hover:text-cyan-300 font-bold` |
| `silph-valore-attributo` | Valore primario | `text-lg font-extrabold text-slate-100 group-hover:text-cyan-200 mt-0.5` |
| `silph-etichetta-sociale` | Abbreviazione statistica sociale | `text-[10px] text-slate-400 group-hover:text-amber-300 font-bold` |
| `silph-valore-sociale` | Valore sociale | `text-base font-extrabold text-slate-100 group-hover:text-amber-200 mt-0.5` |
| `silph-attributo-descrizione` | Nome esteso | `text-[9px] text-slate-400 font-mono mt-1 opacity-70 group-hover:opacity-100 truncate` |
| `silph-attributo-punti` | Contenitore pallini | `flex justify-center gap-0.5 mt-1.5` |
| `silph-griglia-skill` | Griglia categorie Skill | `grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs font-mono` |
| `silph-titolo-skill` | Titolo generale skill, BrainCircuit 16 | `text-xs font-bold text-slate-100 font-mono uppercase tracking-wider flex items-center gap-2` |
| `silph-riga-skill-tiro` | Riga skill interattiva | `grid w-full grid-cols-[minmax(0,1fr)_auto] items-start gap-2 rounded p-1.5 text-left transition-colors hover:bg-slate-800/80 cursor-pointer group` |
| `silph-riga-skill` | Riga skill non interattiva | `grid w-full grid-cols-[minmax(0,1fr)_auto] items-start gap-2 rounded p-1.5 text-left` |
| `silph-skill-nome` | Nome skill | `text-slate-300 text-[11px] leading-snug` |
| `silph-hp-container` | Pannello HP | `p-3.5 rounded-xl bg-slate-950 border border-rose-500/30 space-y-2.5 relative overflow-hidden shadow-sm` |
| `silph-will-container` | Pannello WILL | `p-3.5 rounded-xl bg-slate-950 border border-purple-500/30 space-y-2.5 relative overflow-hidden shadow-sm` |
| `silph-hp-stepper` | Comando +/- HP | `w-8 h-8 rounded-lg bg-slate-900 hover:bg-slate-850 text-rose-300 border border-slate-800 flex items-center justify-center font-mono font-bold text-base cursor-pointer disabled:opacity-40 transition-colors` |
| `silph-will-stepper` | Comando +/- WILL | `w-8 h-8 rounded-lg bg-slate-900 hover:bg-slate-850 text-purple-300 border border-slate-800 flex items-center justify-center font-mono font-bold text-base cursor-pointer disabled:opacity-40 transition-colors` |
| `silph-hp-valore` | Valore HP | `text-lg font-extrabold font-mono px-2 text-rose-400 min-w-[64px] text-center` |
| `silph-will-valore` | Valore WILL | `text-lg font-extrabold font-mono px-2 text-purple-400 min-w-[64px] text-center` |
| `silph-vitale-barra` | Traccia barra HP/WILL | `h-2.5 w-full bg-slate-900 rounded-full overflow-hidden border border-slate-800/80` |
| `silph-dex-attributo` | Cella DEX con pallini, NON cella Status | `p-2 sm:p-2.5 bg-slate-950/80 rounded-xl border border-slate-800 flex flex-col justify-between gap-1 shadow-inner` |
| `silph-dex-bonus-rank` | Badge bonus DEX | `text-[9px] font-mono px-1 py-0.2 rounded bg-amber-950 text-amber-300 border border-amber-500/40 font-bold` |
| `silph-master-tabella` | Wrapper tabella CompactTable | `max-h-[72vh] overflow-auto rounded-xl border border-slate-800` |
| `silph-master-tabella-titoli` | Thead sticky CompactTable | `sticky top-0 bg-slate-950 text-xs font-semibold text-slate-400` |
| `silph-master-tabella-corpo` | Tbody CompactTable | `divide-y divide-slate-800 bg-slate-900/70` |
| `silph-master-gruppo-campi` | FieldGroup fieldset | `min-w-0 space-y-2 rounded-2xl border border-slate-800 bg-slate-950/70 p-3` |
| `silph-master-menu` | Navigazione Console Master | `flex shrink-0 gap-2 overflow-auto border-b border-slate-800 bg-slate-950 p-2 md:w-48 md:flex-col md:border-b-0 md:border-r md:p-3` |
| `silph-master-menu-gruppo` | Titolo gruppo menu Master | `hidden items-center gap-1 px-2 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-slate-400 md:flex` |
| `silph-master-drawer` | Pannello RecordPanel | `flex h-full w-full max-w-4xl flex-col border-l border-cyan-500/40 bg-slate-900 shadow-2xl` |
| `silph-master-drawer-titolo` | Titolo RecordPanel | `font-display text-sm font-bold tracking-wide text-slate-100` |
| `silph-dialog-titolo` | Titolo SilphDialogHeader | `font-display text-xs font-bold uppercase tracking-wider text-slate-100` |
| `silph-dialog-sottotitolo` | Sottotitolo SilphDialogHeader | `font-mono text-[10px] text-slate-400` |
| `silph-dialog-icona` | Riquadro icona SilphDialogHeader | `flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-cyan-500/40 bg-cyan-500/15 text-cyan-400` |
| `silph-dialog-corpo` | Corpo SilphDialog | `min-h-0 space-y-3.5 overflow-y-auto p-4` |
| `silph-dialog-footer` | Footer conferma SilphDialog | `flex flex-wrap items-center justify-end gap-2 border-t border-slate-800 bg-slate-950 p-3.5` |
| `silph-stepper-input` | Input NumberStepper esistente | `min-w-0 bg-transparent px-1.5 py-1.5 text-center font-mono [appearance:textfield] focus:outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none` |

## C. Varianti e componenti che non vanno appiattiti
- Sidebar Master: wrapper e titoli nella tabella B; voce `shrink-0 rounded-lg border px-3 py-1.5 text-left text-sm`, selezionata `border-cyan-500/50 bg-cyan-950 text-cyan-100`, normale `border-transparent text-slate-300 hover:bg-slate-800`. Conservare aria-current, scorrimento orizzontale mobile e md:w-48. Non sostituirla con i piccoli tasti interni del dispositivo.
- Tab Status: `grid w-fit max-w-[min(95%,21rem)] grid-cols-3 gap-1`; tasto `silph-tasto-menu justify-center text-center`, aggiungere silph-tasto-menu-attivo; icon `w-3 h-3 shrink-0`. Conservare role/tab, aria-selected, tastiera e lazy mount.
- DEX: AttributeDotRow, DexSection. Livello 1 blue: `text-blue-400 border-blue-500/30 bg-blue-950/30`; 2 purple: `text-purple-300 border-purple-500/40 bg-purple-950/30`; 3 amber: `text-amber-300 border-amber-500/40 bg-amber-950/20`. Stato bloccato `border-slate-800 bg-slate-950 text-slate-400`. Non usare colore come autorizzazione: payload già filtrato dal server.
- Attributi Status: pallini `w-1.5 h-1.5 rounded-full`; primari `bg-cyan-400 shadow-[0_0_4px_rgba(6,182,212,0.6)]`; sociali `bg-amber-400 shadow-[0_0_4px_rgba(251,191,36,0.6)]`; vuoti `bg-slate-800`. Non inferire valori o limiti dal numero dei pallini; Progressione legge valori reali.
- HP/WILL: due pannelli separati, grid `grid grid-cols-1 sm:grid-cols-2 gap-3.5`; traccia comune sopra; HP >50% emerald, >20% amber, altrimenti rose; WILL purple. Icone, titoli, +/- e valori secondo Status 423–519. Nessuna sostituzione con generico progress bar.
- CompactTable: wrapper/header/body di B, table `w-full text-left text-sm`, th `px-3 py-2`; mantenere righe esistenti e colspan, non duplicare ricerca. FieldGroup: legend `px-2 text-sm font-semibold text-cyan-200`. PointBudget: `font-mono text-sm`, eccedenza `text-rose-300` altrimenti `text-cyan-200`.
- NumberStepper: wrapper `min-w-0 text-sm text-slate-200`; inner `mt-1 grid rounded-lg border border-slate-700 bg-slate-950 focus-within:border-cyan-500`; Master `grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1 px-1` e silphCompactAction; player `grid-cols-[2rem_minmax(0,1fr)_2rem] overflow-hidden` e `bg-slate-800 text-cyan-300 hover:bg-cyan-950 disabled:opacity-40`. Input esatto in B. Non fare un nuovo stepper parallelo; per cella stretta adattare layout della cella, non i consumer.
- Dialoghi: riusare SilphDialogHeader/SilphDialog e SilphTransferDialog/Choice, non creare un'altra famiglia di overlay. Titolo, icona e footer della tabella B. SilphTransferChoice distingue warehouse emerald da cyan. Conservare selected/disabled/focus e la gestione del focus; non associare al colore un nuovo permesso.
- Borsa: Trasferisci item usa silphCompactAction, Trasferisci modulo silphRadioAction nel contesto originale. Preservare i comandi Equipaggia/Usa/Mangia/Bevi esistenti. Non convertire tutti in silphAction.
- Battle Organizer: mantenere BattleView/CombatantCard/BattleControl e controlli locali. Non imporre il layout Status alle card battaglia; inventario e azioni non duplicati.

## D. Palette Skill completa (classi letterali)
| Categoria | Icona Lucide | Accento | Bordo | Separatore | Titolo | Badge |
|---|---|---|---|---|---|---|
| FIGHT | Swords | rose | `border-rose-500/30` | `border-rose-500/20` | `text-rose-400` | `bg-rose-950 text-rose-300` |
| SURVIVE | Compass | emerald | `border-emerald-500/30` | `border-emerald-500/20` | `text-emerald-400` | `bg-emerald-950 text-emerald-300` |
| SOCIAL | Users | amber | `border-amber-500/30` | `border-amber-500/20` | `text-amber-400` | `bg-amber-950 text-amber-300` |
| KNOW | BookOpen | sky | `border-sky-500/30` | `border-sky-500/20` | `text-sky-400` | `bg-sky-950 text-sky-300` |
| EXTRA | Sparkles | purple | `border-purple-500/30` | `border-purple-500/20` | `text-purple-400` | `bg-purple-950 text-purple-300` |

Nel JSON sono specificate le classi complete di panel/header/title/badge/value e icona per tutte e cinque le categorie, incluso span responsive EXTRA. Non introdurre EXTRA nei Pokémon per ragioni grafiche. Il gruppo deriva dai dati del regolamento, non dalla palette.

## E. Nuovi elementi e controllo di accettazione
Per Dashboard, Luoghi, Entità, Attività secondarie e schede rapide usare i ruoli sopra, aggiungendo soltanto layout funzionali locali. Per elementi specifici senza equivalente (mappa, marker, minigioco) documentare una classe locale con proprietà, varianti, fonte e screenshot; non assegnare un generico «stile Silph». Ogni nuovo ruolo entra nel registro prima della diffusione. L'utente approva eventuali nuovi standard visuali. Il gate 08 rimane obbligatorio. Le definizioni del catalogo non autorizzano cambiamenti applicativi o di tema.

## F. MC-07 Progressione
Vedi 09_MC07_PROGRESSIONE.md e 11_MC07_CLASS_MAP.md. Non usare l'attuale ProgressionPanel come riferimento visuale per nuove viste; preservarne solo logica e autorizzazioni.
