# MC-07 — Status Allenatore / Progressione: correzione grafica
7 dicembre 2026. Segnalazione esplicita utente: «in Status Allenatore lo stile della scheda Progressione è sbagliato.. totalmente». **Correzione richiesta; layout preciso da validare.** Non cambiare regolamento né ampliare l'ambito a Pokémon/Master senza autorizzazione. È una correzione di regressione grafica, non redesign dello Status intero.

## Audit statico
Baseline main 3d1639b76ff0a2d1e677357e7620b6295a6f3456.
- StatusTouchScreen.tsx 522–550: tablist con silph-tasto-menu e variante attiva; 564–657: pannelli attributi primari (cyan, Zap) e sociali (amber, Award), celle con abbreviazione, valore e punti; 658–869: skill raggruppate FIGHT rose, SURVIVE emerald, SOCIAL amber, KNOW sky, EXTRA purple. 423–519: HP/WILL rose/purple. Sono modelli da mantenere.
- StatusTouchScreen.tsx 880–888: ProgressionPanel senza onClose/master/pokemonId, inline nello Status, lazy mount; title Progressione · nome. Non introdurre una nuova pagina o dialogo. Conservare navigazione e refresh.
- ProgressionPanel.tsx 569–576: contenitore esterno già silph-container / silph-titolo-container / TrendingUp. Il problema è nel contenuto interno, non nella shell.
- 339–347: riepilogo rango generico flex con gap-4, p-3, text-sm. 396–435: budget come frase, fieldset generici con silphPanel p-3, griglia 2/4 uniforme anche per skills, celle p-2 rounded-xl e NumberStepper. Non riprendono le griglie semantiche di Status. 124–216: MegaProgression condiviso, usa selettori e campi amministrativi masterField; per allenatore resta rilevante l'equipaggiamento Mega se disponibile. 252–253: primary/secondary già scelti secondo master; non riclassificare automaticamente.
- MasterRecordFields.tsx 145–164: NumberStepper distingue master/player. Non alterarlo globalmente: riuso o variante locale con comportamento identico.
- MasterAdminModal.tsx 584 e 887: ProgressionPanel master per Pokémon e Allenatore in dialog. Altri caller possono esistere: verificare con ricerca completa prima di patch. Conservare ProgressionRulesPanel e MegaProgression negli altri contesti.
- Evidenza utente + differenze strutturali del sorgente; screenshot runtime non acquisiti qui, aspetto finale non ancora approvato.

## Proposta grafica, non nuova meccanica
Conservare header Status, HP/WILL, tab e schede restanti. Nel tab Progressione:
1. Riepilogo compatto rango attuale e punti disponibili (attributi primari, sociali, skill). Mostrare solo dati già autorizzati e restituiti; nessun TP inventato per allenatore.
2. Riprendere struttura silph-container/silph-titolo-container con icone/gerarchia Status. Griglia attributi primari e sociali come Status, rispettivamente cyan e amber; riutilizzare cella visiva o estrarre presentazione pura. Nella Progressione la cella distribuisce punti, non lancia dadi. Valore attuale, aggiunta, valore finale, limite e disponibilità chiari; nessuna duplicazione etichette.
3. Skill in categorie trainerSkillGroups, non lista uniforme: FIGHT rose, SURVIVE emerald, SOCIAL amber, KNOW sky, EXTRA purple. Usare griglia categorie 1/2/3 colonne secondo linee guida. Riga compatta con label, valore e stepper pertinente; non trasformare Empatia/Medicina Allenatore in campi vietati (MC-02 vale solo Pokémon).
4. In assenza di punti mostrare stato informativo compatto, non editor vuoto/ingombrante. Salvataggio e conferme esistenti, disabled/busy/errore, budget e limiti invariati. Separare azione primaria e secondaria come nel tema; mantenere target touch fruibili.
5. Equipaggiamento Mega Allenatore: se il flusso esistente è disponibile, conservarlo con pannello e selettore coerente con Borsa/Status. Non introdurre né rimuovere opzioni, non cambiare costo, requisiti, autorizzazioni.
6. Preferire variante esplicita inline-allenatore o sottocomponenti presentazionali, senza copiare il motore progressione. Usare API, state, callbacks, endpoint, payload, 409/reload e validatori esistenti. Nessuna modifica PHP/DB per MC-07; non confondere con MC-02.

## Accettazione
- PRG01: screenshot prima/dopo Status/Progressione con dati sintetici, stesso viewport desktop/mobile; confrontare attributi/skill nello stesso Status; utente valida layout finale.
- PRG02: tutti i valori di rango/limiti/pendenze invariati; nessun TP aggiunto; punti disponibili e stato zero leggibili.
- PRG03: aggiungi/sottrai, cap, budget, anteprima/assegnazione ove esistente, salvataggio, busy/error/409 e refresh; stesso payload e risultato.
- PRG04: skill raggruppate con colori semantici, Empatia/Medicina Allenatore preservate; nessuna cella avvia tiri involontari.
- PRG05: disponibilità e salvataggio equipaggiamento Mega invariati, inclusi stati assente/errore.
- PRG06: tab, focus, tastiera, touch, griglie, scroll, testo lungo; HP/WILL e schede Status non modificate.
- PRG07: regressione screenshot e interazioni Progressione Master, Pokémon e Mega per tutti i caller; nessun restyling collaterale; build/lint e suite progressione esistenti.
- PRG08: nessun cambiamento a API/schema/regole o nuovi permessi, nessuna alterazione del tema condiviso non autorizzata.

Stato: tutti i casi pianificati, nessun browser/test applicativo eseguito. La regia può collocare MC-07 vicino a R02 o in correzione grafica separata; non blocca automaticamente il preflight R00. Il gate grafico vale comunque da R00 in avanti.

## Aggiornamento decisionale successivo
L'utente approva l'impostazione grafica proposta per Progressione Allenatore («ottimo quel progressione allenatore») e chiede esplicitamente la stessa correzione per Progressione Pokémon: [MC-09](13_MC09_PROGRESSIONE_POKEMON.md). Sostituisce il precedente limite di ambito per il solo Pokémon giocatore. Non equivale ad approvazione di screenshot runtime non ancora prodotti. Master resta protetto. Coordinare le due viste condividendo presentazione e motore esistente.
