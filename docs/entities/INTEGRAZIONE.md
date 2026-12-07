# Entità — contratti di integrazione da consolidare
v0.4 · riferimenti al coordinamento centrale, non modifica dei contratti degli altri domini.

## Confini
| Dominio proprietario | Raccordo Entità | Gate |
|---|---|---|
| Luoghi | locations.id, POI, presenza, accessibilità, visibilità; stesso oggetto fisico referenziato dal POI | D04 Luoghi / CF-INT-01: stabilire riferimento canonico, nessuna FK prematura |
| Entità | identità fisica, stato operativo/alimentazione/danno, azioni, stato porta | ENT-D07: operatività e porta aperta/chiusa da specificare, non confondere con accesso bloccato/libero |
| Moduli | azioni compatibili e moduli realmente equipaggiati; risultato/prova riferiti all'entità | confermare scope con docs/modules; no RADAR o nuove sinergie |
| Inventario | items, trainer_inventory, profili, stack, riserve, dosi e proprietà | ENT-D06 e CF-INT-03: helper, lock, assegnazioni; niente inventario virtuale |
| ARCHIVE | accessi e copie autorizzate | ENT-D04: bypass narrativo non bypass ACL |
| Crafting/Foraging | postazione fissa → identità fisica/POI canonici; operatività derivata da Entità | CF-INT-01; nessuna fonte guasti duplicata, capacità/livelli restano Crafting; portatili via inventario |
| Tempo | campaign_config/campaign_hour/revision | timer reali separati; nessuna interazione modifica clock/UT implicitamente |
| Combattimento | partecipazione/turni/consumi nel dominio Battle | CF-INT-04; non inferire presenza da inArena, coordinare attività concorrenti; eccezioni da approvare |
| Console Master | navigazione, regia e componenti live condivisi | ENT-D08, nessuna dashboard parallela |

La baseline Luoghi è già approvata nella rispettiva chat: non ridiscutere movimento o gerarchie. Riferimento LUOGHI.md v1.1 menzionato in chat; Consultati docs/luoghi/INTEGRAZIONI.md e docs/modules/SPECIFICHE.md nel ramo comune al commit cbef4c6a1c00afe4fe45ad18b182cd07144b83f5. Le specifiche Moduli riportano ancora Q04–Q06 come aperte; ora risolte dalla v0.3 Entità. La matrice Moduli propone alcuni usi opzionali più ampi (REPAIR su porta/terminale, SCAN su macchinario/contenitore); non ampliare implicitamente lo scope Entità: portare la discrepanza alla revisione incrociata. Luoghi E18 richiede autorizzazione Master per ogni raccolta; Q06 è coerente. E16/E17: accesso a terminale a distanza nella stessa stanza secondo requisiti e Pokémon proprio presente per interazione fisica; non inventare trasmissione di informazioni. Il coordinatore allinea i documenti senza sovrascrittura reciproca. Nessuna distanza metrica obbligatoria inventata.

## Invarianti tecniche proposte
- Identità/ruolo dal backend esistente; proiezioni autorizzate per letture e azioni. Verificare accesso/presenza, modulo equipaggiato, proprietà e stato effettivo al momento dell'azione. Non rivelare entità nascoste, soluzioni o note Master; non esporre NERO a utenti non autorizzati.
- Un solo record fisico per POI/postazione. No stato duplicato fra Luoghi, Entità e Crafting. Il contratto esatto di cardinalità e FK rimane aperto.
- Stato persistente e revisioni; nessun risultato stabilito dal client. Effetti e consumi atomici; richieste ripetute non duplicano ricompense. La conferma/intervento Master per le conseguenze è obbligatoria (Q06); non mantenere transazioni/lock aperti durante l'attesa.
- CF-INT-03: audit completo dell'ordine dei lock prima di implementare: legacy trainer→loot, clock→trainer. Non introdurre ordine inverso ad hoc. Riutilizzare helper/factory inventario; coordinare sync obsoleta. Receipt e requestId/hash come proposta del coordinatore, non nuovo standard imposto qui.
- Test di concorrenza, disconnessione, ricarica, revoca accesso e aggiornamenti multiutente. I timer di regia e reveal sono approvati (Q09/Q12); protocollo temporale, riconnessione e collaborazione da definire; niente WebSocket/secondo servizio obbligatorio.
- Modelli/fixture generici separati dalle configurazioni reali. Nessun dato reale in branch pubblico.

## Questioni per revisione incrociata
1. Luoghi: contratto POI→entità, presenza, eventuale interazione tramite Pokémon secondo baseline; niente schema prima dell'accordo.
2. Crafting: definire operatività e stato porta senza aumentare inutilmente le proprietà minime; non ereditare capacità dal luogo padre; loot fisso resta al dominio Luoghi.
3. Moduli: confermare matrice ristretta e pubblicazione dei risultati; minigioco e tiro sono alternativi per la stessa interazione (Q04). Non cambiare le prove generiche o il requisito di modulo equipaggiato; coordinare policy e pubblicazione.
4. Inventario/ARCHIVE: Q08–Q10 approvate; definire implementazione di installazione/rimozione, acquisizione, ACL e reveal; atomicità e deduplicazione.
5. Console: collocazione editor e regia, flusso richieste e intervento Master obbligatorio per conseguenze (Q06/Q11), controlli e sequenze approvati Q12, senza coda duplicata.
6. Coordinatore: allineare gate e ordine generale; risolvere conflitti tra contratti.

Non modificare il README centrale da questa chat. Nessuna API, tabella o migrazione qui approvata.

Aggiornamento 7 dicembre 2026: il registro centrale precedente alla conferma riportava Q07–Q12 ancora aperte. Ora sono tutte approvate; il coordinatore aggiorna INT-13 e R04 in docs/coordination/. Non cambia AS-Q04 (costo UT riparazioni), slot NERO, D04/D07/D09 o altri contratti da concordare. La conferma non estende la matrice Moduli approvata, non introduce nuove sinergie e non autorizza modifiche runtime.
