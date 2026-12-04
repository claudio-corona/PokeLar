# Riferimenti grafici SILPH

Le schermate approvate e gli screenshot di accettazione forniti dall’utente sono i riferimenti per il lavoro sull’interfaccia. Per verificare l’origine di una scelta grafica, consulta anche il frontend AI Studio al commit `3d64c595685c7395dfc43054f5cea2b2e6c8044a`.

## Modelli approvati

| Riferimento | Modello da riutilizzare |
| --- | --- |
| [DEX](src/components/touchscreen/DexTouchScreen.tsx) | **Riferimento principale per la presentazione strutturata.** Usa intestazioni con icona e titolo, etichette brevi in monospaziato, valori evidenti e pannelli raggruppati per significato. `AttributeDotRow` mostra valore, punti e bonus con colori distinti. `DexSection` mostra il livello e lo stato di autorizzazione, separando i dati consultabili dai contenuti bloccati. |
| [Status Allenatore](src/components/touchscreen/StatusTouchScreen.tsx) | **Riferimento per la densità della scheda.** Segui le griglie compatte degli attributi primari e sociali, il raggruppamento delle Skill e le barre dei parametri vitali con valori attuali e massimi. Mantieni i colori associati alle categorie e le azioni sui valori nel contesto della scheda. |
| [Borsa](src/components/touchscreen/BorsaTouchScreen.tsx) | **Riferimento per pulsanti operativi e trasferimenti.** Prendi come campione Trasferisci ed Equipaggia. Mantieni leggibili nella riga icona, nome, categoria, quantità, descrizione, effetto, uso ed eventuale assegnatario. La scheda dedicata raccoglie i parametri meccanici aggiuntivi provenienti dai profili. |
| [Tema condiviso](src/components/silphTheme.ts) | Riusa le superfici, le intestazioni e i contenitori SILPH. `silphCompactAction` è il riferimento per font, dimensione del testo, padding, altezza, bordo, icone e colori di base dei comandi. I pulsanti operativi hanno larghezza determinata dal contenuto. |
| [Dialoghi SILPH](src/components/SilphTransferDialog.tsx) | Riusa `SilphDialogHeader` e `SilphDialog` per intestazione, chiusura e gestione del focus. Per una conferma di trasferimento usa `SilphTransferDialog` e, per la scelta della destinazione, `SilphTransferChoice`. |

## Riutilizzo e verifica

1. Prima di introdurre un componente grafico, cerca un equivalente nel DEX, nello Status Allenatore, nella Borsa e nel tema condiviso. Se esiste già con la stessa funzione, riusalo. Se è locale, estrailo mantenendo aspetto, stati e interazioni nel modulo di origine.
2. Mantieni la struttura propria di ogni modulo. Conserva gli accenti del modulo e i colori che distinguono categorie, stati o autorizzazioni. Per un comando usa la classe compatta e le eventuali classi di colore già presenti nel modulo.
3. Preserva le schermate approvate. Applica i loro modelli alle viste nuove o interessate dalla richiesta, lasciando ai dati e alle autorizzazioni esistenti il controllo dei contenuti visibili. Mantieni accessibili le informazioni già mostrate e separa i riepiloghi dalle spiegazioni più dettagliate.
4. Prima di pubblicare, confronta nel browser le viste modificate su desktop e mobile con le schermate approvate e gli screenshot forniti. Controlla la leggibilità dei valori, gli stati normali e selezionati, i colori, la disposizione dei pulsanti e le interazioni dei dialoghi. Quando puoi, usa la stessa risoluzione dello screenshot di riferimento.
