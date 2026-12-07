# Nucleo candidato Moduli R04
Data: 7 dicembre 2026. Runtime baseline 3d1639b76ff0a2d1e677357e7620b6295a6f3456. Decisioni consultate al commit documentale 83e520cac1336194037639937e7be1fa14073464: coordination/README.md, DECISIONS.md, entities/CONTRATTO_REGIA_DATI.md, modules/AGGIORNAMENTO_2026-12-07.md. Codice eseguibile isolato sotto docs, non incluso nel runtime, non prompt né autorizzazione di rilascio.

## File
- module_core.php: validazione input delle tre modalità, adapter a valutatore condiviso, selezione tier e riferimenti azioni autorizzate.
- test_module_core.php: 47 assert su fixture sintetiche; il valutatore iniettato è un test double deterministico. Non simula DB/ACL reali, non collauda pokelar_battle_roll in produzione.
- moduleRollInput.ts: adapter UI tipizzato, non un nuovo RollEditor.
- test_moduleRollInput.cjs: 22 assert sui dati del form compilato.
- ../risposte-neutre.json: 45 template candidati, nessun seed.

## Integrazione proposta, da adattare ai contratti definitivi
1. R04: Luoghi risolve il contesto autorizzato dell'attore e le Entità accessibili; Entità risolve le azioni esplicitamente abilitate, categoria/scope INT-12, requisiti e modalità simple/roll/minigame. Niente RADAR generico su Entità. Accesso E16 stessa stanza, E17 soggetto fisico Pokémon, D14 sospensione esplorativa e G1–G4 secondo il proprietario Luoghi. Nessun campo di autorizzazione da client.
2. Ricavare i moduli effettivamente utilizzabili lato server con pokelar_equipped_module_level per ordinari, ACCESS base, e policy NERO concordata. Canonicalizzazione ROCKET/NERO è soltanto alias: non attribuisce permessi. R00-04 conserva policy legacy e ha già una patch candidata della regia; non duplicare il fix.
3. pokelar_module_action_refs riceve esclusivamente riferimenti di azioni già autorizzate e capacità calcolate server-side. Per ingresso Luoghi filtra per entityId; per ingresso PokéLar filtra per module. Restituisce entityId/actionId/module/method, senza note o configurazione. I nomi e gli ID interi sono un contratto di esempio, non fissano API/schema. L'autorizzazione e la compatibilità concreta sono del dominio Entità/Luoghi, NON dell'helper. Non passare liste Master non filtrate.
4. Avviare il tentativo nell'unico flusso Entità; revalidare condizioni, hardware e permessi, revisione e attore. Per roll, il server fornisce il trial autorizzato (method, pool nullable, difficulty, formula, automatic se già previsto). Il client invia solo mode e faces oppure successes. Riusare il RollEditor da src/components/battle/BattleActions.tsx:16–77 o il componente condiviso risultante da R01. Conservare grafica/animazione SILPH, senza RNG client per prove operative. L'adapter TS serve a costruire il payload e disabilitare l'invio se incompleto, non sostituisce validazione server. Reset del draft quando cambia modalità/tentativo. Il payload non include la riserva o difficoltà.
5. Iniettare il valutatore condiviso in pokelar_module_resolve_roll (oggi candidato pokelar_battle_roll in public/api/battle_routes.php:30–58). Non chiamare la route battaglia né copiare il RNG. Se R01 sposta il valutatore, adattare la firma. I valori passati al resolver derivano dal trial server; pool null diventa 0 soltanto come sentinel per la firma legacy in modalità successi, poi torna null nell'esito registrabile. Facce assenti per successi dichiarati, source=declared per physical/successes. Non creare critici/facce fittizi. Il range tecnico 1..100 riprende il limite del resolver legacy, non è un nuovo limite di gioco approvato. L'override esplicito Master oltre la riserva e l'eventuale Chance Die vanno concordati; il candidato non li implementa. I valori automatici sono soltanto quelli già autorizzati, nessun bonus automatico di modulo.
6. Registrare il risultato provvisorio una sola volta nel tentativo Entità (actor, entity, action, revision, requestId, metodo, esito). La funzione pura NON è idempotente se richiamata nuovamente per digital: il chiamante verifica receipt e stato sotto la transazione esistente prima di risolvere e non rilancia al retry. Non usare dice_roll_logs o saveModuleRoll come autorità. Simple e minigame non passano dal risolutore dei dadi (Q04). Analisi libera senza bersaglio resta possibile, non muta il mondo.
7. Risposte: filtrare template attivi e autorizzati, applicare precedenza allenatore/generale già esistente, poi selezionare la soglia con pokelar_module_response_tier. Esempio: 6 successi, soglie 0/1/2/3/4/5/8 → 5; se solo 0..4 → 4. Fallimento sotto difficoltà → 0 o nessuna risposta se non presente. Politica proposta, non nuova regola di gioco: selezione sui successi effettivamente dichiarati/ottenuti senza sommare automatici alla soglia informativa finché non concordato. La soglia non è un permesso di disclosure. Il template 0 deve essere neutro; dati specifici e riservati solo da proiezione autorizzata del dominio. Nessun dato inventato o sovrascrittura automatica dei template personalizzati.
8. Q06: il risultato non applica conseguenze. Master applica solo gli effetti approvati con Entità/Inventario/ARCHIVE, revalidando condizioni; lettura già autorizzata non necessita nuova conferma a ogni click. Nessun lock durante attesa, nessuna duplicazione, niente UT per REPAIR esplorativo; AS-Q04 resta da chiudere. Non aggiungere code/ledger/tabelle parallele. R06 sinergie rinviate.

