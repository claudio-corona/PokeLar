# STATUS e ACCESS — integrazione minima
7 dicembre 2026. Runtime baseline 3d1639b76ff0a2d1e677357e7620b6295a6f3456. Regia consultata a 5cf67e06d66f378d53dd7ab0b7e37fb26ad70efc. Nuove decisioni utente: STATUS batteria diminuisce col tempo, solo PG, Master può aumentare carica individuale a comando; ACCESS tre livelli di sicurezza, sempre presente nel pannello Moduli del PG e livello visibile. Nessuna modifica runtime, SQL, merge o deploy. Non riaprire scope precedente né creare sistemi paralleli.

## MOD-19 — batteria STATUS
### Audit
- PokelarChassis.tsx:746,884: due indicatori fissi 98%. Sostituire entrambi con lo stesso valore effettivo, non introdurre un secondo stato React indipendente.
- campaign_time.php:156–220 pokelar_campaign_change gestisce transazione, campaign_hour, campaign_time_revision, avanzamento monotono a blocchi di 8h, revisione attesa, nessuna variazione con combattimenti attivi/sospesi. Primo set non consuma sazietà arretrata; feed lascia ora invariata. Riutilizzare questo clock.
- schema.sql trainers: nessuna colonna batteria nella definizione baseline; db_ops.php:1234 ss. trainer bundle e TrainerStatus; campaignHour nel bundle attualmente valorizzato solo per alcuni effetti con scadenza, non utilizzarlo per sottrarre carica nel client.
- admin_routes.php:1910 ss. GET /admin/modules restituisce Dispositivi PG non archiviati; MasterModules.tsx:137–190 PlayerDevices e TrainerModules.tsx sono gli editor esistenti. Aggiungere comando individuale lì, non nuova dashboard.

### Regole e proposta
Approvato: consumo soltanto PG, trascorrere tempo di campagna, comando Master individuale. Non diminuire durante tempo reale, polling, apertura app o uso dei moduli. Proposta iniziale: 8 punti percentuali ogni fase di 8 ore, 100% iniziale (mai 98% fittizio), clamp 0..100. Consumo configurabile come policy condivisa se necessario, non nuova UI globale obbligatoria. Nessun consumo per UT o azione. Esempio 100→92→84→76 in un giorno; dopo 72h 28%; a 104h 0% con aggiornamenti a fasi. Soglie visuali proposte 30% e 15%. A 0% avviso senza blocco automatico, finché utente non approva conseguenze: non introdurre spegnimento o negazione di ACCESS/COM/DEX/battaglia. Nessuna ricarica automatica con pasto/riposo, nessun nuovo oggetto di ricarica obbligatorio. Impostazione assoluta 0..100, scorciatoie +10/+25/100%; eventuale -10% e slider come controllo Master, non giocatore. Modifiche a una persona non cambiano altri PG.

### Contratto e dati candidati
Una fonte persistente per dispositivo PG, proposta semplice: trainers.battery_percent nullable integer 0..100 (PNG non applicabile/null), oppure campo nell'unico stato dispositivo già introdotto dalla regia. Non aggiungere entrambe le rappresentazioni. Migrazione additiva con default iniziale solo per PG, non retroattiva, idempotente e senza reset delle cariche preesistenti; nuovi PG inizializzati secondo policy, duplicazioni/riattivazione e passaggi tipo PG/PNG da testare, archiviati non consumano. Schema definitivo da coordinare. API proietta batteryPercent per proprio PG e Master; nulla/non configurato mostrato come non disponibile, mai 98% o 100% inventati dal client. Aggiornamento al clock commit e alle modifiche Master tramite refresh/live già esistente.
Nel ramo di avanzamento effettivo (old non null, new>old) aggiornare PG non archiviati una volta per differenza di fasi, nella stessa transazione e lock order approvato. Non richiamare da pokelar_campaign_hunger (rischio dipendenza dal pasto) né creare nuovo scheduler. Prima inizializzazione, feed e retry senza avanzamento non consumano. Usare aritmetica signed/clamp, aggiornamento atomico. Per carica Master, comando master-only con validazione trainer_type PG, non archiviato, intero 0..100; concorrente con clock usare ordine lock condiviso e revisione/valore atteso, nessun lost update. Impostazione assoluta ripetibile, log prima/dopo e attore secondo audit corrente. Se modifica permessa durante battaglia, non avanzare clock né mutare lo stato combattimento. Nessun write da bundle/player. Non modificare la funzione del clock per consentire avanzamento mentre si combatte. Nessun SQL predisposto.
Dati storici prima della feature non producono scarica arretrata. Il helper puro device_rules.php calcola solo il delta di fasi; non è una strategia DB o autorizzazione. Rate 8 è candidato, passato esplicitamente nei test.

