# Interfaccia Silph del PokéLar

Per ogni modifica all’interfaccia, leggi e applica [SILPH_UI_GUIDELINES.md](SILPH_UI_GUIDELINES.md). Il DEX è il riferimento principale per la presentazione strutturata e le autorizzazioni, lo Status Allenatore per densità, attributi, Skill e vitali, la Borsa per pulsanti operativi e trasferimenti. Gli screenshot approvati dall’utente sono riferimenti visivi di accettazione.

Prima di introdurre un componente, verificane l’equivalente nelle schermate approvate e nel tema condiviso. Riutilizzalo o estrailo mantenendo l’aspetto originale. Conserva l’identità e i colori specifici di ciascun modulo e categoria. Proteggi le viste approvate durante l’integrazione delle nuove funzionalità.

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
