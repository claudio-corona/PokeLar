# Luoghi × Entità — Distribuzione (H1–H3)

> **Aggiornamento H4–H16:** [decisioni definitive e delta v0.2](DISTRIBUZIONE_H4_H16.md). Le nuove risposte prevalgono su limiti, rifornimento, operazioni e altre proposte anteriori incompatibili. Il codice v0.1 resta riferimento storico, non implementazione completa delle nuove regole.

> 7 dicembre 2026. Addendum funzionale approvato nella chat Luoghi. Estende le decisioni A1–F20 e G1–G4; non modifica il runtime, non autorizza SQL o deploy.
> Raccordo da consolidare dalla regia con Entità, Inventario, Moduli e Console Master. Baseline audit runtime: 3d1639b76ff0a2d1e677357e7620b6295a6f3456.

## 1. Decisioni approvate

| ID | Decisione |
|---|---|
| H1 | Aggiungere **Distribuzione** come sesta categoria di Entità, oltre alle cinque categorie esistenti. Riusare il modello/istanza e un unico sistema per mense, magazzini e possibili altri punti di distribuzione. |
| H2 | Mensa e magazzino sono accessibili al PG soltanto quando è fisicamente nel luogo corretto. L'Enciclopedia Strumenti resta consultabile indipendentemente da tale presenza. |
| H3 | Il Master decide per ogni istanza di Distribuzione se lasciare libero il prelievo o richiedere autorizzazione esplicita. Non dedurre il permesso dalla sola presenza, dal movimento libero o dalla conoscenza del luogo. |

H1 è un'estensione esplicita della baseline Entità v0.4, che elencava cinque categorie; non autorizza categorie arbitrarie. H3 introduce un'eccezione circoscritta al **servizio di distribuzione**, non al loot esplorativo E18/AS-01. Foraging AS-02 resta attività secondaria con le sue regole. Non modificare la regola ENT-Q06 sulle conseguenze di prove/minigiochi e nuovi sblocchi: il prelievo ordinario da un servizio già autorizzato è un'operazione distinta.

## 2. Modello funzionale

- Luogo: stanza o ambiente fisico. POI: punto di accesso visibile/autorizzato. Entità Distribuzione: servizio con disponibilità e configurazione indipendenti, collegato al POI canonico; un modello riutilizzabile per Mensa/Magazzino.
- Due istanze dello stesso modello possono avere scorte e policy diverse. Non creare un secondo luogo, catalogo articoli, inventario del PG o motore generico di ricompense.
- Il Master può cambiare la policy libero/su richiesta durante la sessione. In modalità libera, un prelievo valido può essere applicato senza una seconda approvazione; in modalità su richiesta non si trasferiscono oggetti fino all'approvazione. La presenza è necessaria in entrambe.
- Enciclopedia: consultazione neutra del catalogo, senza offrire scorte, dettagli riservati o un percorso di prelievo remoto. E18 per raccolta esplorativa, anche quando il PG è nello stesso luogo di un servizio con prelievo libero.
- Esempi di modelli futuri (non nuovi requisiti obbligatori): negozio, distributore automatico, farmacia, deposito condiviso.

## 3. Riuso e proposta tecnica

Le tabelle legacy `warehouse_items` e `mensa_items` esistono in `database/schema.sql`: entrambe collegano facoltativamente `items.id` e hanno quantità, disponibilità e prezzi; il magazzino ha `max_limit_per_trainer`, la mensa `daily_limit` e stock nullable. Riusare catalogo, effetti, prelievo/deposito, transazioni e UI di `SilphDatasheetModal.tsx` / `AddToBagConfirmModal.tsx` dove compatibili, previa verifica runtime. Non interpretare automaticamente il prezzo testuale, NULL stock o limiti legacy senza preflight.