## MOD-20 — ACCESS livello di sicurezza
### Audit
- modulesData.ts:26–42 ACCESS è BASE_MODULES, credenziali autorizzate, non hacking.
- schema.sql: module_definitions e trainer_modules già prevedono livello, slot nullable, unique trainer/modulo.
- db_ops.php:157–169 pokelar_equipped_module_level esige slot; ACCESS base NON deve usare questa verifica. :171–213 pokelar_trainer_module_config tratta tutti i moduli non NERO come installabili: inserire una riga ACCESS senza adattamento la rende installabile.
- admin_routes.php:11–51 pokelar_admin_store_trainer_modules elimina tutte le righe e le ricrea da slot/unlocked; ACCESS si perderebbe se assente dal payload. Salvataggi creazione e modifica PG riusano helper. :1910 ss. lista dispositivi. TrainerModules.tsx mostra slot e moduli sbloccati, MasterModules.tsx:187 esclude i preinstallati; serve riga ACCESS sempre presente, non checkbox.
- types/pokelar.ts:210 ss. PokelarConfig non contiene un livello ACCESS dedicato alla baseline.

### Regole e proposta
ACCESS preinstallato permanente, nessun slot occupato, non sbloccabile/riservato; Master imposta livello 1,2,3 per singolo PG da Moduli/Dispositivi PG e dalla scheda Moduli del PG (riuso stesso editor). Mostrare a giocatore il livello corrente, ad esempio ACCESS · LV 2 con icona chiave, nella UI dispositivo/Status. Niente modifica del giocatore. Proposta iniziale LV 1 standard, LV 2 riservato, LV 3 alta sicurezza; etichette descrittive non implicano nuove fazioni/permessi. Soglia configurabile nelle azioni ACCESS delle Entità, soltanto quando serve; LV 3 soddisfa 1–3, LV 2 soddisfa 1–2, LV 1 soddisfa 1. Nessuna nuova categoria entità, nessuna soglia obbligatoria su ogni porta. Livello sufficiente = requisito credenziale soddisfatto, NON apertura, sblocco, accesso a file o bypass automatico. Rispettare password/PIN/oggetto, ACL, visibilità, presenza E16 e ENT-Q06 Master per nuove conseguenze. Accesso già autorizzato consultabile senza nuova conferma. Nessuna prova per il semplice confronto numerico. NERO mantiene policy distinta e installazione obbligatoria, non è un ACCESS LV4.

### Contratto e salvataggio
Proposta riuso trainer_modules con definizione ACCESS, riga unica per PG, is_unlocked=1, equipped_slot=NULL, level 1..3. Campo API dedicato accessLevel in PokelarConfig (nessuna seconda fonte DB). Non aggiungere ACCESS a installableModuleIds o installedSlots. Lettura distingue assenza legacy da valore reale; migrazione/init idempotente con default LV1 solo dopo approvazione, non assegnare livelli alti automaticamente. Dati non validi falliscono chiusi, nessun livello 3 per default. Helper accessLevel separato dal livello equipaggiato. Il comando Master accetta interi 1..3; modificare riga solo in transazione e verificare stato PG. Salvando gli altri moduli, preservare ACCESS e livello preesistente anche se client legacy omette accessLevel; non ricrearlo sempre a 1. Rifiutare ACCESS negli slot e input player di livello; migrazione/compatibilità writer da coordinare con R00/R04. Se mantenuto delete/reinsert attuale, acquisire valore preesistente sotto lock prima del delete e reinserire atomico; meglio aggiornamento circoscritto ove già previsto dal refactor. Configurazioni globali non devono rimuovere ACCESS base inavvertitamente. Proiezioni per player non espongono soglia di entità segrete.
Il helper puro pokelar_device_access_level_met è solo confronto numerico; il chiamante verifica attore, credenziale, requisiti e autorizzazioni. Non crea grant o receipt. Per i livelli richiesti, riutilizzare policy Entità; non codificare secondo schema di sicurezza. Se livello scende tra richiesta e applicazione, rivalidare prima di ogni nuova conseguenza. Diritti ARCHIVE già acquisiti restano sotto ACL indipendenti.

