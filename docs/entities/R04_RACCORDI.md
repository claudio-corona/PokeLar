# R04 — proposta di consolidamento dei raccordi Entità
7 dicembre 2026 · baseline funzionale v0.4, Q01–Q12 approvate. Questo è un contributo tematico alla revisione incrociata, non modifica del contratto degli altri domini, non schema/API approvata, non prompt.
Snapshot letto: fed78a67832dca2f58bbd3e30fa99d6b26a201b8. Fonti: coordination/README.md, DECISIONS.md, MASTER_ROADMAP.md, R00_PREFLIGHT.md; luoghi/DATABASE.md §5–6, API.md §6–7, DECISIONI.md; modules/SPECIFICHE.md e AUDIT.md; crafting-foraging/INTEGRAZIONI.md; master-console/03_INTEGRAZIONE.md; entities/CONTRATTO_REGIA_DATI.md e ENTITA.md. I riferimenti sono relativi a docs/. Il registro centrale del 6 dicembre descrive ancora Q07–Q12 aperte: la successiva conferma esplicita nella baseline v0.4 le chiude, da recepire dalla regia. Nessuna nuova decisione di gioco qui approvata.

## Proposte tecniche minime per il coordinatore
| ID | Raccordo | Proposta | Stato/gate |
|---|---|---|---|
| R04-C01 | INT-04 / D04 Luoghi | Una istanza Entità referenzia un POI primario canonico (univoco tra istanze collocate); luogo e coordinate derivati dal POI. Modelli senza posizione; istanza non collocata solo se bozza Master, non accessibile PG. Niente FK circolari o copia location_id. | Cardinalità, bozza e FK da convalidare; Luoghi DATABASE §5.1 non crea entity_id in anticipo. |
| R04-C02 | INT-04 / ENT-D07 | POI autonomo conserva state_label; POI collegato proietta stato Entità senza seconda scrittura. Accesso controllato tramite controller_poi_id esistente proposto da Luoghi §6. Porta aperta/chiusa distinta da serratura libera/bloccata e permesso di movimento; access_state autonomo non è seconda serratura del link collegato. | Mapping stati/operatività da approvare; nessun passaggio o spostamento automatico dopo sblocco. |
| R04-C03 | INT-04 / CF-INT-01 | Postazione fissa con Entità referenzia la stessa istanza; livelli/capacità e abilitazione produttiva in Crafting, operatività derivata da Entità. Postazione senza entità può usare enabled locale. | Raccordo Crafting; nessun motore guasti duplicato. |
| R04-C04 | INT-07/09/12 | Stesso ingresso logico all'azione da POI e schermata modulo; attore ricavato da auth, target e slot verificati server. ACCESS base; REPAIR Macchinario; SCAN reperto; TRACE facoltativo; NERO Porta/Terminale. | Slot NERO: preferire coerenza con UI installato, ma NON ancora approvato. R00 conserva policy legacy; R04 decide transizione con Moduli. |
| R04-C05 | Q08/Q09 / INT-06/13 | Consultazione terminale distinta da assegnazione ARCHIVE. Per documento valutare presenza/accesso, titolo, lettura, reveal server e possibilità di copia. Master autorizza nuove assegnazioni; riuso ACL e storage protetto. | Adattatore ARCHIVE da convalidare; nessun URL originale pubblico, no copie implicite, niente revoca automatica di copie già acquisite. |
| R04-C06 | Q10 / INT-05 | Slot provvisorio referenzia unità/stack posseduti, senza consumo definitivo. All'applicazione Master, rivalidare proprietà, quantità, integrità, riserve e compatibilità; trasferimento o consumo via helper canonici. | Semantica riserva/installazione e identificativo item da inventario reale; niente slug arbitrari. |
| R04-C07 | Q06/Q11/Q12 / INT-11 | Una operazione Entità, uno storico, una richiesta con riferimento stabile in regia; Master può selezionare più effetti. Console è consumer, non nuovo motore. | UI e coda condivisa da concordare; proposta di applicazione atomica del lotto approvato. |
| R04-C08 | AS-04 / INT-03/05 | Riparazione esplorativa senza UT implicite; Riparazioni in Attività Secondarie usa stesso esito Entità e ledger UT del dominio proprietario. | AS-Q04 resta aperta; non dedurre costi, target o timing addebito. |
| R04-C09 | D14/E16/E17/E18 Luoghi | Presenza verificata nel luogo più specifico per terminale remoto, Pokémon proprio presente per interazione fisica, partecipanti a battaglia sospesi, raccolta fisica approvata caso per caso. | Niente distanze nuove, nessuna visione automatica tramite Pokémon, nessuna eccezione implicita. |
| R04-C10 | INT-05 / R00 | Revisioni, receipt/idempotenza e invalidazione proiezioni secondo regia, audit lock globale e sync inventario prima delle mutazioni. | Non definire ordine dei lock qui; nessun lock in attesa di decisione. |

