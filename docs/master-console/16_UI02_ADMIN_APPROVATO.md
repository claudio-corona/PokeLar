# UI-02 — Console Admin: APPROVATO
Decisione esplicita dell'utente: «Approvo la revisione grafica 02 — Console Admin.» Approvazione dell'impostazione del mockup, non della resa runtime né di un rilascio. Riferimenti: UI-01, 08_SILPH_STYLE_GATE.md, 10_SILPH_CLASS_CATALOG.md/json, ../campaigns/CONSOLE_ADMIN.md. Audit della proposta: work/r00-r01 9712bee103a8f97101f5a62674a76fef9186fd04, PlatformCampaignConsole.tsx, PlatformAccountConsole.tsx, PlatformCatalogConsole.tsx, MasterAdminModal.tsx, MasterRecordFields.tsx. La shell CAM privata rimane un ambiente di collaudo, non il layout definitivo.

## Impostazione approvata
Console Admin distinta dalla Console Master e dal terminale giocatore, ma con la medesima identità grafica e struttura di navigazione della Console Master: header SILPH CORPORATION / Console Admin, ShieldCheck amber, chiusura standard; sidebar compatta a sinistra su desktop e scorrimento orizzontale su mobile. Non montare la Console Admin dentro la card login (UI-01). Nessuna nuova applicazione o tema.
Gruppo PIATTAFORMA: Campagne, Account, Copia modelli, Stato sistema. Gruppo ENCICLOPEDIE: Specie, Nature, Mosse, Abilità, Strumenti, Legenda mosse (ultime). Menu proposto approvato; mostrare soltanto funzionalità autorizzate/disponibili, non introdurre operazioni server mancanti per riempire il menu. Conservare permessi e ruolo piattaforma distinto dal ruolo Master.
- Campagne: riepilogo compatto dei conteggi amministrativi autorizzati, ricerca, Nuova campagna, elenco nome/stato/conteggi Master e membership realmente disponibili, azione Apri. I valori e PG nel mockup erano dimostrativi: non inferire numero di PG da membership. Desktop CompactTable; su mobile mantenere leggibilità/scroll secondo pattern esistente; card del mockup rappresentano il contenuto, non una seconda libreria. Apertura dettaglio/creazione con editor laterale o dialogo Silph appropriato, non tutti i form nello stesso pannello. Campagna attiva emerald, archiviata slate, deleting/errore secondo stato reale. Nomina/revoca, archivia/riapri, conferme e preview di cancellazione rispettano i gate CAM; nessuna eliminazione nuova abilitata dal mockup.
- Account: ricerca nome/email, inviti, stato globale, ruolo piattaforma, dettaglio e modifica con editor; niente accesso narrativo implicito. Distinguere disabilitazione globale e revoca membership.
- Enciclopedie ufficiali: voci individuali e riuso editor esistenti, ricerca e tabelle; non introdurre editor JSON generici come stile definitivo. Non duplicare cataloghi o modificare modelli locali di campagna.
- Copia modelli: origine e destinazione esplicite, selezione e preview autorizzate, conferma. Solo modelli strumenti custom nei limiti CAM; nessuna copia di scorte o campagna. Se non implementato, non simulare riuscita.
- Stato sistema: readiness, conteggi e audit amministrativi autorizzati; nessun controllo SQL/deploy dalla UI. Nessun dato narrativo.

## Classi precise e riuso (nessuna nuova famiglia)
Definizioni letterali da catalogo 10 e sorgente esistente; nomi silph-master-* sono estrazioni candidate, non classi runtime già presenti.
| Elemento | Componente / definizione |
|---|---|
| Header esterno | mantenere struttura Console Master; silphHeader; icona ShieldCheck w-5 h-5 text-amber-400; titolo font-display text-sm font-bold tracking-wide text-slate-100; chiusura silphClose |
| Menu | silph-master-menu: flex shrink-0 gap-2 overflow-auto border-b border-slate-800 bg-slate-950 p-2 md:w-48 md:flex-col md:border-b-0 md:border-r md:p-3 |
| Gruppo | silph-master-menu-gruppo: hidden items-center gap-1 px-2 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-slate-400 md:flex |
| Voce | shrink-0 rounded-lg border px-3 py-1.5 text-left text-sm; attiva border-cyan-500/50 bg-cyan-950 text-cyan-100; normale border-transparent text-slate-300 hover:bg-slate-800 |
| Pannello informativo | silph-container |
| Titolo pannello | silph-titolo-container con heading text-xs font-mono font-bold uppercase text-cyan-400 flex items-center gap-2; icona w-4 h-4 |
| Riepilogo numerico | cella statistica catalogo 10, label text-[10px] text-slate-400 font-bold uppercase, valore text-lg font-extrabold text-slate-100 mt-0.5; griglia locale responsive |
| Ricerca/campo | masterField: mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none |
| Tabelle | CompactTable: wrapper max-h-[72vh] overflow-auto rounded-xl border border-slate-800; table w-full text-left text-sm; thead sticky top-0 bg-slate-950 text-xs font-semibold text-slate-400; th px-3 py-2; tbody divide-y divide-slate-800 bg-slate-900/70 |
| Gruppo campi | FieldGroup: min-w-0 space-y-2 rounded-2xl border border-slate-800 bg-slate-950/70 p-3; legend px-2 text-sm font-semibold text-cyan-200 |
| Azione riga / Nuova campagna / Apri | silphMasterAction (alias silphCompactAction); non usare pulsante grande per azione tabella |
| Editor | RecordPanel: flex h-full w-full max-w-4xl flex-col border-l border-cyan-500/40 bg-slate-900 shadow-2xl; riusare o estrarre senza cambiare consumer |
| Conferma/annulla | SilphDialog / SilphDialogHeader, silphAction / silphSecondary secondo ruolo; conferma operazione pericolosa con avviso testuale e stato reale |

Conservare font, classi condivise, focus e stati disabled/busy/empty/error. Non modificare editor Master o player per adattare Admin. Le classi complementari e la disposizione responsive sono dettagli di integrazione da collaudare, non approvazione di un nuovo stile. Non pubblicare dati riservati in screenshot. 

## Gate
Prima/dopo desktop/mobile, verifica sidebar e sezioni, ricerca e tabelle, creazione vuota con conferma, selezione account/Master, ruoli e lifecycle, archiviata/zero accessi, errori 403/409, conferme e ritorno al selettore UI-01. Cataloghi e Copia modelli solo capacità autorizzate. Nessuna seconda dashboard live, nessuna duplicazione logica. Confrontare con Console Master e catalogo classi; regressione degli editor condivisi. Verifica visiva runtime NOT_RUN in questa consegna. L'ordine di integrazione resta della regia. Nessun codice applicativo, SQL, merge o deploy modificato.
