# UI-06 — Battle Organizer Master: APPROVATO; UI-07 separata
Decisione esplicita dell'utente: «Approvo queste modifiche al Battle Organizer con vista da Master.. Ma avevamo anche dei cambiamenti grafici del battle lato user normali: allenatori. Ci sono altre modifiche in coda a riguardo?» Il pulsante di revisione non annulla questa approvazione testuale esplicita del Master. UI-06 approvata come impostazione grafica; UI-07 giocatore rimane da approvare separatamente. Non è approvazione del rendering runtime o rilascio. Audit della proposta Master: work/r00-r01 18c1c61d66e05fd902f921259e0fbaf34944747a. Riferimenti: gate 08, catalogo 10, AGENTS.md, SILPH_UI_GUIDELINES.md, contratti R01 e dossier combat-rework.

## Master: layout e classi vincolanti
Conservare BattleControl, BattleHeaderCard, BattleBoard master, BattleDialog e sequenza attuale delle operazioni. Header con incontro, stato, turno amber e round; comandi lifecycle/turno/round/priorità/tavolo/iniziativa; desktop pannello tattico a sinistra (Partecipanti/Campo/Registro), richieste in attesa sopra campo di battaglia, card orizzontali con riordino esistente. Su mobile pannello in flusso come attuale. Non trasferire layout Dashboard Master nel Battle Organizer. Mockup con valori sintetici, nessuna nuova regola o autorizzazione.
| Elemento | Definizione esatta / componente |
|---|---|
| Header | BattleHeaderCard, flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-cyan-500/40 bg-gradient-to-r from-cyan-950/80 to-slate-950 p-4 shadow-[0_0_22px_rgba(6,182,212,0.12)] |
| Pannello | tacticalPanel = silphPanel + p-3 space-y-3 |
| Pulsante | tacticalButton = inline-flex items-center justify-center gap-1.5 rounded-lg border border-cyan-500/35 bg-cyan-950/60 px-3 py-1.5 text-sm text-cyan-100 hover:border-cyan-400 disabled:opacity-40 |
| Titolo | tacticTitle = flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider text-cyan-300 |
| Griglia Master | grid items-start gap-3 lg:grid-cols-[15rem_minmax(0,1fr)] |
| Carosello Master | flex snap-x items-start gap-3 overflow-x-auto overscroll-x-contain pb-3; wrapper w-[min(86%,17.75rem)] shrink-0 snap-start |
| Turno | border-amber-500/60 bg-amber-950/15, IN TURNO amber |
| Selezione | border-cyan-400/60 bg-cyan-950/30; distinguere da turno, conservare riordino e focus |
| Bersaglio | rose quando effettivamente evidenziato, senza cambiare selezione o policy; nessun nuovo target picker Master imposto |
| VitalBar Master | mantenere geometria compatta: space-y-1, label flex justify-between font-mono text-[10px]; HP label text-rose-300, barra h-1.5 overflow-hidden rounded-full border border-slate-800 bg-slate-950; fill h-full rounded-full transition-all; HP >50% bg-emerald-500, >20% bg-amber-500, altrimenti bg-rose-500 come Status; WILL label text-purple-300 e fill bg-purple-500; clamp 0–100 e gestire max ignoto. **Applicare variante Master**, non modificare automaticamente consumer player. |
| QuickControls | QuickVital e comandi tattici esistenti, preservare busy/limiti/azioni motore; accenti HP rose e WILL purple (dettaglio tecnico da collaudare) |
| Attesa | tacticalPanel, titolo tacticTitle, badge conteggio rounded bg-amber-950 px-1.5 text-amber-200; evidenziare stato di richiesta, non inventare azioni |
| Precisione | section space-y-2 rounded-xl border border-cyan-800 bg-slate-950 p-3; heading font-mono font-bold text-cyan-300 |
| Danno | section space-y-2 rounded-xl border border-rose-900 bg-slate-950 p-3; heading font-mono font-bold text-rose-300 |
| Tipo | TypeBadge e palette POKEMON_TYPE_CONFIG |
| Dialogo | BattleDialog, SilphDialogHeader, silphDialogSurface; preservare form e requestId, modale reale non pannello inline del mockup |
| Descrizione e calcoli | CombatActionInfo, CombatDamageBreakdown; informazioni e formule server, nessuna duplicazione logica; dettaglio leggibile e accessibile senza hover |

