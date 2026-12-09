# UI-10 — Archivio Luoghi ed editor planimetrie: APPROVATA
Decisione esplicita dell'utente: «Approvo la revisione grafica 10 — Archivio Luoghi ed editor planimetrie.» Approvazione dell'impostazione grafica e del mockup, non della resa runtime né di un rilascio. Audit della proposta: work/r00-r01 d3db1e2b093bae833a0595385d1e8c67fb451859, MasterLocationArchive.tsx, LocationMapEditor.tsx. Riferimenti: ../luoghi/INTERFACCIA.md sez. 2 e 5, DECISIONI.md, contratti R03, gate 08, catalogo 10, UI-08 e UI-09. Non modificare la gestione Live o il giocatore per adattarli all'editor.

## Archivio: layout approvato
- Conservare shell Console Master; intestazione Archivio Luoghi con FolderTree, ricerca, aggiornamento e Nuovo luogo. Desktop: albero a sinistra, scheda a destra; mobile: navigazione albero e scheda utilizzabili senza overflow. Albero espandibile a profondità arbitraria, basato su ID e parent_id reali, non prefissi piatti o gerarchia predefinita. Freccia espande/collassa separatamente dalla selezione; selezione non cambia genitore. Ricerca e navigazione devono preservare il contesto gerarchico. Gestire dati mancanti o anomalie senza ricorsioni infinite; non correggere dati automaticamente. Nomi e strutture del mockup sono esclusivamente sintetici.
- Scheda con nome, stato pubblicazione/bozza/segreto effettivi e Modifica. Sezioni Generale, Mappe, Sottoluoghi, POI, Accessi, Oggetti. Generale: nome interno, nome pubblico, genitore, categoria, descrizione giocatori e note Master visivamente separate con Lock amber, flag pubblicazione/segreto. Creazione minima con nome; conservare campi facoltativi e possibilità già previste. Non limitare categorie o rendere obbligatori campi a causa degli esempi del mockup.
- Mappe: nome, stato e visibilità iniziale completa/parziale/nascosta, asset mancante/da verificare, apertura editor, aggiunta/modifica/elimina secondo permessi. Sottoluoghi: elenco figli, apertura e creazione esplicita. POI/accessi: riuso schede esistenti, campi e collegamenti. Oggetti: quantità, associazione POI, catalogo/manuale, stato disponibilità/raccolto; preservare storico protetto delle consegne e correzioni consentite. Non simulare consegna o pubblicazione.
- Conservare guardie mayLeave, draft/revision, upload protetto, annulla, salvataggio esplicito, conferme di cancellazione e conflitti/dipendenze. Non modificare genitore tramite drag/drop, non introdurre salvataggi automatici. In sola lettura nessuna mutazione. Le schede del mockup sono illustrative; usare FieldGroup, masterField e pattern RecordPanel/CompactTable esistenti quando pertinenti, senza creare editor duplicati.

## Editor: layout approvato
- Riusare LocationMapEditor e LocationMapViewport: planimetria caricata dal Master al centro, strumenti Navigazione / Ambienti / POI / Accessi, pannello contestuale laterale su desktop e sotto mappa su mobile. Non creare un CAD o disegnare muri/arredi. Preservare gestione Blob, coordinate normalizzate, pan/zoom/pinch e trasformazione inversa. Navigazione, visibilità livelli e zoom non mutano geometrie.
- Ambienti: scegliere sottoluogo esistente, nuovo poligono tramite click sui vertici, modifica/ridisegna, annulla ultimo punto, visibile inizialmente, chiusura/validazione e salvataggio esplicito. Colore bozza amber con vertici; registrato sky. Nessuna modifica persistente solo selezionando ambiente. Conservare limiti e validazione server. Non imporre rettangoli o drag dei vertici: il mockup mostrava geometrie esemplificative.
- POI e accessi: selezione delle schede esistenti, posizionamento sulla mappa, salvataggio esplicito. Creazione della scheda e definizione origine/destinazione rimangono in Archivio. Nessun accesso o record creato implicitamente cliccando la mappa.
- Livelli locali Ambienti/POI/Accessi attivabili, solo presentazione; nascondere un livello non altera la visibilità ai giocatori. Bozza e modalità disegno distinguibili, annulla ultimo punto, Scarta bozza e Salva modifiche. Preservare stato quando si cambia zoom/livello; cambio mappa/strumento con bozza richiede guardia. Nessun tap accidentale durante pan/pinch; strumenti distinti, niente seconda logica geometrica.
- Visibilità iniziale della mappa Completa/Parziale/Nascosta: mantenere contratto e campi esistenti di MasterLocationArchive, non aggiungere endpoint o combinare salvataggi incompatibili di configurazione mappa e geometria. Può essere raggiungibile dall'editor come impostazione separata; visibilità iniziale distinta da visibilità Live, override e identità. Sostituzione immagine: avviso se coordinate non corrispondono più; no rimappatura automatica. Nessuna posizione Live del party nell'editor e nessuna mutazione della scena.
- Stato readOnly, busy, stale, upload fallito, mappa senza asset, errore validazione e conflitto revisione devono rimanere espliciti. Non perdere bozza, non riutilizzare immagine precedente non autorizzata. UI-08/09 conservano renderer e policy, senza propagare strumenti editor.

