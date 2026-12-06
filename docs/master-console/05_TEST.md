# Piano collaudo
Casi dettagliati in 05_TEST.json. Fixture sintetiche, nessun dato privato.

## Eseguito realmente in questa raccolta
- Integrità ZIP precedente: unzip -t OK.
- PHP 8.4.24: php -l sui quattro PHP del pacchetto precedente OK.
- Test puro PHP precedente, resolver alias fixture locale: "Skill cleanup tests OK" (rimborso, alias, idempotenza, valori discordanti, zero).
- Python py_compile dei tre script precedenti: OK.
- Lettura branch, audit main, controllo workflow trigger: OK.
- Il precedente lavoro riportava transpile sintattico dei cinque TSX; qui non lo si spaccia per typecheck.
- Il prototipo/test isolato caricato qui è adattato dal nucleo puro (nessun DB); ripetere sul file pubblicato e poi sul resolver reale.

## Non eseguito / gate obbligatori
Git clone locale non riuscito per DNS. Nessun npm run lint/build, checkout reale, test browser/React, test MariaDB o SQL, regressioni battaglia, permessi end-to-end o test di concorrenza. Nessun deploy. Tutti i casi di accettazione JSON sono pianificati, non passati salvo i sotto-casi puri già indicati.
Sul futuro ramo runtime: git diff --check; npm ci secondo lockfile, npm run lint e build; php -l; suite esistenti Master, progressione/evoluzione/Mega, moduli, media, inventario, medicinali e Battle Organizer; integrazione su DB isolato. Test desktop/mobile, tastiera, focus, reduced motion, errori rete, due account e due tab. Verificare assenza di chiamate inattese a moduli, battaglia e clock da tiri liberi. Test retry/idempotenza e perdita risposta, revisioni e rollback. Registrare comandi e output reali, non inferire PASS dalla presenza della specifica.

Per MC-02, testare migrazione su fixture e resolver reale, due passaggi, rollback su anomalie, profili Mega/temporanei/training, nessun TP o trainer modificato, nessun evento storico riscritto. Non eseguire SQL dal ramo documentale.
