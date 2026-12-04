# Riferimenti grafici SILPH

Le schermate approvate e gli screenshot di accettazione forniti dall’utente sono i riferimenti per il lavoro sull’interfaccia. Per verificare l’origine di una scelta grafica, consulta anche il frontend AI Studio al commit `3d64c595685c7395dfc43054f5cea2b2e6c8044a`.

## Ambito delle modifiche

Console Master, PokéLar dei giocatori e Battle Organizer condividono l’identità SILPH. Ognuno conserva densità, gerarchia e controlli funzionali propri. La richiesta per un ambiente autorizza le modifiche in quell’ambiente. Una modifica trasversale richiede approvazione preventiva.

## Modelli approvati

| Riferimento | Modello da riutilizzare |
| --- | --- |
| [DEX](src/components/touchscreen/DexTouchScreen.tsx) | **Riferimento principale per la presentazione strutturata.** Usa intestazioni con icona e titolo, etichette brevi in monospaziato, valori evidenti e pannelli raggruppati per significato. `AttributeDotRow` mostra valore, punti e bonus con colori distinti. `DexSection` mostra il livello e lo stato di autorizzazione, separando i dati consultabili dai contenuti bloccati. |
| [Status Allenatore](src/components/touchscreen/StatusTouchScreen.tsx) | **Riferimento per la densità della scheda.** Segui le griglie compatte degli attributi primari e sociali, il raggruppamento delle Skill e le barre dei parametri vitali con valori attuali e massimi. Mantieni i colori associati alle categorie e le azioni sui valori nel contesto della scheda. |
| [Borsa](src/components/touchscreen/BorsaTouchScreen.tsx) | **Riferimento per pulsanti operativi e trasferimenti.** Prendi come campione Trasferisci ed Equipaggia. Mantieni leggibili nella riga icona, nome, categoria, quantità, descrizione, effetto, uso ed eventuale assegnatario. La scheda dedicata raccoglie i parametri meccanici aggiuntivi provenienti dai profili. |
| [Tema condiviso](src/components/silphTheme.ts) | Riusa le superfici, le intestazioni e i contenitori SILPH. `silphAction`, `silphSecondary`, `silphClose` e `silphRadioAction` mantengono le rispettive gerarchie. Usa `silphCompactAction` dove il controllo è già compatto e `silphMasterAction` per i comandi compatti della Console Master. |
| [Dialoghi SILPH](src/components/SilphTransferDialog.tsx) | Riusa `SilphDialogHeader` e `SilphDialog` per intestazione, chiusura e gestione del focus. Per una conferma di trasferimento usa `SilphTransferDialog` e, per la scelta della destinazione, `SilphTransferChoice`. |

## Classi CSS standard

| Classe | Funzione |
| --- | --- |
| `silph-container` | Contenitore informativo standard. |
| `silph-titolo-container` | Intestazione interna di un contenitore informativo. |
| `silph-tasto-menu` | Pulsante dei menu, delle intestazioni e delle barre di navigazione interne. |
| `silph-tasto-menu-attivo` | Variante da aggiungere a `silph-tasto-menu` per la scheda selezionata. Cambia sfondo, colore del testo e colore del bordo. |
| `silph-tasto-pokelar` | Pulsante della barra superiore del dispositivo fisico PokéLar. |

Usa ciascuna classe nel proprio ruolo. La funzione dell’elemento determina la classe da applicare. Conserva la grafica specifica già approvata, inclusi i pannelli HP e WILL. Estendi l’applicazione delle classi alle altre schermate quando richiesto.

Scegli le griglie Tailwind in funzione del numero di elementi e della disposizione responsive. Per le categorie di skill, usa `grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs font-mono`. Per i pannelli degli attributi e delle statistiche sociali, usa `grid grid-cols-1 md:grid-cols-2 gap-3.5`.

## Riutilizzo e verifica

1. Prima di introdurre un componente grafico, cerca un equivalente nel DEX, nello Status Allenatore, nella Borsa e nel tema condiviso. Se esiste già con la stessa funzione, riusalo. Se è locale, estrailo mantenendo aspetto, stati e interazioni nel modulo di origine.
2. Mantieni la struttura propria di ogni modulo. Conserva gli accenti del modulo e i colori che distinguono categorie, stati o autorizzazioni. Mantieni distinti azioni principali, secondarie, compatte, chiusure, navigazione, celle statistiche, selettori e schede. Una cella statistica che lancia i dadi conserva la geometria della griglia.
3. Preserva le schermate approvate. Applica i loro modelli alle viste nuove o interessate dalla richiesta, lasciando ai dati e alle autorizzazioni esistenti il controllo dei contenuti visibili. Mantieni accessibili le informazioni già mostrate e separa i riepiloghi dalle spiegazioni più dettagliate.
4. Prima di pubblicare, confronta nel browser le viste modificate su desktop e mobile con le schermate approvate e gli screenshot forniti. Controlla la leggibilità dei valori, gli stati normali e selezionati, i colori, la disposizione dei pulsanti e le interazioni dei dialoghi. Quando puoi, usa la stessa risoluzione dello screenshot di riferimento.


## Densità e convalida

- Rendi visibili descrizione, effetto e assegnazione. Le etichette dei pulsanti comunicano azioni come Mangia, Bevi e Usa. Esplicita nella riga i vincoli come riposo, attivazione da tenuto o decisione del Master e tieni consultabili i parametri dettagliati nella scheda.
- Evita intestazioni superflue, ripetizioni tra descrizione ed effetto, contenitori sovradimensionati e spazi vuoti. Ogni modifica a font, dimensioni, spaziature, bordi o colori deve rispondere alla richiesta.
- Verifica tutte le viste che usano un componente condiviso prima di cambiarne la presentazione. Su desktop e mobile controlla anche griglie, allineamenti, colori di categoria, sfondo, bordi, dimensioni dei comandi e assenza di testo ripetuto. TypeScript e build verificano la compilazione. Il confronto visivo richiede schermate aperte nel browser.
