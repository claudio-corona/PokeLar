# Contenitori — integrazione Luoghi / Entità

Decisione approvata dall'utente: contenitori con oggetti reali, gestibili da Entità e dal POI, contenuto separato dal bottino a terra. Riutilizzare location_loot e il POI primario (nessun inventario parallelo). Le istanze non collocate devono essere collocate prima di aggiungere oggetti. Modelli e duplicazioni non copiano contenuti specifici. Un POI associato a un contenitore interpreta il suo loot come contenuto; la proiezione server esclude i contenuti se access=locked o integrity=destroyed. Il prelievo usa la richiesta E18 e la conferma Master, con rivalutazione al momento dell'approvazione. Quantità intera della voce nella prima versione. Le consegne restano nello storico esistente. Per scollegare/spostare/eliminare un contenitore con contenuto disponibile, spostare esplicitamente gli oggetti prima. Nessuna migrazione.

## Sviluppi potenziali (non implementati, da progettare)
- Prelievo parziale e multiplo, con gestione atomica delle quantità e storico.
- Nascondigli e rivelazione tramite SCAN.
- Documenti cartacei acquisibili tramite ARCHIVE.
- Chiavi fisiche, requisiti e accessi personali.
- Deposito condiviso del party, deposito facoltativo e restituzione.
- Contenitori refrigerati e interazioni REPAIR, eventuali conseguenze sui campioni.
- Eventuale configurazione della visibilità a contenitore bloccato; mantenere segretezza come default.
- Eventuale policy di prelievo libero: richiede esplicita revisione della decisione E18 (approvazione Master sempre).
