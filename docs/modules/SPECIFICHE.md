# Specifica funzionale minima (proposta per review)
La direzione ridotta è approvata; i dettagli seguenti sono proposte da allineare a Luoghi/Entità e alla regia. Non è un prompt né uno schema definitivo. Per decisioni approvate prevalgono [DECISIONI_FINALI_M1_M8.md](DECISIONI_FINALI_M1_M8.md) e i dossier aggiornati.

## MVP: una sola entità, una sola fonte dello stato
Luoghi definisce presenza, accessibilità, POI, visibilità/proiezioni; Entità definisce oggetto fisico, stato, alimentazione, danno, operatività, azioni, accesso alla porta o terminale. Moduli usa queste informazioni e fornisce capacità/risposte/prove, non un duplicato dello stato. Non serve posizione metrica né simulazione di linea di vista. Nessuna nuova tabella entità, nessuna FK inventata prima del contratto definitivo.

| Tipo concettuale | Interazione primaria proposta | Facoltativa, solo configurata |
|---|---|---|
| Porta/varco | ACCESS per credenziali riconosciute | NERO per protezione compatibile; REPAIR per guasto reale; TRACE per indizio |
| Terminale | ACCESS per accesso autorizzato | NERO per protezione compatibile; REPAIR/TRACE se previsti |
| Macchinario | REPAIR per diagnosi e, se prevista, azione | ACCESS/SCAN/TRACE solo se servono |
| Contenitore | Interazione ordinaria Entità/Inventario | ACCESS per chiusura compatibile; SCAN/TRACE solo se previsti |
| Altro (include reperti) | SCAN su reperti con informazione predisposta; altrimenti nessuna interazione modulo obbligatoria | TRACE per indizio predisposto; altre azioni solo se configurate |
Le cinque categorie sono quelle approvate in Entità v0.2. Non introdurre un nuovo enum in Moduli. La tabella descrive esempi di utilizzo: non attiva azioni automaticamente per categoria; il Master configura esplicitamente le azioni pertinenti. RADAR escluso dalla prima integrazione di entità; MAP/SONAR/CAMERA dipendono da Luoghi, DEX/MED da soggetti biologici e schede esistenti. Sinergie nuove, livelli nuovi, motore fisico, portate metriche, automazioni di movimento e nuove schede fuori scope.

## Allineamento alle decisioni già pubblicate dalle altre chat
Riferimenti: ../entities/ENTITA.md (A1–A9 e ENT-Q01–Q06), ../entities/FUNZIONI_ENTITA.md (ENT-F10–F16, ENT-D02/D04/D07/D09), ../entities/INTEGRAZIONE.md, ../luoghi/DECISIONI.md (D14, E16–E18, F19) e ../luoghi/INTEGRAZIONI.md, letti al commit 6ffbbe08636fc88c00d1634e931ab02c4dd204d9 del branch comune.
- E16: accesso a distanza del PokéLar al terminale soltanto nella stessa stanza fisica più specifica, nessuna distanza in metri; requisiti e permessi rimangono validi.
- E17: un proprio Pokémon presente può essere soggetto di un'interazione fisica, non trasmette automaticamente informazioni e non aggira E16. Capacità ed esito competono a Master/Entità.
- E18: qualsiasi raccolta richiede approvazione esplicita Master, anche se visibile e accessibile. Nessuna assegnazione automatica tramite il risultato di un modulo.
- D14: sospendere le azioni esplorative dei partecipanti al combattimento; gli altri PG continuano.
- F19: MAP installato permette consultazione delle planimetrie precedenti conosciute/autorizzate, senza presenze remote live; Luoghi mostra la pianta corrente. Non usare ARCHIVE al suo posto.
- Entità prevede risoluzione semplice, prova esistente oppure minigioco. ENT-Q04–Q06 approvate: semplice/prova/minigioco alternativi, limite tentativi configurabile, Master applica conseguenze.

