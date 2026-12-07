# PokéLar — Luoghi: precisazioni operative G1–G4

> 7 dicembre 2026. Addendum a DECISIONI.md (A1–F20) e LUOGHI v1.2. L'OK del committente alla prosecuzione dopo la richiesta di conferma G1–G4 è recepito come approvazione di tutte e quattro le proposte. Nessuna autorizzazione a eseguire SQL o modificare runtime. Le soluzioni tecniche sono candidate.

| ID | Regola funzionale | Impatto |
|---|---|---|
| G1 | L'oscuramento esplicito live del Master prevale sulla scoperta automatica. Un PG che rientra in una stanza oscurata non la rivela fino a revoca Master. | B7/B9; separare default iniziale da veto esplicito persistente. |
| G2 | Un comando di visibilità esplicitamente rivolto a tutto il party sostituisce le impostazioni individuali del bersaglio. Non cancella la memoria delle identità già conosciute né i mascheramenti espliciti. | B8; ACL, UI Master e proiezioni. A1 movimento invariato. |
| G3 | Due stanze diverse, anche nello stesso edificio e sulla stessa planimetria, sono luoghi diversi. Nuovi ordini/richiamo a un Pokémon in altra stanza richiedono approvazione Master. Un Pokémon già in follow segue senza nuova richiesta. | C11; soggetto e proprietario confrontati per location_id, non soltanto map_id. |
| G4 | Un Pokémon rimasto fuori dopo il combattimento riprende il comportamento precedente follow/stay se ancora plausibile; altrimenti stay, con regia Master. Nessun teletrasporto o follow indiscriminato. | D15; stato di battaglia resta proprietà del dominio Combattimenti. Gli esiti KO/cattura/fuga/richiamo prevalgono. |

## Dettagli tecnici candidati

- G1: colonne `discovery_blocked` su luogo e area, override nullable nell'ACL del singolo PG. Non introdurre nuove tabelle. Default iniziale nascosto non è veto live. Il renderer/proiettore deve applicare il veto effettivo anche dopo cambi nell'editor; un'area non può rivelare la stanza o i pixel bloccati per effetto di una ACL concorrente. Calcolare la policy completa di stanza/area, sovrapposizioni e pubblicazione prima di salvare B9 o redigere. Nessuna auto-rivelazione su richiesta pendente, consultazione MAP o presenza Pokémon. Entrata autorizzata non equivale a rendere tutto accessibile.
- G2: aggiornare default, resettare override visibilità del bersaglio, conservare righe con `identity_known`/`identity_masked`. Identificazione esplicita per il party materializza conoscenza per i PG destinatari; mascheramento ancora attivo prevale sul nome effettivo. Comando sconosciuto non cancella la memoria; per anonimizzare un'identità già nota usare il mascheramento esplicito.
- G3: la verifica remota resta server-side. Non introdurre gittate o collisioni; nessun bypass di blocco A2. Se il Pokémon si trova su altra mappa, il comando goto non attraversa arbitrariamente mappe: Master può collocarlo esplicitamente.
- G4: usare un comportamento pre-battaglia acquisito da una fonte concordata con Combattimenti. Non aggiungere un secondo stato di battaglia o assumere che `inArena` sia una posizione. Se follow non è plausibile, non muovere il Pokémon, impostare stay quando coerente con esito; il Master può intervenire.

Rimangono i gate tecnici D01/D04/D05/D06/D07/D08/D09/D10. Queste quattro regole non fissano DDL, API, ordine lock o interfacce tra domini. Il documento può essere importato da solo sotto docs/luoghi/ senza sovrascrivere il registro precedente; la regia consolidarà il registro canonico.
