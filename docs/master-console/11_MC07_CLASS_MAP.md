# MC-07 — mappatura puntuale dei componenti e classi
Ambito: ProgressionPanel inline nel tab Status Allenatore (senza onClose, master o pokemonId). Stato: proposta di resa da approvare; nessun JSX/CSS runtime modificato. Font e tema invariati. [Catalogo](10_SILPH_CLASS_CATALOG.md) e [JSON](10_SILPH_CLASS_CATALOG.json) come fonte delle stringhe esatte. I nomi di estrazione candidati non esistono ancora: riusare utility letterali o introdurre alias solo nell'integrazione autorizzata.

| Elemento | Componente/classe | Prescrizione |
|---|---|---|
| Header/tab dello Status | StatusTouchScreen esistente | Non cambiare. |
| Wrapper Progressione | silph-container | Conservare quello inline, evitare contenitori annidati ripetitivi. |
| Titolo Progressione | silph-titolo-container | TrendingUp 16, `flex items-center gap-2 font-mono text-xs font-bold uppercase text-cyan-300` (esistente). |
| Rango | Cella statistica non interattiva dal catalogo | label `text-[10px] text-slate-400 font-bold uppercase`; valore `text-lg font-extrabold text-slate-100 mt-0.5`; nessun TP per allenatore. |
| Budget tre categorie | Stessa cella statistica | Attributi cyan, social amber, skill emerald, numero residuo in mono; label 10px. Griglia locale `grid grid-cols-1 gap-2 sm:grid-cols-3` (proposta per pannello stretto). |
| Intestazione attributi | silph-titolo-container + silph-titolo-attributi-primari | Zap w-3.5 h-3.5, titolo mono 12, cyan. |
| Intestazione sociali | silph-titolo-container + silph-titolo-statistiche-sociali | Award w-3.5 h-3.5, amber. |
| Cella attributo/sociale con allocazione | superficie come Status; vedi varianti sotto | Non utilizzare button che lancia dadi. Valore reale + aggiunta e limite. |
| Skill | silph-griglia-skill + palette esatta JSON | 5 categorie del trainerSkillGroups; preservare Empatia e Medicina. |
| Riga skill | silph-riga-skill | Nome 11px, valore colore categoria, NumberStepper a destra dove entra, sotto su spazio stretto. Niente button annidati. |
| Incremento/decremento | NumberStepper master=false | Riutilizzare min/max/step/disabled e input; non usare masterField per sostituirlo. |
| Conferma assegnazione | silphAction | Azione principale player esistente, solo se valida; no salvataggi doppi. |
| Azione secondaria effettiva | silphSecondary | Solo se presente nel flusso. Non aggiungere Annulla/Re-Training o promozione che il player non possiede. |
| Stato zero punti | `text-[10px] text-slate-400 font-mono` | Riga compatta, niente editor vuoto. |
| Equipaggiamento Mega (se già disponibile) | pannello Silph e selettore specifico, riferimento Borsa | Conservare scelta e salvataggio, nessun accesso nuovo; preservare controlli attuali finché non concordato equivalente. |

## Varianti locali proposte (esatte)
Sono nuove varianti di sola presentazione, da validare nel browser; non sostituire le classi Status originali.
- silph-progressione-cella-primaria: `min-w-0 p-2.5 rounded-lg bg-slate-900 border border-slate-800/80 text-center font-mono`. Label `text-[10px] text-slate-400 font-bold`, valore `text-lg font-extrabold text-cyan-200 mt-0.5`.
- silph-progressione-cella-sociale: `min-w-0 p-2 rounded-lg bg-slate-900 border border-slate-800/80 text-center font-mono`. Label stessa, valore `text-base font-extrabold text-amber-200 mt-0.5`.
- silph-progressione-cella-dettaglio: `text-[9px] text-slate-400 font-mono mt-1`. Mostrare limite effettivo se disponibile, non inventarlo. Non troncare valori essenziali.
- silph-progressione-griglia-primaria: `grid grid-cols-2 gap-2 font-mono @min-[40rem]:grid-cols-4`. 
- silph-progressione-griglia-sociale: `grid grid-cols-2 gap-1.5 font-mono @min-[32rem]:grid-cols-3 @min-[50rem]:grid-cols-5`.
- silph-progressione-riga-skill: `grid min-w-0 grid-cols-1 items-start gap-1 rounded p-1.5 text-left @min-[24rem]:grid-cols-[minmax(0,1fr)_minmax(8rem,auto)]`.
- silph-progressione-budget: `grid grid-cols-1 gap-2 sm:grid-cols-3 font-mono`.
- silph-progressione-stato: `text-[10px] text-slate-400 font-mono`.

Usare `@container` sul wrapper della griglia e per la riga sulla singola card categoria, come nel pattern PokemonCardStats; non usare il viewport largo per forzare colonne in un pannello stretto. Le soglie 24/32/40/50rem sono proposte per contenere lo stepper player (2rem + input + 2rem), non classi approvate; verificarle con dati lunghi a desktop/mobile prima di adottarle. Se serve, mantenere meno colonne, non ridurre font o hit area dei controlli. Non applicare un comportamento onClick alla card con input annidato. Punti, cap, limiti, aria-label e logica originale invariati.

## Verifica specifica
Controllare presenza degli stessi valori e controlli, budget invariato, disabilitazione a cap, errore API/409, salvataggio, focus, touch, no tiri involontari. Screenshot comparabili con Status/Attributi/Skill, e regressioni dei caller condivisi Pokémon/Master/Mega. Nessun pass visivo dedotto da queste classi; regole 08/09.

## Aggiornamento
Impostazione grafica approvata dall'utente, resa reale ancora da collaudare. Riutilizzare queste varianti anche per [MC-09 Progressione Pokémon](13_MC09_PROGRESSIONE_POKEMON.md) dove il ruolo coincide; non duplicarle. Nessuna estensione Master automatica.

## Approvazione UI-05 — 9 dicembre 2026
L'utente approva entrambe le Progressioni. Integrare le definizioni e i gate in [19_UI05_PROGRESSIONE_APPROVATA.md](19_UI05_PROGRESSIONE_APPROVATA.md). Approvato il progetto grafico; resa runtime ancora da collaudare.