## Interfaccia minima
Console Master Entità: nome, tipo/stato già previsti; riusare le azioni compatibili. Un controllo opzionale per modulo/azione e risposta specifica quando necessaria. Nessun referto obbligatorio per ogni modulo; nessun duplicato di guasto o di descrizione. Una porta normale può avere solo ACCESS. Un terminale senza indizi non presenta TRACE. Una macchina integra non deve presentare un guasto fittizio. Master configura una volta la scena.
Giocatore: dal luogo o da una schermata modulo esistente, seleziona un bersaglio effettivamente accessibile e l'azione consentita. Entrambi i punti di ingresso devono richiamare la stessa operazione. Nessuna lista di entità nascoste o capacità segrete. Mantenere grafica SILPH e UI approvata. Se non c'è bersaglio contestuale, conservare l'uso generico/narrativo esistente senza modifiche al mondo.

## Contratto minimo da concordare (semantico, non nomi obbligatori)
Input server: identità autenticata (trainer ricavato da sessione), ID entità, ID azione o modulo, eventuale requestId e riferimento alla prova valida; eventuale versione stato dove supportata. Lato client non inviare come autorità lo stato, la compatibilità, i successi o i permessi.
Dal dominio Luoghi: contesto corrente e accessibilità della specifica entità, autorizzazioni/discovery, non l'intero luogo Master.
Dal dominio Entità: ID stabile e proiezione permessa di nome/tipo/stato, azioni effettivamente abilitate, informazioni/risposte predisposte, policy di risoluzione e aggiornamento stato. Il terminale referenzia i documenti o cartella autorizzata, con controllo per singolo documento; non duplicare archivio. Per indizi, testo associato all'azione, nessun catalogo forense obbligatorio.
Dal dominio Moduli: capacità effettivamente utilizzabili (slot 1–3 per installabili, NERO/ROCKET canonico, ACCESS preinstallato e credenziali riconosciute), risposta generica e esito verificato.
Output al giocatore: identificativo operazione/bersaglio autorizzato, stato esito, testo neutro, informazioni sbloccate effettivamente, eventuale risultato azione. Non inviare raw entity/config JSON o note Master. Nessuna informazione non rivelata nei payload di errore. Risposte specifiche e generiche non devono rivelare in anticipo gli esiti.
Non creare endpoint o tabelle paralleli prima di confrontare le API Entità. Riutilizzare i validatori di sessione, proprietà, archiviazione e le funzioni esistenti. Se richiesto un ledger, discutere se il sistema Entità conserva già l'interazione; collegare lo storico con ID stabile, non duplicare. Nessuna mutazione da un tiro generico.

## Azioni
- ACCESS: verificare credenziali e regola dell'entità; apertura/consultazione solo se autorizzata. Non hacking, non costo slot, nessuna prova inutile.
- REPAIR: diagnosi espone esclusivamente stato/dettagli configurati e conoscibili; non ripara per il solo fatto di aver ottenuto successi. L'azione di riparazione (se prevista) usa il contratto Entità, condizioni/materiali esistenti, eventuale prova e risoluzione Master. Non aggiungere crafting, consumo o bypass elettrici autonomi.
- SCAN: analizza un elemento configurato; niente sostanza/temperatura o anomalie inventate. Risposte neutrali e dati specifici solo se acquisibili.
- TRACE: presenza di indizi esplicitamente configurati, non assume tracce su ogni oggetto e non inventa il passato. Se un'analisi è legittimamente possibile ma inconcludente, non confondere assenza certa con mancata rilevazione.
- NERO: accesso riservato solo a chi ha modulo autorizzato, installato secondo contratto. Bypass di porta/terminale configurato, non sblocco universale. Conservare eccezioni di campagna come configurazioni private, mai codificate qui o riconoscibili per testo libero. Archiviare documenti tramite le assegnazioni esistenti; non esporre altri documenti o note. Correggere MOD-06.

