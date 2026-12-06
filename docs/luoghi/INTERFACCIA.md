# PokéLar — Luoghi: interfacce

> Revisione documentale 1.1: applicare [DECISIONI.md](DECISIONI.md) A1–F20, approvate il 6 dicembre 2026. Le specifiche tecniche restano proposte da validare.

> v0.1 | 6 dicembre 2026 | Proposta tecnica coerente con [LUOGHI.md](LUOGHI.md), [API.md](API.md) e [REGOLE.md](REGOLE.md).
> Le composizioni sotto sono wireframe funzionali, non un redesign globale né nuovi requisiti.

## 1. Integrazione con l'app esistente

`App.tsx` possiede sessione, activeTab, pokemonSquad e trainerStatus; `TopNav.tsx` e `MobileBottomNav.tsx` gestiscono la navigazione. Aggiungere una vista `locations` ad AppNavTab e un punto di ingresso desktop/mobile indipendente dai moduli installati. La console attuale usa `MasterAdminModal.tsx`; la riorganizzazione complessiva compete alla chat Console Master. Conservare Schermo Touch, Retro/Slot, Strumenti, Menu, schede, combattimenti e le funzioni già disponibili. Non subordinare Luoghi a MAP.

Proposta di separazione dei componenti (nomi indicativi, verificare convenzioni): `LocationArchive` (preparazione), `LocationMapEditor` (overlay), `LocationLiveMaster` (Sessione in corso), `LocationPlayerView`, `LocationMapViewport` (pan/zoom e coordinate condivisi), `LocationSquadPanel`, `LocationContextPanel`. Un componente viewport può condividere renderer e gesti, non il payload Master: il client PG riceve esclusivamente la proiezione autorizzata. Evitare un secondo sistema di schede e inventari.

## 2. Preparazione campagna — archivio ed editor

```text
┌ Luoghi ───────────────────────────────────────────────────────────┐
│ + Nuovo luogo       Cerca                                        │
├ Albero ─────────┬ Scheda luogo ──────────────────────────────────┤
│ Ambientazione demo   │ Nome | Nome pubblico | Categoria | Padre       │
│ └ Centro operativo    │ Descrizione giocatori | Note Master            │
│   ├ Deposito    │ Immagine | Pubblicazione | Visibilità iniziale │
│   └ Laboratorio │ Mappe: [+]    Sottoluoghi: [+]                   │
│                 │ POI e collegamenti | Oggetti raccoglibili      │
└─────────────────┴─────────────────────────────────────────────────┘
```

Creazione minima con nome; altri campi facoltativi. Albero espandibile e navigabile, nessuna profondità predefinita. Il cambio padre è una modifica esplicita, non un effetto collaterale della navigazione. Evidenziare bozze e contenuti Master. Richiedere conferma per cancellazione, mostrare dipendenze in conflitto. Conservare le funzionalità amministrative del loot già presenti.

Editor: selezione mappa e caricamento immagine; aggiunta poligono con click sui vertici, chiusura e associazione al sottoluogo; aggiunta/spostamento POI e accessi; salvataggio esplicito, annullamento locale prima del salvataggio. Pan e zoom sempre disponibili; non confondere gli strumenti di disegno con la navigazione. Verificare poligoni e coordinate prima del salvataggio, con validazione server. Nessun disegno di muri o arredi. Se si sostituisce l'immagine, avvertire quando le coordinate non corrispondono più; non rimappare automaticamente. Non mostrare o modificare la posizione corrente del party dall'editor come effetto implicito.

## 3. Sessione in corso — Master

```text
┌ Sessione in corso / Luoghi ──────────────────────────────────────┐
│ Luogo osservato [▼]  Mappa [▼]  Anteprima PG [▼]                 │
├─────────────────────────────────────────┬─────────────────────────┤
│                                         │ PARTY                   │
│              PLANIMETRIA                │ PG A · Deposito          │
│        PG / PNG / Pokémon / POI         │ PG B · Corridoio        │
│             accessi / aree              │ [seleziona / trasferisci]│
│                                         │ RICHIESTE IN ATTESA      │
│                                         │ [Approva] [Rifiuta]      │
├─────────────────────────────────────────┴─────────────────────────┤
│ Movimento: Libero | Su richiesta | Bloccato    [+ Presenza]       │
│ Azioni contestuali: visibilità, identità, sposta, rimuovi, POI    │
└───────────────────────────────────────────────────────────────────┘
```