## Uso sintetico del backend
```php
// Solo esempio: $trial viene dal tentativo autorizzato, NON dal body client.
$trial = ['method'=>'roll','pool'=>5,'difficulty'=>3,'formula'=>'Prova concordata'];
$input = ['mode'=>'physical','faces'=>[1,2,4,5,6]];
$roll = pokelar_module_resolve_roll($trial, $input, 'pokelar_battle_roll');
$tier = pokelar_module_response_tier([0,1,2,3,4], $roll['successes'], $roll['passed']);
// $tier = 3; non significa che il mondo sia già stato modificato.
```
Questo esempio non è stato eseguito contro il backend reale. Integrazione server e autorizzazioni vanno validate dopo R01/R03/R04.

## Test riproducibili
Dalla directory docs/modules/prototype:
```sh
php -l module_core.php
php -l test_module_core.php
php test_module_core.php
out=$(mktemp -d)
tsc --strict --target ES2020 --module commonjs --outDir "$out" moduleRollInput.ts
node test_moduleRollInput.cjs "$out/moduleRollInput.js"
rm -rf "$out"
```
Eseguiti localmente il 7 dicembre, PHP 8.4.24 e Node 22.16.0 con tsc disponibile: sintassi PHP OK, 47/47 controlli PHP, TypeScript strict OK, 22/22 controlli Node. Totale 69 controlli isolati nuovi, distinti dai 10 precedenti world_facts e dagli scenari di accettazione non eseguiti. Hash Git dei quattro sorgenti verificati contro i file testati:
- module_core.php e545e66a1c6578bb2499cafbcd8de54eba2adb06
- test_module_core.php fbf918698c14ab8e88f4254447b7121f1027b788
- moduleRollInput.ts 997fffb01a141aead81544b861471b2050bcab18
- test_moduleRollInput.cjs df17c4e062ef687d807298f5198cf173c7752d5c

Limiti: ambiente senza mbstring/MariaDB; nessuna integrazione col resolver reale, HTTP, React, persistenza, replay, ACL, lock, media o test browser. Queste funzioni non sono una barriera di sicurezza autonoma. Rieseguire suite di R01 e R04 con i consumer reali e i contratti finali; mantenere i 31+15 scenari già documentati. Nessun SQL, modifica runtime, nuovo ramo, sinergia o deploy.
