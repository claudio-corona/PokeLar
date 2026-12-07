# Moduli — decisioni funzionali finali M1–M8
7 dicembre 2026. Approvazione esplicita del committente nella chat Codex: Moduli 2. Snapshot di partenza aca28eb765266b4014dd43681bf781efc04139ca. Questa nota prevale sulle formulazioni anteriori incompatibili del dossier Moduli e sui precedenti rapporti storici; segnalare il delta alla regia, proprietaria di coordinamento/roadmap. Nessuna autorizzazione a modificare runtime, SQL, main, workflow o deploy.

| ID | Decisione approvata | Vincoli da conservare |
|---|---|---|
| M1 | ACCESS iniziale LV1, modificabile dal Master | Permanente fuori slot, 1–3; preservare livelli già impostati. |
| M2 | No disattivazione scarica: minimo 1% ogni 8 ore | Rate scelto dal Master in Campagna; nessun default numerico approvato, nessun clock parallelo. |
| M3 | Verde normale, giallo al 30%, rosso al 15% | Verde 31–100, giallo 16–30, rosso 1–15; zero spento. |
| M4 | A zero annullare operazione in corso | Niente ripresa automatica; esiti già confermati conservati. |
| M5 | CAMERA salva immagini autorizzate in ARCHIVE | Persistenza reale, ACL, riuso media/archivio; niente foto inventate. |
| M6 | DEX autorizzato per tutto il combattimento | Grant specifico per Pokémon, allenatore e incontro; non scade al cambio round, non trasferibile ad altro bersaglio. |
| M7 | Risposta della soglia configurata più alta raggiunta | Filtri scope/ACL, difficoltà distinta, nessun dato segreto su fallimento. |
| M8 | Lascia tutte le risposte attuali | Standard e personalizzate intatte; nessun seed da risposte-neutre.json, nessuna riscrittura default. |

## Raccordi tecnici (non nuove regole di gioco)
- R04.1: rate intero 1..100 secondo modello percentuale esistente; scelta iniziale Master, comportamento prima della configurazione da definire in regia. Delta signed multi-PG Campagna, saturazione carica 0..100, receipt e transazione condivisa. M4: annullamento server dei tentativi dipendenti dal dispositivo non conclusi, race con conferma da serializzare. Costi già sostenuti, componenti riservati, UT e log seguono il dominio proprietario; non inventare refund. Schede/azioni indipendenti restano utilizzabili. Nessuna revoca ACL dovuta allo spegnimento.
- R01/R04: DEX non si azzera a fine round; termina con l'incontro o revoca pertinente, con rivalidazione bersaglio attivo, hardware acceso, slot, policy e identità. Conservare costi e modalità esistenti; non equivale a rendere gratuite azioni che non lo erano. Ritiro/rientro e cambio forma da gestire in R01 senza trasferire il grant ad altra identità.
- R03/R04: CAMERA usa solo immagini effettive autorizzate, salva riferimento persistente ARCHIVE con ACL e idempotenza. Mai fare una falsa conferma di salvataggio; nessun nuovo archivio parallelo. M8 prevale su proposta MOD-02 di sostituzione dei testi; mantenere distinti titoli neutri già approvati, visuali dimostrative non alimentate e risposte configurate. M7 seleziona tier autorizzato massimo <= successi in caso di esito riuscito; su fallimento solo risposta di fallimento sicura, non grant.
- Quattro sinergie esistenti preservate; nuove sinergie rinviate. Nessun ampliamento di scope.

## Collaudo e handoff
Aggiornati scenari BA01–19, AC01–10, MI-05/31/46 e MI-52–54, MR10. Tutti scenari integrati pianificati, non eseguiti; i prototipi isolati precedenti non provano annullamento, grant persistente tra round, CAMERA o writer/migrazioni. I precedenti helper puri già rifiutano rate 0 e selezionano tier massimo autorizzato, non richiedono modifica per queste due regole. La regia mantiene ordine R00–R06 e gate DB/API/UI. Decisioni funzionali M1–M8 chiuse; dettagli di integrazione, test e approvazione release restano aperti.