## Risposte per successo (esempi proposti, non seed SQL)
Le soglie sono testi riutilizzabili, non un diritto automatico a un dettaglio. Difficoltà e successo vanno distinti; nessun bonus automatico, nessun nuovo livello. Usare il tiro esistente quando narrativamente utile e verificabile; per mutare stato il server o il Master deve validare l'esito. Non imporre una nuova coda per ogni utilizzo. Dati ignoti restano ignoti, anche con 4+; un nuovo fallimento non cancella conoscenze precedenti. Un tiro vecchio su A non si trasferisce a B. I dettagli possono essere resi progressivi se il contratto già lo consente; testo singolo predisposto o risultato Master basta per MVP.
| Successi | REPAIR | SCAN | TRACE |
|---|---|---|---|
| 0 | Diagnosi inconcludente. | Analisi inconcludente. | Evidenze insufficienti. |
| 1 | Controllo preliminare completato. | Acquisizione preliminare completata. | Ispezione preliminare completata. |
| 2 | Valutazione di base disponibile. | Profilo analitico di base disponibile. | Caratterizzazione di base disponibile. |
| 3 | Diagnosi approfondita disponibile. | Analisi approfondita disponibile. | Correlazione delle evidenze disponibile. |
| 4+ | Rapporto consolidato entro i dati disponibili. | Rapporto consolidato entro i dati disponibili. | Interpretazione consolidata entro le evidenze disponibili. |
I dati da associare, solo se esistenti: REPAIR stato/guasto/intervento; SCAN proprietà/risultato; TRACE indizio/interpretazione. Non richiedere campi multipli per forza. ACCESS/NERO mostrano esito effettivo dell'azione (consentito/negato/indeterminato), non un testo di successo fittizio. Non sovrascrivere i template già configurati.

## Concorrenza, sicurezza e dipendenze
Rivalidare stato, presenza e hardware prima dell'effetto. Richiesta ripetuta non deve duplicare apertura, copia o consumo. Risultato storico immutabile; nuovo stato del macchinario non riscrive il referto. Nessun lock mentre si attende il Master. Ordine dei lock da definire con la regia CF-INT-03 e i consumer esistenti; non imporre ordine nuovo. Per attività che toccano inventario/tempo/lotta seguire CF-INT-02/03/04: niente avanzamento clock autonomo, niente duplicazione stock, niente conflitto con battaglie.
CF-INT-05: bonus MED/REPAIR +2 e SCAN +1 opzionale nel ricettario, SCAN +2 e MAP/MED +1 in Foraging sono proposte specifiche da confermare nel dominio Crafting/Foraging; non diventano bonus globali né cumulativi. Moduli fornisce soltanto disponibilità server e policy autorizzata. Nessuna attività produttiva se non prevista dal dominio proprietario.

## Questioni aperte / gate prima di implementare
1. Tipi e cinque interazioni sono già approvati in Entità v0.2; resta da definire il contratto tecnico POI/identità fisica, configurazione azioni, proiezioni e API dei bersagli accessibili.
2. Dove sono configurati credenziali, stato porta, documenti del terminale, eccezioni e indizi? Quale API risolve l'azione e registra receipt/storico?
3. Quali azioni necessitano tiro, formula/difficoltà e intervento Master? Riusare il motore comune, nessun valore nuovo presunto.
4. Quali risultati devono persistere oltre la sessione/slot? Riusare ARCHIVE o storico Entità se già sufficienti.
5. Serve davvero migrazione per collegare storico al target, oppure ID operazione Entità basta? Preflight su schema attuale; nessun SQL predisposto.
6. Slot NERO obbligatorio per uso operativo già approvato; resta transizione tecnica legacy.
7. M8: preservare integralmente risposte standard e personalizzate; niente sostituzione template. M7: selezione soglia più alta raggiunta, dopo filtro ACL; nessun bypass di difficoltà. Separare visuali dimostrative dalle risposte.
8. Test con la struttura finale di Luoghi/Entità e con lo storico, autorizzazioni e transazioni. Ordine finale dalla regia.
