# Contratto logico proposto — R04, non DDL/API approvati
Dipende da coordinamento DECISIONS.md / MASTER_ROADMAP.md, INT-03/04/05/09/11/12/13; AS-04 separa riparazione esplorativa da attività secondaria UT. Non modificare altri domini. Q01–Q12 tutte approvate (baseline v0.4, 7 dicembre 2026); il presente contratto logico resta proposta tecnica. Non creare endpoint, SQL o migrazioni prima di audit runtime R00 e revisione D04/D07/D09.

## Dati minimi (modello concettuale)
| Oggetto logico | Dati minimi | Proprietario |
|---|---|---|
| Modello | id, categoria, configurazione riusabile senza segreti, stato iniziale, revisione | Entità |
| Istanza | id, modelId, riferimento POI canonico da concordare, configurazione copiata, stato attuale, revisione | Entità |
| Interazione | tipo, modalità semplice/prova/minigioco, requisiti, configurazione, limite tentativi, esiti proposti | Entità |
| Tentativo | id, istanza/azione, attore autenticato, config/state revision, scadenza, stato provvisorio, esito | Entità |
| Esito/conferma | riferimento tentativo, decisione Master, effetti selezionati, receipt/idempotenza, versione | Entità con domini interessati |
| Documento | riferimento documentale esistente, autorizzazioni contestuali e reveal Q08–Q09 | ARCHIVE + Entità |
| Componenti | riferimenti item/stack/slot reali, eventuale riserva e installazione | Inventario + Entità |
| Posizione/visibilità | riferimento luogo/POI e presenza risolta server | Luoghi |

R04 INT-04: proposta un POI primario per istanza, stazione Crafting referenzia istanza, nessuna seconda fonte per operatività. Porta aperta/chiusa distinta da lock e permesso; non estendere arbitrariamente stati. Campo operativo da definire con Crafting. Config JSON solo dettagli eterogenei (griglia/controlli/parametri), stato e integrità referenziale tramite modello dati approvato. ID reali e cardinalità da verificare. Non imporre una tabella per riga.

## Flusso di regia proposto
1. Risolvere attore, presenza/visibilità, azione abilitata e capacità server; E16 stessa stanza per terminale, E17 Pokémon proprio presente, D14 sospensione partecipanti battaglia. Moduli scope minimo INT-12. Una sola operazione per ingresso Luoghi o Moduli.
2. Avviare tentativo con revisione e dati pubblici minimali. Q04: prova oppure minigioco oppure semplice. Tiro libero non autorizza. Verificare tempo e tentativi, niente UT implicite.
3. Il server valida input e registra esito. Non mutare mondo, non assegnare oggetti/documenti, non sbloccare accessi. Controlli della macchina provvisori; nessun costo definitivo. Config e policy dei tentativi da convalidare.
4. Regia comune propone esito al Master (Q06). Conferma, rifiuto o esito narrativo manuale da registrare. Rileggere condizioni correnti e autorizzazioni al momento dell'applicazione; nessun lock durante attesa. La navigazione già autorizzata non necessita mutazioni, Q07 approvata.
5. Se confermato, applicare le sole conseguenze approvate, anche su più entità (Q11), in transazione con i domini competenti, receipt idempotente, revisioni e invalidazione della proiezione. In conflitto non applicare parzialmente; Master rivaluta. Se rifiuto/reset, nessun effetto mondo e nessuna duplicazione. Effetti ritardati/cascate non nel perimetro.
6. Storico immutabile e proiezioni separate Master/PG. Per raccolta E18 sempre conferma Master. Riparazioni in Attività Secondarie solo con policy AS-Q04, un solo addebito UT, nessun clock modificato. 
   
## Mappa file e gate
| Sorgente | Destinazione / attività Codex |
|---|---|
| TerminalEditor, AccessGate, DocumentViewerModal | editor preparazione e schermata entità; ARCHIVE ACL/media protetti, Q07–09 |
| MachineryEditor, MachineryView, circuitEngine | editor/renderer e valutatore pure; validazione server, inventory adapter, Q10 |
| PuzzleHost e 11 componenti | modulo UI interno a Luoghi, cloudDbClient, 12 validator, Q04/Q05 |
| LiveDirectorPanel e soundEngine | regia condivisa Console Master, effetti audio subordinati a preferenze, Q12 |
| PuzzleSequenceEditor | sequenze interne di minigiochi/interazioni approvate Q12; adattamento da verificare; niente motore universale |
| server.ts, sanitizer, puzzleValidator | riscrivere API PHP autorizzate, whitelist proiezioni, esito separato da effetto |
| storage/auth/InventoryManager/driveProxy/seedData/App | non importare: infrastrutture parallele e dati privati |
| PokéLar App.tsx, MasterAdminModal.tsx, cloudDbClient.ts, types/pokelar.ts | integrazione sequenziale R04, dopo R00–03 secondo regia, no rewrite |
| public/api/index.php, db_ops.php, schema e migrazioni | verificare helper, legacy NERO/ARCHIVE, lock e stale sync; SQL solo dopo gate |

Preflight: D04 relazione canonica POI, D07 stati, D09 lock, NERO slot, dettagli tecnici Q07–Q12 (funzionalità approvate), AS-Q04. Audit completo dei lock con INT-05; non fissare ordine nuovo. Nessun commit runtime, branch, SQL, merge o deploy. Prototipo reference non costituisce servizio/API.