Nomi e stringhe sono riferimenti esistenti con correzioni semantiche esplicite; non creare nuovo tema né imporre estrazioni globali. UI-04 non sostituisce le card tattiche compatte. Nessun cambiamento a iniziativa, costi, reazioni, resolver, autorizzazioni, stato campo o regole. Nessuna estensione automatica al giocatore: VitalBar/CombatantCard/BattleBoard condivisi richiedono variante o successiva approvazione UI-07.

## UI-07: coda già approvata funzionalmente, resa grafica ancora aperta
Fonte normativa docs/combat-rework/13_INTERFACCIA_GIOCATORE.md, 06_INTERFACCIA.md e docs/coordination/R01_SCOPE_UPDATE_2026-12-07.md. COM-26–30 approvate funzionalmente. Audit statico al commit e31ee6d795735824f6c250ceb9a6376775e0d901:
- COM-26: BattleAbilitySelection player filtra locked/scelte completate in lotta; draft riepilogo details; ingresso di nuovo Pokémon richiede scelta. Verificare U01–04.
- COM-27: BattlePlayer unico BattleActions nel dock; BattleBoard player senza quickControls. Roster, Mega, moduli e reazioni conservati; verificare U12/U15.
- COM-28: griglia player grid grid-cols-1 items-start gap-2 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 e card compact; manca raggruppamento visivo Zona allenatori A / Arena A | Arena B / Zona allenatori B (06,13); ordinamento piatto attuale. Distinguere KO/riserva, target/inspected/active/actor. BattlePlayer passa solo actionTargets[0] a BattleBoard: evidenziazione multi-bersaglio incompleta; click card avversaria imposta ispezione, non target del form. Verificare selezione contestuale COM e non mutare motore.
- COM-29: followTurn default true, actor selection, revision dirty/stale, confirm discard e reazione esplicita per coppia id/targetKey. Reazione può chiedere conferma per scartare bozza secondo specifica, non deve scartarla in silenzio. Verificare U05–11, transizioni, invalidità attore e scelta multipla.
- COM-30: dock sticky bottom-0 z-10 rounded-xl border border-cyan-500/40 bg-slate-950 p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-xl; contenuto max-h-[22dvh]/[36dvh]/[62dvh], ridotto/normal/espanso. Da verificare posizione rispetto alla navigazione globale PokéLar e campo consultabile, tastiera e safe area, scroll compensativo. Non considerare sticky una prova visiva.
- COM-12–19: categorie, descrizione, costo, bersagli, tiro, invio esistenti; verificare leggibilità, target/roster e stati disabled, formule e log. COM31–36: efficacia e dettaglio calcolo, selettore coerente con TypeBadge; non approvati graficamente da UI-06 per player. COM-25 resta R03.
La revisione UI-07 deve partire da queste decisioni, non riprogettarle né ripristinare il carosello Master sul player. Gate U01–15 e SILPH 08, screenshot desktop/mobile su fixture sintetiche, test con molti partecipanti, bozza/reazioni e navigazione globale. Non inventare nuovi contratti. Nessun browser eseguito da questo audit, NOT_RUN; non certificare CI di un altro SHA. Audit non riscrive dossier combat-rework o coordination, la regia gestisce i residui.

Nessun codice applicativo, SQL, merge o deploy modificato.

## Aggiornamento UI-07 — 9 dicembre 2026
L'utente ha approvato separatamente l'impostazione grafica giocatore: [21_UI07_BATTLE_PLAYER_APPROVATO.md](21_UI07_BATTLE_PLAYER_APPROVATO.md). Supera lo stato di attesa approvazione UI-07 riportato sopra, non modifica i requisiti Master. Collaudo runtime ancora necessario.