## Flusso minimo condiviso (semantico, non nomi endpoint)
- Lettura autorizzata senza conseguenze: proiezione o consultazione. Non creare richiesta Master a ogni click (Q07).
- Operazione: attore autenticato, entità/azione, eventuale Pokémon proprio come soggetto fisico, contesto e revisioni correnti, identificativo idempotente. Il client non decide permessi, esito o effetti.
- Tentativo: controlli, slot e rotazioni provvisori; una sola modalità semplice/tiro/minigioco; esito server o valutazione esplicita Master. Nessuna mutazione canonica.
- Richiesta conseguenze: riferimento stabile a tentativo e configurazione, proposta visibile solo Master. Il Master può scegliere effetti anche su altre entità (Q11). L'elenco dei target nascosti non entra nel payload PG.
- Applicazione: autorizzazione Master, rivalidazione condizioni di gioco, versioni di tutti i target coinvolti e inventario; idempotenza associata alla decisione e al contenuto. Proposta: validare tutto prima delle scritture, rollback integrale in caso di conflitto, nessuna applicazione parziale del lotto. Rifiuto e reset non resettano il mondo. Se una revisione è cambiata, rivalutazione esplicita del Master, non retry cieco.
- Ricevuta: esito definitivo e proiezioni autorizzate aggiornate, nessuna ricompensa doppia, nessun accesso o spostamento automatico. Eventi audio/reveal e refresh dopo commit, non durante lock. Timer reale distinto da clock/UT.

## Gate residui e proprietari
| Gate | Decisione/verifica mancante | Proprietario principale |
|---|---|---|
| G01 | associazione POI, cardinalità, regola bozza/non collocata, cancellazione e spostamento coerenti | Luoghi + regia |
| G02 | stato porta e definizione operatività per macchina/postazione, mapping access_state autonomo vs collegato | Entità/Luoghi/Crafting + regia |
| G03 | NERO possesso/slot, transizione legacy e target reale; preservare quattro sinergie esistenti | Moduli + regia |
| G04 | item canonici, installazione/rimozione e riserva, lock e stale sync; nessun consumo prima approvazione | Inventario + R00 |
| G05 | ACL contestuali, reveal e media privati, copia/assegnazione e revoca; nessun secondo archivio | ARCHIVE + R04 |
| G06 | coda/regia, versione decisione/effetti, protocollo timer e challenge, contabilità tentativi per round/guess | Console/Entità + R04 |
| G07 | AS-Q04 bersagli, UT/materiali, momento addebito e policy abbandono | Attività Secondarie + regia |
| G08 | schema MariaDB, firme API e migrazioni additive, preflight su HEAD effettivo, DB/API/UI/regressioni | regia + Codex |

I gate sono tecnici o di altri domini, non riaprono Q01–Q12. Il pacchetto v0.4 e i 67 controlli isolati rimangono invariati. Nessun test runtime eseguito in questa revisione. Non bloccare R01–R03 sulle dipendenze specifiche R04/R05; la sequenza definitiva è della regia. Non creare un ramo o prompt indipendente.

## Criteri aggiuntivi di integrazione (da collaudare, non eseguiti)
| ID | Scenario | Atteso |
|---|---|---|
| R04-X01 | spostamento POI di un macchinario | posizione derivata senza seconda copia; interazione nel vecchio luogo non consentita |
| R04-X02 | porta sbloccata dal Master, PG in movimento bloccato | stato serratura aggiornato; PG non trasferito e movimento resta bloccato |
| R04-X03 | generatore riparato con postazione associata | stato unico e disponibilità Crafting coerente con capacità e policy |
| R04-X04 | stessa interazione da POI e modulo | stessa identità target e operazione; nessun doppio tentativo/effetto da replay |
| R04-X05 | NERO su terminale con documento nascosto | niente titoli/contenuti non autorizzati; copia richiede policy ARCHIVE |
| R04-X06 | reveal scaduto, richiesta diretta media, copia precedente autorizzata | nuova lettura contestuale negata; copia precedente segue ACL ARCHIVE |
| R04-X07 | componente provvisoriamente inserito e trasferito prima della conferma | conflitto rivalidato, nessun consumo o installazione parziale |
| R04-X08 | conferma lotto con due entità, una revisione obsoleta | rollback integrale secondo proposta; Master rivaluta |
| R04-X09 | replay della conferma, poi stesso ID con effetti diversi | stessa ricevuta senza mutazioni; conflitto sul payload diverso |
| R04-X10 | riparazione esplorativa vs attività secondaria | nessuna UT implicita; in attività solo policy AS approvata e un addebito |
| R04-X11 | PG lascia stanza o entra in battaglia prima applicazione | azione obsoleta rivalutata; nessun bypass di presenza o sospensione |
| R04-X12 | effetto su target nascosto | Master vede target; PG riceve solo conseguenza pubblicabile, nessuna informazione riservata |

Nessuna modifica a docs/coordination, Luoghi, Moduli, Crafting o Console. Nessun SQL, merge, deploy o sorgente privato copiato.
