# Console Admin — specifica funzionale e layout candidato v0.4
CAM-Q02/05/07–12/13/15–16/19–20. AGENTS.md e SILPH_UI_GUIDELINES.md letti al 94dfa4a. Console Admin è una vista dell'unica applicazione, distinta da Console Master, Battle Organizer e PokéLar giocatore; non una seconda app. Nessun redesign delle schermate esistenti, nessuna nuova grafica approvata. Proposta di navigazione compatta, da verificare con la regia R02.

## Accesso e selezione
Login mostra ingresso diretto nella campagna se una membership accessibile, selettore se più di una, stato senza campagne se zero. Admin ha ingresso amministrativo separato anche senza membership; eventuale accesso Master è esplicito e mostra nome campagna/ruolo. Nessun selettore necessario per la campagna unica salvo ritorno alla Console Admin. Non confondere ruolo piattaforma con ruolo attivo di gioco. Cambio campagna esplicito, ricarica bundle, avviso per modifiche non salvate; non reindirizzare scritture pendenti. Nessuna schermata nuova per i giocatori oltre necessità di login/contesto.

## Menu candidato
| Voce | Contenuto e azioni |
|---|---|
| Campagne | elenco nome/id/stato e conteggio Master/membership (metadati); crea nuova vuota, dettaglio amministrativo, nomina/revoca Master, archivia/riapri, eliminazione protetta. Niente anteprima di trama, PNG, clock, stock o documenti senza ruolo Master; nessun duplica campagna |
| Account | ricerca per nome/email, stato globale, ruolo piattaforma, memberships e ruoli (metadati), revoca/disabilita globale distinta da revoca locale; gestione primo/ultimo Admin protetta |
| Enciclopedie ufficiali | riuso editor esistenti per Pokémon, nature, mosse, abilità, strumenti e proprietà tecniche; scrittura Admin; nessun cambio di grafica/meccanica; import con anteprima e conflitti, no override Master |
| Copia modelli | sorgente e destinazione fra campagne dove Admin è anche Master attivo; solo strumenti custom, selettore ricerca, anteprima campi e dipendenze; nuovo slug/ID, conferma, nessuno stock/storico/permesso; nessun clone di Entità/Luoghi/ricette o campagna |
| Stato sistema | readiness schema, diagnostica e audit piattaforma non narrativo; nessuna esecuzione SQL/deploy dalla UI; metadati minimi |
Dashboard amministrativa essenziale (campagne/account/stato), non duplicare dashboard live Master. In Console Master la voce utenti diventa gestione giocatori della campagna, modelli locali separati da ufficiali in sola lettura. Tutti gli strumenti locali compaiono subito nell'Enciclopedia, ma la vista Distribuzione è un servizio fisico e non un elenco globale.

## Flussi critici
- Creazione: nome, eventuale Master da nominare esplicitamente; mostra stato pronto/non pronto, blocco server seconda campagna fino al gate. Non precompilare posizione, tempo, dati narrativi.
- Master multipli: tabella account, ruolo, stato, nomina solo Admin; permessi uguali. Master locale assegna PG anche già assegnato, indicare co-controllori chiaramente; revoca account locale non elimina scheda né altre assegnazioni.
- Eliminazione: azione secondaria separata, non scorciatoia; anteprima aggregata delle dipendenze, nome/ID di conferma, revisione, avviso irreversibile, stato e ricevuta. No segreti nel preview Admin. Se in uso, blocco/quiescenza prima del purge; failure non equivale a completamento. Archivia/riapri non cancellano dati. Dettagli tecnici backup/retention ancora gate.
- Copia: mostra esplicitamente origine/destinazione, solo custom inventario, ID nuovo, nessuna propagazione; risoluzione dipendenze non automatica. Se autorizzazioni cambiano o sorgente muta dopo preview, rifiuto e ricarica. Nessun pulsante copia ufficiale.
- Nessun pulsante per condividere scorte tra Distribuzioni; duplicazione interna Master dal dominio Entità copia quantità correnti H14/Q18, distinta dalla copia Admin di modello inventario.

## SILPH gate
Riutilizzare silph-container/silph-titolo-container, silph-tasto-menu e variante attiva; non usare pulsante PokéLar per navigazione Admin. DEX per densità strutturata, Status per schede compatte, Borsa/Transfer per conferme; silphTheme, SilphDialog/Header, selettori con ricerca già esistenti. Non introdurre nuovi colori o componenti senza equivalente verificato, nessun editor JSON generico PG. Stato loading/empty/error/403/409, focus e tastiera, desktop/mobile. Prima del runtime confronto con commit AI Studio 3d64c595685c7395dfc43054f5cea2b2e6c8044a e screenshot approvati; nessun collaudo grafico qui. UI non sostituisce ACL.
