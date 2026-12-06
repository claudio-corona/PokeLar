# Entità — contratti di integrazione da consolidare
v0.2 · riferimenti al coordinamento centrale, non modifica dei contratti degli altri domini.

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

La baseline Luoghi è già approvata nella rispettiva chat: non ridiscutere movimento o gerarchie. Riferimento LUOGHI.md v1.1 menzionato in chat; i pacchetti tematici non erano presenti nel tree iniziale controllato per questa consegna. Coordinamento verificherà le loro versioni effettive. Nessuna distanza metrica obbligatoria inventata.

## Invarianti tecniche proposte
- Identità/ruolo dal backend esistente; proiezioni autorizzate per letture e azioni. Verificare accesso/presenza, modulo equipaggiato, proprietà e stato effettivo al momento dell'azione. Non rivelare entità nascoste, soluzioni o note Master; non esporre NERO a utenti non autorizzati.
- Un solo record fisico per POI/postazione. No stato duplicato fra Luoghi, Entità e Crafting. Il contratto esatto di cardinalità e FK rimane aperto.
- Stato persistente e revisioni; nessun risultato stabilito dal client. Effetti e consumi atomici; richieste ripetute non duplicano ricompense. Eventuale conferma Master non mantiene transazioni/lock aperti.
- CF-INT-03: audit completo dell'ordine dei lock prima di implementare: legacy trainer→loot, clock→trainer. Non introdurre ordine inverso ad hoc. Riutilizzare helper/factory inventario; coordinare sync obsoleta. Receipt e requestId/hash come proposta del coordinatore, non nuovo standard imposto qui.
- Test di concorrenza, disconnessione, ricarica, revoca accesso e aggiornamenti multiutente. I timer e la collaborazione sono da approvare; niente WebSocket/secondo servizio obbligatorio.
- Modelli/fixture generici separati dalle configurazioni reali. Nessun dato reale in branch pubblico.

## Questioni per revisione incrociata
1. Luoghi: contratto POI→entità, presenza, eventuale interazione tramite Pokémon secondo baseline; niente schema prima dell'accordo.
2. Crafting: definire operatività e stato porta senza aumentare inutilmente le proprietà minime; non ereditare capacità dal luogo padre; loot fisso resta al dominio Luoghi.
3. Moduli: confermare matrice ristretta e pubblicazione dei risultati; eventuali prove prima di minigioco non cambiano la regola del modulo.
4. Inventario/ARCHIVE: definire ciclo installazione/rimozione e acquisizione documenti; atomicità e deduplicazione.
5. Console: collocazione editor e regia, flusso richieste/conferma.
6. Coordinatore: allineare gate e ordine generale; risolvere conflitti tra contratti.

Non modificare il README centrale da questa chat. Nessuna API, tabella o migrazione qui approvata.