La mappa osservata è stato di vista, non posizione del party. Elenco PG con luogo/mappa corrente anche se fuori dalla vista. Selezione singola/multipla e spostamento esplicito (click destinazione o trascinamento marker, da validare sull'interfaccia). Azione «Aggiungi» cerca PG/PNG/Pokémon già esistenti, non crea schede duplicate. «Rimuovi dalla scena» non cancella la scheda. Selezione di marker, area, POI o accesso apre un pannello contestuale: mostra/nascondi, sconosciuto/identificato per presenze, destinatario PG o party, stato/azione pertinente. Nessun toggle automatico che riveli tutti i segreti della stanza.

Per modalità movimento mostrare chiaramente il default e gli override individuali; un'azione party sovrascrive gli override di movimento (A1). Richieste pendenti di movimento, ordini Pokémon e raccolta, indicazione soggetto/origine/destinazione o oggetto e anteprima sulla mappa senza spostare; approvazione/rifiuto con feedback. Se il Master osserva un altro luogo, le richieste restano accessibili dalla sezione live. Anteprima PG in modalità lettura, con proiezione server reale; azioni Master separate per evitare confusione fra anteprima e permessi effettivi.

## 4. Giocatore — planimetria protagonista

```text
┌ Luogo attuale / piano ─────────────── [Centra]              ─┐
│                                                             │
│                      PLANIMETRIA                            │
│              ● TU     ○ ?       ◇ POI                       │
│                                                             │
│                 aree non rivelate coperte                   │
│                                                             │
├─────────────────────────────────────────────────────────────┤
│ [Squadra]    [Interazioni contestuali]    [Accessi]          │
│ Movimento: libero / su richiesta / bloccato                  │
└─────────────────────────────────────────────────────────────┘
```

Menu inferiore su smartphone, laterale o inferiore su desktop; tenere la mappa a tutto lo spazio utile. Pulsante centra sulla propria posizione (se mappa corrente). La consultazione di planimetrie precedenti avviene nel modulo MAP, non in Luoghi o ARCHIVE; niente azioni remote. Pan/zoom con mouse e touch, distinguendo click/tap da trascinamento. Un click su vuoto invia movimento; click su marker o POI mostra contenuto autorizzato; click accesso richiede trasferimento secondo regole. In attesa, mostrare indicatore destinazione distinto dalla posizione reale. Rifiuto: rimuovere indicatore e mantenere token. Non muovere definitivamente con previsione client non confermata.

Squadra: elenco di Pokémon della squadra esistente, avatar/nome e stato ball/follow/stay/non configurato; azioni contestuali Esci, Rientra, Seguimi, Resta qui, Vai lì. «Vai lì!» attiva una modalità di selezione destinazione con annullamento evidente. Non mostrare azioni non applicabili senza spiegazione. Nessuna seconda scheda statistiche, nessuna scelta di mosse di combattimento aggiuntiva.

POI: titolo, descrizione, stato pubblicabile, azioni Esamina/Interagisci/Modulo compatibile secondo disponibilità. Per loot mostrare «Richiedi raccolta», stato in attesa, esito Master; non aggiungere subito alla Borsa. Terminale utilizzabile a distanza nella stessa stanza, se autorizzato. Se pertinente, selezione del Pokémon proprio presente come soggetto dell’interazione. Accessi: nome e stato noto; non mostrare destinazione non autorizzata. Presenza sconosciuta usa icona neutra, non sprite offuscato che rivela specie; completamente nascosta assente. Le informazioni note sono quelle ricevute dal server, non dati Master filtrati nel browser.

## 5. Viewport e responsività

Coordinate di dominio x/y in [0,1] sulla dimensione naturale W/H. Il renderer converte in pixel immagine (x*W,y*H), poi applica lo stesso fattore di scala e traslazione a immagine, aree e marker. Per il click usare trasformazione inversa della viewport (rettangolo contenitore, offset immagine/letterbox, pan, zoom). Non salvare screenX/screenY. Clamp solo per errore numerico; click fuori immagine non invia posizione. Verificare coordinate su orientamento verticale/orizzontale, zoom e resize. Offset grafici per marker sovrapposti non alterano posizione reale. La dimensione/rapporto della redazione deve coincidere con quella Master.

Touch: distinguere movimento dito da tap, pinch non manda azioni; controlli utilizzabili senza hover, menu non copre il punto di destinazione. Desktop: rotella zoom, pan con gesto esplicito, tab/focus e testi leggibili. Usare componenti e palette Silph esistenti; non introdurre dipendenze grafiche pesanti prima di verificare le librerie già presenti.

## 6. Stati da gestire

| Stato | Comportamento |
|---|---|
| PG non collocato | «Il Master non ha ancora assegnato un luogo», nessun movimento grafico. |
| Luogo senza mappa | Vista narrativa: descrizione, contenuti visibili, squadra e accessi. |
| Mappa privata/non disponibile | Niente immagine originale; messaggio generico e dati consentiti. |
| Connessione lenta/interrotta | Ultimo stato autorizzato segnalato non aggiornato; nessuna mutazione offline. |
| Sessione revocata/logout/cambio PG | Elimina scena, richieste, cache e Blob URL; niente dati del precedente account. |
| Richiesta pendente/obsoleta | Indicatore e feedback, ricarica proiezione dopo esito. |
| Bloccato | Indicatore persistente e controlli di movimento disabilitati; vista corrente disponibile; MAP per consultazione precedente se installato. |

## 7. Criteri di completamento UI

Mappa full screen fruibile, squadra e comandi senza MAP, gesti senza click involontari, PG separati, Master osserva senza trasferire, anteprima coincidente con proiezione PG, scenari senza mappe e dati riservati verificati. Non serve un prototipo grafico definitivo prima di validare la struttura; nessun mockup è una planimetria canonica di Ambientazione demo. Test in [TEST.md](TEST.md).

## 8. Revisione approvata 1.2

- Editor Master: scelta visibilità iniziale completa/parziale/nascosta; live: controllo manuale delle aree e identità, memoria individuale e mascheramento.
- Live: pulsante «Avvia combattimento», seleziona le presenze esistenti e apre il flusso Combattimenti; non impone zone o distanze. Richieste loot nella coda Master, approva/rifiuta con feedback.
- Giocatore: ingresso valido rivela la stanza senza rivelare contenuti; uscita Pokémon attiva Seguimi; niente visione automatica tramite Pokémon.
- MAP: planimetrie precedenti autorizzate, nessuna duplicazione di archivio in Luoghi o ARCHIVE.
