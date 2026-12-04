# Interfaccia Silph del PokéLar

Per ogni modifica all’interfaccia, leggi e applica [SILPH_UI_GUIDELINES.md](SILPH_UI_GUIDELINES.md). Il DEX è il riferimento principale per la presentazione strutturata e le autorizzazioni, lo Status Allenatore per densità, attributi, Skill e vitali, la Borsa per pulsanti operativi e trasferimenti. Gli screenshot approvati dall’utente sono riferimenti visivi di accettazione.

Prima di introdurre un componente, verificane l’equivalente nelle schermate approvate e nel tema condiviso. Riutilizzalo o estrailo mantenendo l’aspetto originale. Conserva l’identità e i colori specifici di ciascun modulo e categoria. Proteggi le viste approvate durante l’integrazione delle nuove funzionalità.

Console Master, PokéLar dei giocatori e Battle Organizer sono ambienti distinti. Una modifica richiesta per uno di essi si applica agli altri soltanto se l’utente lo ha autorizzato. Chiedi approvazione prima di estendere una modifica grafica a più ambienti.

Mantieni i layout già approvati quando aggiungi funzionalità. Prima di cambiare uno stile o un componente condiviso, individua tutte le viste che lo usano e verificane l’aspetto. Mantieni distinti azioni principali, secondarie e compatte, chiusure, navigazione, celle statistiche interattive, selettori e schede. Evita riclassificazioni automatiche dei pulsanti e modifiche di font, spaziature, bordi o colori estranee alla richiesta.

Privilegia informazioni utili e dettagli accessibili al bisogno. Evita righe ridondanti, intestazioni superflue e spazi vuoti. Prima di pubblicare una modifica grafica, apri le viste interessate in un browser su desktop e mobile e confrontale con i riferimenti approvati. Conserva screenshot prima e dopo quando richiesti.

Usa `silph-container` per i contenitori informativi standard e `silph-titolo-container` per le loro intestazioni. Usa `silph-tasto-menu` per i pulsanti dei menu e delle barre di navigazione interne e aggiungi `silph-tasto-menu-attivo` alla scheda selezionata. Usa `silph-tasto-pokelar` per i pulsanti della barra superiore del dispositivo. Ogni classe ha un ruolo specifico. Sceglila in base alla funzione del controllo e conserva la grafica specifica già approvata. Scegli la griglia Tailwind in base al contenuto e alla disposizione responsive richiesta.

1. Usa come riferimento grafico obbligatorio il frontend originale di AI Studio nel commit `3d64c595685c7395dfc43054f5cea2b2e6c8044a`. Se una schermata differisce dal riferimento visivo disponibile, verifica lo storico Git prima di intervenire.
2. Quando basta adattare il backend, conserva il componente originale e collegalo alle API PHP e a MariaDB.
3. Mantieni JSX, classi CSS e Tailwind, icone, spaziature, proporzioni, layout, animazioni, navigazione e interazioni originali quando possibile.
4. Riutilizza i componenti grafici Silph esistenti. Ricava le varianti condivise dal codice originale.
5. Mantieni la struttura delle interfacce immersive, inclusi i controlli grafici caratteristici di ogni modulo.
6. Preserva le funzionalità visive, interattive e applicative esistenti durante ogni ripristino.
7. Usa controlli specifici per le schermate dei giocatori. Gli editor JSON generici sono esclusi da queste schermate.
8. Integra le nuove funzionalità, Battle Organizer compreso, nell’interfaccia originale. Per la Console Master usa la stessa identità Silph, schede compatte, controlli rapidi e selettori con ricerca.
9. Tratta le modifiche a PHP e MariaDB indipendentemente dalla presentazione. Mantieni le API e il database attuali.
10. Ottieni l’approvazione dell’utente prima di avviare qualsiasi riprogettazione sostanziale. Verifica visivamente ogni recupero alla stessa risoluzione del riferimento, incluse le interazioni.