## Scenari di integrazione da eseguire
| ID | Scenario | Atteso |
|---|---|---|
| BA01 | PG 100%, prima ora impostata a giorno avanzato | 100, nessuna scarica retroattiva |
| BA02 | PG, PNG e archiviato; avanzamento una e tre fasi | Solo PG attivi consumano, una volta per fase |
| BA03 | Feed, stessa ora, replay, revisione stantia | Nessuna ulteriore scarica |
| BA04 | Carica 2%, salto multiplo | Zero, no underflow; zero visualizzato come zero |
| BA05 | Master imposta 100% su A mentre B resta 28% | Solo A cambia; successivo avanzamento dal nuovo valore |
| BA06 | Due richieste concorrenti clock e ricarica | Nessun lost update, ordine transazionale verificabile |
| BA07 | Player tenta modificare carica, Master tenta PNG o valore fuori range | Rifiuto; nessun effetto |
| BA08 | Reload, altro dispositivo, header mobile/desktop e STATUS | Un'unica carica persistente; no placeholder 98% |
| BA09 | Combattimento attivo o rollback clock | Nessun consumo illegittimo; clock invariato |
| BA10 | Install/upgrade ripetuto e duplicazione PG | Nessun reset indesiderato, default solo nuovo stato |
| AC01 | PG con tre slot occupati | ACCESS presente fuori slot, tutti e tre restano disponibili |
| AC02 | Master livello 1/2/3, reload e save moduli | Livello persistente e visibile nel dispositivo |
| AC03 | Salvataggio legacy omette livello | Livello esistente conservato, non riportato a 1 |
| AC04 | Player invia livello 3 o ACCESS in slot, Master invia livello 0/4 | Nessun elevamento illegittimo |
| AC05 | Matrice 1–3 vs requisito 1–3 | Comparazione coerente, nessun altro requisito ignorato |
| AC06 | Livello alto ma password errata/luogo diverso/file non autorizzato | Nessun bypass o rivelazione |
| AC07 | Downgrade prima conferma Master | Rivalidare nuova conseguenza; niente applicazione indebita |
| AC08 | Livello sufficiente e nuova apertura | Seguire Entità Q06, non apertura diretta dalla comparazione |
| AC09 | Consultazione già autorizzata, ARCHIVE e NERO | ACL indipendenti preservate, nessun nuovo slot o sinergia |

## Codice candidato e collaudo
File prototype/device_rules.php e prototype/test_device_rules.php: PHP CLI, sintassi valida, 33/33 controlli isolati passati il 7 dicembre 2026, inclusi progressione, saturazione, tipi, primo set, rate configurabile, input invalidi, salto enorme e matrice ACCESS 3x3. Eseguire php prototype/test_device_rules.php da docs/modules. Hash Git sorgenti testati: 85d10e9b771b52fb5bfbc0e9a12cfa5733363c4d e 0752f3ebc4f1e608b70ba3084ec124712c725752. Nessun MariaDB, HTTP, UI, concorrenza reale o migrazione collaudati; i 19 scenari precedenti non eseguiti. Dipendenze Tempo, Console Master, Moduli, Entità e Luoghi. La regia sceglie fase e ordine, nessuna modifica alle altre cartelle. Valori iniziali e regola a zero da approvare; nessun blocco automatico per batteria e nessun nuovo sistema di sicurezza indipendente.