## Classi precise
| Elemento | Classe / definizione |
|---|---|
| Contenitore | silph-container min-w-0 |
| Intestazione | silph-titolo-container; heading text-xs font-mono font-bold uppercase text-cyan-400 flex items-center gap-2; FolderTree/Map w-4 h-4 |
| Griglia archivio | grid gap-3 lg:grid-cols-[15rem_minmax(0,1fr)]; adattare a larghezza effettiva del contenitore |
| Albero | space-y-0.5 min-w-0 |
| Nodo | flex items-center gap-1 rounded-md px-2 py-1.5 text-xs; aggiungere border border-transparent per stato selezionato senza salto; rientro proporzionale alla profondità, testo leggibile e scroll se necessario |
| Nodo selezionato | border-cyan-500/40 bg-cyan-950 text-cyan-200; aria-current o aria-selected secondo semantica; disclosure con aria-expanded |
| Campi | masterField esistente |
| Gruppi | FieldGroup esistente; descrizione pubblicabile con Eye, note riservate con Lock |
| Note Master | rounded-xl border border-amber-500/30 bg-slate-950 p-3; heading text-xs font-mono font-bold uppercase text-amber-400 flex items-center gap-2; Lock w-4 h-4 |
| Tab scheda | flex flex-wrap gap-1; silph-tasto-menu + silph-tasto-menu-attivo; focus e aria-selected |
| Righe mappe/POI/accessi/oggetti | riusare pattern CompactTable o righe compatte catalogo 10; nome, stato, azioni esplicite; bozze amber, pubblicato emerald, segreto Lock e testo, senza colori che sostituiscano etichette |
| Griglia editor | grid gap-3 lg:grid-cols-[minmax(0,1fr)_19rem]; min-w-0 |
| Mappa | LocationMapViewport; wrapper relative min-h-[320px] overflow-hidden rounded-xl border border-slate-800 bg-slate-950, altezza adattiva, zoom/centra esistenti |
| Strumenti | silphMasterAction; Hand/Pentagon/Diamond/DoorOpen, aria-pressed e distinzione modalità; livelli checkbox nativi con label |
| Poligono registrato | stroke #38bdf8, fill #38bdf8, fillOpacity 0.13, strokeWidth 2 |
| Poligono bozza | stroke #fbbf24, fill #fbbf24, fillOpacity 0.13 quando chiuso; vertici r=3 o equivalente leggibile; polyline finché non chiuso; tratteggio per bozza coerente con mockup |
| POI / accessi | POI amber-400 Diamond; accesso cyan-300 DoorOpen/collegamento; elementi nascosti o inattivi slate-400 con testo; non confondere livello locale con visibilità |
| Conferme | SilphDialog / SilphDialogHeader e guardie esistenti |
| Salva/scarta | silphMasterAction; scarta con avviso amber, disabled e busy effettivi; conferma operazioni distruttive distinta |
Le utility complementari, semantica e adattamenti responsive sono dettagli di integrazione da collaudare, non nuovo tema. Usare classi letterali e componenti esistenti; evitare interpolazioni dinamiche Tailwind. Non riscrivere policy o API. Nessun nuovo asset canonico creato dal mockup.

## Gate
Screenshot comparativi desktop/mobile con stessa fixture sintetica; albero a più livelli, ricerca e selezione senza reparent, creazione minima, scheda e sezioni, note private, bozze/segreti, readOnly, cancellazione e conflitti, upload/sostituzione immagine, mappa senza asset, poligoni validi/non validi, annulla/ridisegna/scarta/salva, marker POI/accessi, livelli locali, zoom/pan/pinch e orientamento senza modifiche involontarie, revisione obsoleta, guardia cambio mappa, nessun accesso a scena Live, nessuna pubblicazione implicita, storico loot protetto, regressione viewport UI-08/09 e ACL/media. Gate 08 e TEST.md Luoghi. Nessun browser eseguito in questa consegna, NOT_RUN. Nessuna modifica runtime, SQL, merge o deploy. La regia coordina R03 e raccordi successivi.
