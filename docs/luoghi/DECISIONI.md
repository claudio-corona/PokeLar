# PokéLar — Luoghi: decisioni funzionali approvate

> 6 dicembre 2026 | Registro delle 20 decisioni confermate dall'utente nella chat Luoghi. Prevale sulle proposte anteriori. Non autorizza push, migrazioni o deploy.

| ID | Esito | Regola definitiva |
|---|---|---|
| A1 | Approvato | Un comando per tutto il party sovrascrive le modalità individuali; il Master può poi modificare il singolo PG. |
| A2 | Approvato | Le tre modalità del PG si applicano a tutti e cinque i comandi Pokémon. In bloccato nessun ordine PG; in su richiesta approvazione Master; Master può intervenire. |
| A3 | Approvato | Annullare richieste obsolete; mai applicarle automaticamente dopo lo sblocco. |
| A4 | Approvato | Accesso configurabile: libero, su richiesta, bloccato. Prevale il blocco del PG; libero+libero consente il passaggio autonomo valido. |
| A5 | Approvato | Nessuna collisione o pathfinding; il Master controlla spostamenti non plausibili. |
| B6 | Approvato | Mappa inizialmente completa, parziale o nascosta; gestione manuale delle stanze anche individuale. |
| B7 | Approvato | Stanza esplorata resta conosciuta senza presenze remote live; il Master può oscurarla di nuovo. |
| B8 | Approvato | Identità riconosciuta persiste per il PG anche tra luoghi; Master può mascherarla (es. travestimento). |
| B9 | Approvato | L'ingresso effettivo autorizzato rivela automaticamente la stanza al PG entrato; non rivela automaticamente contenuti nascosti. |
| C10 | Approvato | Uscita dalla Pokéball attiva Seguimi. |
| C11 | Approvato | Pokémon lasciato in un altro luogo rimane lì; richiamo e nuovi ordini a distanza richiedono intervento Master. |
| C12 | Approvato | Nessuna visione o rivelazione automatica al PG tramite un Pokémon; Master comunica ciò che il Pokémon trasmette. |
| D13 | Approvato — aggiunta | Avvia combattimento nella gestione live: seleziona presenze già collocate; usa schede esistenti, senza imporre distanze/zone dalla mappa Luoghi. |
| D14 | Approvato | Sospendere azioni esplorative dei partecipanti al combattimento; gli altri PG possono continuare. |
| D15 | Approvato | KO resta presente; catturato nella ball del nuovo proprietario; Pokémon/PNG fuggito rimosso dalla scena (scheda conservata); richiamato resta in ball; ancora in campo resta fuori. Master regola posizione finale. |
| E16 | Approvato con precisazione | PokéLar può accedere a un terminale a distanza purché PG e terminale siano nella stessa stanza (luogo fisico più specifico); nessuna distanza in metri. Restano requisiti/permessi del terminale. |
| E17 | Approvato — aggiunta | Selezionare un proprio Pokémon presente come soggetto dell'interazione; capacità ed esito valutati dal Master o da Entità. |
| E18 | Modifica approvata | Qualunque raccolta di oggetti richiede sempre autorizzazione esplicita del Master, anche se visibile e accessibile. Nessun trasferimento in Borsa prima dell'approvazione. |
| F19 | Modifica approvata | MAP permette di vedere le planimetrie precedenti, non ARCHIVE. Interpretazione adottata: Luoghi mostra la planimetria del contesto fisico corrente; consultazione di mappe precedenti conosciute tramite MAP installato, senza presenze live remote. |
| F20 | Approvato | Nessuna posizione iniziale inventata; Master colloca PG e decide quali Pokémon sono fuori, poi persistenza. |

## Dettagli tecnici da convalidare (non nuove scelte funzionali)

- Default tecnico iniziale proposto: movimento bloccato, accessi bloccati fino a configurazione. Il comando party azzera gli override di movimento. Per la visibilità, non è stata approvata esplicitamente la cancellazione degli override individuali: proporre un comando di gruppo esplicito, non modifiche implicite.
- Rivelazione B9 solo dopo ingresso valido e registrato (non durante richiesta, consultazione MAP o movimento Pokémon). Per evitare di autorizzare accessi segreti con un click cieco, ingresso tramite accesso noto consentito o regia Master; redazione immagini coerente. Non impedisce il successivo oscuramento manuale.
- Memoria identità: conservare conoscenza per coppia PG/soggetto, distinta dalla visibilità attuale. Un mascheramento esplicito prevale fino a revoca; non divulgare identità a un PG che non la conosce. Nessun livello avanzato.
- E18: proposta di riusare la coda delle richieste Luoghi anche per la raccolta, con lock e transazione inventario esistenti. Non introdurre approvazioni implicite o permessi permanenti di raccolta. Master può assegnare direttamente un oggetto con un'azione esplicita. Dettagli del contratto con Inventari ancora da validare.
- E17 non consente automaticamente lettura a distanza attraverso Pokémon o aggiramento della regola E16. Le possibilità fisiche del Pokémon e l'accesso remoto PokéLar sono distinti.
- Contratti con Entità, Combattimenti, MAP e Inventari, schema, lock/revisioni, media e deploy devono ancora essere coordinati. Le regole sopra sono approvate; le firme API e il DDL non lo sono ancora.
