# Cento mosse ordinarie aggiuntive

Questo lotto contiene 100 profili distinti dalle fasi V1–V6 e dal lotto delle 50 mosse. Il manifest riporta per ogni mossa nome, riferimento al catalogo, bersaglio, effetto e profilo utilizzato dal motore.

- 38 profili collegano al catalogo la riserva, il critico facilitato o la precisione delle mosse non schivabili. Le mosse non schivabili richiedono comunque una prova di precisione.
- 15 profili consolidano il contraccolpo e gli eventuali effetti aggiuntivi.
- 17 profili definiscono condizioni e modificatori degli attributi, comprese le probabilità di attivazione.
- 30 profili trattano interazioni specifiche come finestre di reazione, scudi a contatto, danni legati ai PS o al rango, cura delle condizioni e danni ricevuti o inflitti nel round.

Dopo i due lotti, 231 delle 844 mosse ordinarie dell’indice restano fuori dai manifest considerati. Fra queste ve ne sono di già gestite da regole comuni del motore.

## Importazione

Con il codice applicativo disponibile, applicare prima il seed del lotto delle 50 mosse. Eseguire il seed di questo lotto in anteprima e verificare i 100 esiti. Quando tutti gli esiti sono pronti o già applicati e i conflitti sono zero, impostare `@applica_100=1` ed eseguire di nuovo il seed. Il motore usa le colonne `mechanics_json` ed `effects_json` esistenti.

`python tests/moves_100.py` verifica i due lotti consecutivamente su MariaDB isolato. Esegue anteprima, gestione dei conflitti, prima applicazione e rilancio, quindi prova le meccaniche dichiarate dai profili.
