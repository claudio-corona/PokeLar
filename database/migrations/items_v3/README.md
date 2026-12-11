# Strumenti tenuti v3

Supporto applicativo per i sei profili della tranche A e i cinque della tranche B del pacchetto approvato. Contratti JSON invariati. Nessun aggiornamento di consumabili o inventari, nessun DDL persistente, nessuna migrazione v2 da rieseguire.

Dopo la pubblicazione del codice e un backup, selezionare il database corretto in HeidiSQL:

1. Eseguire `01_seed_tenuti_v3_1_DOPO_SUPPORTO.sql` completo in anteprima. Controllare incoerenze e profili diversi. Per applicare, impostare `@applica := 1` e `@motore_compatibile := 1` ed eseguire nuovamente il file completo.
2. Prima della tranche B, eseguire `00_verify_metadata.sql`, di sola lettura. Verificare specie, forme e stadi espliciti nel catalogo. Il motore usa `pokemon_species.dex_number` e `evolution_json.stage` numerico (1, 2 o 3). Non usa il numero Pokédex modificabile della scheda né lo stadio dedotto dai collegamenti evolutivi. Uno stadio mancante disattiva Evolcondensa e produce un messaggio diagnostico nel log PHP. Forme alternative non verificate non ricevono i bonus vincolati alla specie; lo stadio di una forma è utilizzabile solo se dichiarato esplicitamente per quella forma.
3. Solo dopo tale verifica, eseguire `02_seed_tenuti_v3_2_DOPO_SUPPORTO.sql` completo in anteprima. Per scrivere, abilitare i tre flag `@applica`, `@motore_compatibile` e `@metadati_verificati`. Se i metadati non sono affidabili, lasciare questa tranche in anteprima: il seed non li inventa né li modifica.

I seed scrivono soltanto profili NULL, con corrispondenza ID, slug e descrizione. Profili diversi sono preservati. La tranche B aggiunge un flag di verifica metadati rispetto allo script originale; i dati degli effetti restano quelli del pacchetto.

Le regole si applicano alla carta effettiva del Combat System dopo forme, scambi e soppressioni. I bonus alle statistiche sono proiezioni, senza scritture sulle basi. I modificatori Low Accuracy agiscono sulle penalità, Grandelente sui dadi; Critico facilitato riutilizza la soglia esistente senza duplicarla. Polverelucente usa la risoluzione per bersaglio, conservando Sguardofermo e l'eccezione del dado della sorte.

Test: `tests/items_v3.py` usa MariaDB locale con socket e dati sintetici; `tests/items_v2.py` copre la regressione dei potenziatori. Nessun database di produzione viene contattato. Nessuno dei restanti 45 strumenti rinviati viene automatizzato.