Proposta, da coordinare (non DDL approvato):
- Associare le scorte a un'istanza canonica di Distribuzione; ogni articolo referenzia il catalogo esistente. Conservare ID, quantità, limiti, configurazioni e storico esistente; non reinizializzare le scorte alla migrazione o alla duplicazione senza una policy esplicita. Evitare due sorgenti di stock attive.
- Riassociare i due servizi legacy a istanze distinte collocate dal Master, senza inventare luogo/POI o rendere accessibile da remoto una struttura non ancora configurata.
- Verificare presenza nella stanza più specifica (location_id canonico, come E16/G3), ACL, disponibilità, policy e quantità sul server. L'interfaccia non è un controllo di sicurezza. Le vecchie rotte di prelievo/deposito non devono aggirare H2/H3 dopo il cutover.
- Inviare richiesta alla coda/regia esistente quando necessaria; nessuna scorta o borsa modificata prima della decisione. Rivalidare stato corrente e policy; nessuna approvazione automatica delle richieste vecchie al cambio di modalità. Non attendere Master con lock attivi. Applicazione atomica e idempotente tramite Inventario; evitare decrementi doppi, quantità negative e sync obsoleta. Non fissare nuovo ordine di lock prima del preflight INT-05/CF-INT-03.
- Default prudenziale proposto: approvazione richiesta per nuove istanze e per legacy non configurato, senza modificare silenziosamente la policy effettiva prima del cutover concordato.
- Prelievo/deposito/acquisto/vendita, limiti per articolo, prezzi, quantità finite/illimitate sono capacità candidate configurabili, da verificare rispetto ai flussi già esistenti. H3 approva espressamente la policy di prelievo; non estende automaticamente le altre operazioni, né introduce nuove regole di valuta, rifornimento, giorni, consumo o UT.
- Disponibilità operativa/accesso Entità, livello ACCESS e batteria del dispositivo seguono i contratti Moduli/Entità/Console già approvati: non introdurre eccezioni implicite o requisiti di modulo aggiuntivi.

## 4. Dipendenze e criteri di verifica

R03 Luoghi fornisce presenza e POI; R04 Entità/Moduli fornisce categoria, istanza e interazione; Inventario fornisce assegnazione e persistenza delle scorte; Console Master usa i propri flussi e coda, non una seconda dashboard. La sequenza definitiva e l'eventuale separazione di una sottofase spettano alla regia. I contratti D04/D07/D09, INT-04/05/06/11 e migrazione delle due tabelle sono ancora aperti. R05 Foraging non viene modificato.

Scenari di accettazione (pianificati, non eseguiti):
1. Stessa stanza, istanza disponibile, stock sufficiente, prelievo libero: una sola assegnazione e un solo decremento.
2. Stessa stanza, modalità su richiesta: pending, nessuna mutazione; approvazione valida atomica, rifiuto invariato.
3. PG altrove o in altro sottoluogo sulla stessa mappa: rifiuto, anche da route legacy e da mappa MAP consultata.
4. PG consulta Enciclopedia da remoto: nessuna azione remota e nessun dato riservato del servizio.
5. Due istanze con stesso articolo: scorte e policy indipendenti; unico item di catalogo.
6. Due PG contendono l'ultimo articolo: nessuna quantità negativa o doppia assegnazione; retry identico non ripete effetto.
7. Master modifica la policy, chiude il servizio o PG si allontana mentre una richiesta è pendente: rivalidare, non applicare automaticamente.
8. Loot esplorativo adiacente a un servizio libero: E18 resta obbligatoria. Foraging resta AS-02.
9. Cutover legacy ripetibile: preservare quantità, limiti, collegamenti e storico; niente duplicazioni o prelievo remoto.
10. Operazioni di deposito/consumo/vendita già supportate: nessuna regressione o bypass; semantica da concordare prima dell'abilitazione.

## 5. Handoff

Le tre decisioni funzionali sono approvate. Questo addendum è il solo nuovo documento della chat Luoghi; la regia consoliderà H1–H3 in DECISIONS.md, MASTER_ROADMAP.md e nel dossier Entità, senza sovrascrivere il lavoro altrui. Nessun prototipo v0.4 è stato modificato: non implementa ancora Distribuzione. Nessun test nuovo eseguito, nessuna migrazione o patch runtime.
