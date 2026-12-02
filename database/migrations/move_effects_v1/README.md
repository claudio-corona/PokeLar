# Applicazione degli effetti mosse v1

Il pacchetto contiene 211 profili approvati con 259 effetti. L'editor Master è rimandato.

1. Conservare un backup del database interessato.
2. In HeidiSQL selezionare il database di PokéLar ed eseguire tutto 01_schema.sql.
3. Eseguire tutto 02_seed.sql lasciando @applica := 0. Esaminare la tabella degli esiti e il riepilogo. Le incoerenze di ID, slug, bersaglio o hash devono essere zero prima dell'applicazione.
4. Per applicare, modificare soltanto la riga SET @applica := 0 in SET @applica := 1 e rieseguire tutto il file. Lo script abilita esplicitamente utf8mb4 e confronta gli hash come byte per evitare conflitti di collation.
5. Con identità corrispondenti e profili inizialmente NULL sono aggiornate 211 mosse. Il target di Cosmoforza diventa Chi la usa. Una seconda esecuzione non riscrive i profili identici. Le configurazioni preesistenti diverse vengono preservate e segnalate.

La correzione tecnica del confronto SQL non cambia dati e interpretazioni del pacchetto approvato. Le altre colonne delle mosse sono conservate.

L'applicazione usa il profilo completo supportato oppure i cataloghi legacy. JSON non valido o versione non supportata producono una diagnostica nel log PHP e selezionano interamente il fallback. Prima del DDL la colonna mancante conserva il comportamento precedente.

I test si eseguono con python tests/move_effects_v1.py e richiedono MariaDB, PHP PDO MySQL e i binari disponibili nel PATH. TEST_PHP e TEST_MARIA_BASE permettono di usare un runtime locale. La suite crea una propria istanza temporanea con networking disabilitato. Le descrizioni del catalogo del repository possono differire dal database approvato. La suite prova il seed originale con i suoi controlli e allinea soltanto gli hash della fixture sintetica per esercitare applicazione e ripetizione di 211 profili. Il seed consegnato conserva gli hash approvati.
