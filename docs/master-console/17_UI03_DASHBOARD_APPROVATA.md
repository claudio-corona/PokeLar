# UI-03 — Dashboard Live Master: APPROVATA
Decisione esplicita: «Approvo la revisione grafica 03 — Dashboard Live Master.» Nessuna osservazione aggiuntiva. Approvazione dell'impostazione del mockup, non della resa runtime né di rilascio. Riferimenti MC-01/04/05/06, UI-02, gate 08 e catalogo 10. Audit runtime work/r00-r01 8f9db22cf528efecdb3a8dd43405b7b1bd00fa3a: MasterLiveDashboard.tsx, MasterPrivateWorkspace.tsx, MasterQuickView.tsx. Preservare logiche già implementate, non creare una seconda dashboard.

## Layout approvato
Console Master esistente, Dashboard iniziale, header e sidebar invariati. Gruppi Sessione live, Amministrazione, Enciclopedie ultime. Conservare navigazione e adattare le voci Magazzino/Mensa/Distribuzione secondo il contratto della regia, senza ripristinare percorsi legacy disabilitati. Header Dashboard con comando compatto Personalizza/Fine. Cinque riquadri nell'ordine iniziale Tempo, Strumenti, Preferiti, Tiri, Appunti, riordinabili e nascondibili. Una colonna quando lo spazio è ridotto, due quando sufficiente. Nessun tema nuovo, niente header sovradimensionati o secondo sistema di gioco.
- Tempo: giorno e fase in celle compatte, accesso a effetti e Avanza 8 ore (solo se autorizzato nel contesto). Riutilizzare clock e operazioni esistenti, eventuale variante presentazionale, nessun clock o UT parallelo. Controlli completi disponibili nella pagina Campagna; non eliminare azioni esistenti.
- Strumenti: scorciatoie con icona e testo, personalizzabili. Solo pagine autorizzate/disponibili; nessun percorso alternativo alle ACL. Mockup contiene esempi, non modifica unilateralmente l'elenco di default.
- Preferiti: riga con icona tipo record, nome e specie/categoria, occhio per consultazione rapida, aggiunta/rimozione e ricerca. Nessun dato sensibile nello storage. Il runtime attuale accetta solo trainer/pokemon e massimo 12 riferimenti; estendere a documenti, luoghi, moduli e cataloghi secondo MC-06 e contratti proprietari, senza inventare endpoint o aggirare media protetti. Indisponibile esplicito, rimuovibile. Limite 12 da riesaminare separatamente; non autorizzato un aumento illimitato. Nessun pin sintetico preimpostato nel runtime.
- Tiri: in primo piano ultimo risultato privato con descrizione, facce dei dadi, successi/difficoltà/esito; Tiro libero e Storico aprono controlli completi di MasterFreeRoll già presenti. Mantenere formule, validazione, receipt/requestId, copia risultato, distinzione prova/chance/successi grezzi. Nessun effetto di gioco automatico, nessun nuovo RNG. Nessun tiro pubblico autorizzato da questa revisione.
- Appunti: textarea compatta, indicazione privati Master, Salva, Ricarica e stato bozza/conflitto. Preservare tutte le guardie esistenti e scope account/campagna; non smontare o perdere bozza quando si nasconde il widget. Nessuna nota privata nel browser.
- Personalizza: mostra/nascondi, frecce su/giù con label e disabled ai limiti, aggiunta/rimozione scorciatoie, ripristina disposizione; non cancellare preferiti o appunti. Riusare hook e validazione esistenti. Persistenza solo preferenze innocue, isolata per account/campagna. Verificare rimontaggio o reset al cambio scope.

## Classi precise
| Elemento | Definizione / componente |
|---|---|
| Shell e menu | MasterAdminModal, catalogo 10: silph-master-menu, silph-master-menu-gruppo (estrazioni candidate), voci esistenti |
| Griglia | grid items-start gap-3 xl:grid-cols-2 (runtime esistente); verificare larghezza effettiva del contenuto |
| Riquadro | silph-container min-w-0 space-y-3 |
| Header riquadro | silph-titolo-container; heading text-xs font-mono font-bold uppercase text-cyan-400 flex items-center gap-2; icon w-4 h-4 |
| Personalizza/Fine e azioni operative | silphMasterAction; icone Settings/ArrowUp/ArrowDown, dimensione compatta secondo silph-compact-action |
| Tempo | cella statistica catalogo 10, label text-[10px] text-slate-400 font-bold uppercase, valore text-lg font-extrabold mt-0.5; giorno cyan, fase da dati reali; griglia grid grid-cols-2 gap-2 font-mono |
| Scorciatoia | silph-tasto-menu + flex items-center gap-1 (icona w-3 h-3 shrink-0); wrapper flex flex-wrap gap-2 |
| Riga preferito | proposta locale flex min-w-0 items-center gap-2 border-b border-slate-800 py-1.5; icona w-4 h-4 shrink-0 text-cyan-400; nome text-sm text-slate-100 break-words; meta text-[10px] font-mono text-slate-400; pulsante Eye silphMasterAction con aria-label; wrapper min-w-0 flex-1 |
| Risultato tiro | font-mono text-xs; dadi flex flex-wrap gap-1; faccia rounded border px-2 py-1 font-bold; successi border-emerald-500/40 text-emerald-300, altri border-slate-700 text-slate-300 (runtime MasterPrivateWorkspace); fondo opzionale bg-emerald-950/40 o bg-slate-900 come mockup |
| Esito tiro | successo text-emerald-400, fallimento text-amber-300, critico text-rose-300; esito testuale obbligatorio; chance/raw non etichettati come prova ordinaria |
| Ricerca e textarea | masterField; textarea resize-y, rows=4 iniziali proposti, espandibile; font e focus esistenti; label e stati salvataggio |
| Configurazione | silph-container; header standard, righe flex flex-wrap items-center gap-2 text-xs, label flex flex-1 items-center gap-2; checkbox nativo, no nuova libreria |

Le classi silph-* candidate del catalogo 10 non sono necessariamente già nel runtime; riuso o estrazione condivisa, senza duplicare. Le utility complementari qui esplicitate sono dettagli tecnici coerenti con il mockup e da collaudare, non nuovo tema. Usare classi letterali, non interpolare palette Tailwind. Non aggiungere riquadri decorativi o KPI non operativi.

## Gate
Screenshot desktop/mobile con dati sintetici e stessa baseline, due colonne senza overflow, ordine/visibilità e ripristino, ricerca/apertura e indisponibilità preferiti, scorciatoie e ACL, refresh tempo/effetti, ultimo tiro/storico/receipt, salvataggio/conflitto appunti, cambio account/campagna/logout/bozza, archiviata read-only. Verificare focus e tastiera; nessuna duplicazione del clock o del tiro. Gate grafico 08 NOT_RUN in questa consegna. L'approvazione UI-03 non approva automaticamente le schede rapide UI-04. Nessuna modifica runtime, SQL, merge o deploy. Regia decide integrazione.
