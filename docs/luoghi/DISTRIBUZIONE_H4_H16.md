# Distribuzione — decisioni H4–H16

> **Aggiornamento tecnico v0.4:** [interfacce React e controller TypeScript per giocatore e Master](distribution/v04/README.md), 143 asserzioni TS e transpilazione di due TSX superate. Riuso contratti v0.3 e scope CAM; port reali, CAS delle scorte, writer, coda unica, persistenza e test DOM/browser restano gate. Nessun runtime attivato.

> **Aggiornamento tecnico v0.3:** [servizio H1–H16 integrato e testato](distribution/v03/README.md), con [piano cutover](distribution/v03/MIGRATION.md). Il prototipo v0.3 sostituisce il servizio e client storici per il nuovo perimetro, riusando le regole pure v0.2. Writer reali, DB e browser restano gate. Nessun runtime attivato.

> 7 dicembre 2026. Risposte esplicite dell'utente dopo [H1–H3](DISTRIBUZIONE.md). Prevalgono sulle proposte anteriori incompatibili. H1–H3 restano valide. 16 decisioni Distribuzione complessive; non autorizzano runtime, migrazione o deploy.

| ID | Decisione |
|---|---|
| H4 | Scorta finita oppure illimitata, per articolo. |
| H5 | Rifornimento esclusivamente manuale del Master; nessun reset o incremento automatico giornaliero. |
| H6 | Nessun limite individuale, giornaliero o complessivo. Resta la disponibilità effettiva, il denaro e la validazione di inventario. |
| H7 | Il PG può vedere quante unità sono rimaste nel servizio autorizzato. |
| H8 | Prelievo, deposito, acquisto e vendita abilitabili indipendentemente. |
| H9 | Il Master decide per ciascuna operazione se libera o soggetta ad autorizzazione. |
| H10 | Il Master decide se accettare anche strumenti non ancora presenti nel catalogo del servizio. |
| H11 | Deposito soltanto di unità integre, non parzialmente consumate. |
| H12 | Prezzo di acquisto e di vendita configurati separatamente per articolo e istanza, senza variazioni automatiche. |
| H13 | Configurazione per prodotto: Borsa, consumo immediato, oppure entrambe le possibilità; riuso degli effetti strumenti. |
| H14 | Duplicazione di una struttura include anche le scorte. |
| H15 | Nessuna approvazione parziale: il PG sceglie liberamente la quantità. |
| H16 | Registro operazioni per struttura consultabile dal Master, con PG, articolo, quantità, giorno narrativo, operazione e pagamento. Riuso dei registri legacy. |

## Interpretazioni esplicite

- H7: mostrare quantità esatta (o «illimitato») al PG autorizzato; non estendere il catalogo globale con scorte visibili a distanza. Non aggiungere un nuovo livello di segretezza delle quantità senza decisione ulteriore.
- H14: copiare le **quantità effettive correnti**, non ripristinare le quantità iniziali. Nuova istanza e scorte indipendenti, senza storico/richieste/permessi personali, secondo ENT-Q03. La duplicazione è un comando Master esplicito.
- H15: nelle operazioni su richiesta Master approva o rifiuta l'intera quantità scelta dal PG. Il PG può inviare una nuova richiesta con quantità diversa. H9 resta valida, nessun bypass di autorizzazione. Nessuna riserva automatica di stock durante l'attesa (proposta tecnica già v0.1).

## Raccordo con v0.1 e regia

H6 sostituisce i limiti `daily_limit` e `max_limit_per_trainer`: conservarli per preflight/storico ma non applicarli dopo cutover. Il limite tecnico di quantità esistente non deve diventare un limite di gioco. H5 esclude job di rifornimento; il giorno narrativo serve al registro, non alle scorte o ai limiti. H8/H9 estendono la policy H3 alle quattro operazioni della categoria Distribuzione, non a loot E18/AS-01, Foraging AS-02 o conseguenze ENT-Q06. H13 non crea un secondo motore effetti. Le operazioni restano subordinate a H2, ACL e disponibilità. Il contratto Entità/Inventari determina schema, writer, coda, lock e gestione di unità, effetti, denaro e storico. Nessuna nuova economia automatica.

**Codice candidato:** [distribution/v02/README.md](distribution/v02/README.md). Il precedente servizio/TS v0.1 è riferimento storico e deve essere adeguato; non è già conforme a H4–H16. Il delta contiene un planner PHP puro con 77 asserzioni superate, senza integrazione runtime. Restano da testare persistenza, ledger H16, effetti e concorrenza reale. Non eseguire SQL dal branch documentale. La regia aggiornerà i documenti trasversali e il dossier Entità.
