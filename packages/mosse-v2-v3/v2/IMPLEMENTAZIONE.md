# Fase 2 — decisioni di implementazione

## Assorbimenti (11 mosse)

Il profilo usa esclusivamente la perdita effettiva di PS del colpo diretto, prima dei danni successivi di abilità o stato. La cura ordinaria condivide il contatore del round, non ripristina ferite letali e non risveglia un attaccante KO. Melma sostituisce la cura anche se il danno sostitutivo viene bloccato; Piroturbina/Teravolt conservano il bypass esistente.

Per Carica Parabolica il primo comando di conferma indica `drainTargetKey` (una chiave degli `originalTargets`) oppure `drainTarget: true` per il destinatario corrente. La scelta resta nell'azione pendente anche tra salvataggi e conferme degli altri bersagli; il danno di un solo destinatario può generare cura. Non vengono aggiunti controlli all'interfaccia.

Mangiasogni è etichettato Supporto nel catalogo pur avendo formula Speciale + 4. Il gestore già presente normalizza la categoria della sola azione a Speciale, ora anche contro Sonno ordinario; nessun dato di catalogo viene riscritto. Il requisito viene ricontrollato prima dell'applicazione del danno.

Spruzzatè può essere dichiarata da un utilizzatore congelato. Dopo una risoluzione riuscita non bloccata il gestore condizioni rimuove soltanto Congelamento e il relativo blocco di ghiaccio; rinunciare agli effetti sul destinatario non elimina questo effetto proprio.

Ambiguità circoscritta: il pacchetto non specifica l'assorbimento del danno del Contrasto difensivo. Il resolver attuale usa un percorso distinto dal colpo diretto: si conserva tale comportamento, senza aggiungere una seconda cura o dedurre una nuova regola. Gli impatti su Sostituto, le evasioni e gli scudi non alimentano l'assorbimento. Anche l'auto-scongelamento conserva il requisito del resolver di una risoluzione non bloccata.

Verifica: `python3 tests/move_mechanics_v2.py drain` su MariaDB temporaneo, solo socket; include D01–D08, R02 e tutte le 11 mosse.

## Danno condizionale e scalabile (28 mosse)

I bonus si applicano ai dadi prima della difesa, usando carte effettive e lo stato antecedente al colpo. Gli override sostituiscono il valore. Le quattro mosse basate sul peso usano il peso effettivo scelto con Metalleggero/Metalpesante, se attivi, e sostituiscono il precedente bonus Peso. Peso o Felicità mancanti richiedono un valore del Master, senza default inventati.

Scelta terminologica esplicita: `userHasStatusAilment` considera solo gli otto stati non volatili del gestore; `targetHasStatusCondition` considera le condizioni riconosciute nelle carte del medesimo gestore, incluse quelle volatili, escludendo KO, testo sconosciuto e flag di campo. Venoshock riconosce sia poison sia toxic. Nessun problema di stato viene dedotto da scudi o altri effetti temporanei di combattimento.

Le riserve e l'ordine di risoluzione si calcolano per destinatario. Se la riserva successiva si riduce dopo un cambiamento di stato, i dadi fisici/digitali conservano solo il prefisso legale. Con successi aggregati quel prefisso non è ricostruibile: il valore inserito è il risultato completo del destinatario corrente, entro la sua riserva, senza sommare successi precedenti. Nessuna modifica al generatore casuale.

Verifica: `python3 tests/move_mechanics_v2.py damage`; M01–M17, tutte le 28 riserve live, dati stampati invariati, valori limite, Forzabruta e dadi incrementali per destinatario.

## Critici automatici (3 mosse)

Alitogelido, Prestigiafiore e Tempestretta usano `pokelar_battle_forced_critical`, lo stesso gestore di Spietatezza. Il bonus è il massimo tra critico ordinario e automatico (2 dadi, 3 con Cecchino), senza somme duplicate; Lottascudo e Guscioscudo lo annullano. Il tiro di precisione resta necessario.

Il comando backend `roll_damage` può specificare `declineCritical: true` prima del primo tiro di danno. La rinuncia è salvata nell'azione, vale anche per i destinatari successivi e non viene annullata da una nuova conferma. Non sono stati aggiunti controlli all'interfaccia.

Verifica: `python3 tests/move_mechanics_v2.py critical`; C01–C03 e matrice delle tre mosse con Cecchino, Spietatezza, protezioni, rinuncia persistente e precisione fallita.
