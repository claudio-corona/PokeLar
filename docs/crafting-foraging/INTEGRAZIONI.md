# Contratti trasversali
Seguire [regia](../coordination/README.md), CF-INT-01..05. Nessun cambio autonomo degli altri pacchetti.

## Luoghi è prerequisito
Unica identità locations.id, gerarchia e sottoluoghi/mappa/POI da docs/luoghi/. Riutilizzare posizione persistente, visibilità individuale, accesso e modalità libero/richiesta/bloccato. Leggere contesto autorizzato dal contratto Luoghi, non costruire mappa o ACL parallele. Verifica server di presenza, accessibilità, visibilità e autorizzazione specifica all'attività; movimento libero non implica produzione. Nessuna distanza metrica obbligatoria. Nessuna eredità automatica di risorse dal padre. Configurazioni preesistenti restano disabilitate finché il Master le abilita. Loot fisso mantiene semantica one-shot, distinto da random. D04/D07/D09 da chiudere con regia.

## Entità
Postazione fissa una sola associazione fisica canonica POI/Entità; stato operativo, energia, accessi, danni e riparazione delegati alle Entità. Non creare entity_id/FK prima del contratto. Se non esiste Entità, boolean enabled della capacità è minimo locale, non motore guasti. Nessuno stock parallelo per macchinari: riciclo ambientale astrae rottami, non smonta automaticamente entità narrative; smontare un'entità specifica richiede interazione e conseguenza autorizzata. Potenziamento postazioni possibile in futuro, non crea livelli via ricetta non approvata; revisione Master.

## Moduli, Pokémon, inventario
Capability da slot equipaggiati reali e policy approvate; non sbloccare moduli o abilità con crafting. MED/REPAIR +2 nel contesto specifico, SCAN +1 opzionale crafting e +2 pertinente Foraging, MAP/MED +1 indiretto; niente cumulo o nuova sinergia. Master autorizza capacità Pokémon realmente presente e disponibile; non inferire da tipo/specie soltanto. Inventario usa ID e profili canonici, helper append e lock; non simulare use_item né generare effetti di consumo. Borsa riceve item integro, con unità/stack coerenti; verificare riserve held e Poké Ball occupate. Non duplicare loot fisso. Preflight e correzione legacy coordinata; nessun snapshot obsoleto.

## Tempo e combattimento
campaign_hour e campaign_time_revision appartengono al clock Master; ledger UT separato, attività non alterano direttamente fasi, sazietà, fame o eventi. Clock nullo: blocco, non inventare giorno. Proposta piano parallelo per PG: tempo gruppo max; capacità locale somma individuale. Prima integrazione: nessuna attività dei partecipanti in lotte attive/sospese; eccezioni solo dopo decisione regia e motore battaglia. Non consumare oggetti bloccati. Nessuna formula nuova di danno/progressione. inArena non è posizione narrativa. Necessari lock order condiviso e verifica apertura/chiusura battaglia, cattura/fuga con posizione.
