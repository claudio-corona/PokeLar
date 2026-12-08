# PokéLar — Kanto (pacchetto dati FRLG)

Branch autonomo di **soli dati e strumenti offline**, non ramo runtime e non da unire in `main`. Fonte geografica: Pokémon Rosso Fuoco / Verde Foglia, `pret/pokefirered` commit `ce6406d8c2eaf46d543c8a2606de0c3cb1951982`. Il mondo comprende Kanto, non il Settipelago; escluse le mappe di link multiplayer e gli interni `Unused`, inclusa come variante da revisionare `SaffronCity_Connection`. Nessun dato di Monte Argento, nessun workflow, credenziale, ROM o file grafico originale distribuito.

## Contenuto

| File | Funzione |
|---|---|
| `data/manifest.json` | Fonte fissata e perimetro |
| `data/locations.json` | 295 luoghi con nomenclatura italiana revisionata, 253 mappe fisiche e 42 nodi organizzativi |
| `data/maps.json` | 253 associazioni univoche, dimensioni esatte, layout/tileset originali, percorso PNG locale |
| `data/details/*.json` | Metadati delle 253 mappe, con riferimenti agli eventi e hash dei file sorgenti |
| `data/links.json` | 993 accessi direzionali candidati, con coordinate normalizzate |
| `data/link_review.json` | Registro sorgente dei 29 collegamenti speciali, mantenuto per tracciabilità |
| `data/topology_review.json` | 29 collegamenti classificati, 19 piani raggiungibili tramite 3 ascensori, 7 alias di confine, audit del grafo e variante Zafferanopoli |
| `data/pois.json` | 527 punti di interesse classificati, tutti inattivi |
| `data/npc_candidates.json` | 888 presenze/eventi, non 888 PNG unici o schede Pokérole |
| `data/characters.json` | 377 identità candidate, incluse 335 presenze allenatore con nome provvisorio e 12 infermiere; 394 apparizioni collegate |
| `data/entity_candidates.json` | 155 candidati di interazione/servizio, inclusi 98 ostacoli e 12 servizi cure manuali |
| `data/loot_candidates.json` | 266 eventi associabili a raccolta, premi o oggetti nascosti; E18 sempre |
| `data/narrative_triggers.json` | 159 riferimenti a scene/triggers, non automazioni |
| `data/distribution_candidates.json` | 19 servizi candidati, 14 liste negozio e 97 offerte revisionate rispetto a Pokérole 3.0 |
| `data/encounters.json` | 360 tabelle FRLG originali, 66 mappe, due edizioni, metodi originali |
| `data/encounters_pokerole.json` | 360 tabelle narrative aggregate, 91 specie con Rank suggerito e pagina Corebook; nessun livello videogame |
| `data/validation.json` | Risultato audit e anomalie |
| `scripts/render_maps.py` | Genera PNG statici dai file grafici locali autorizzati |
| `scripts/validate_pack.py` | Controlla copertura, gerarchia, coordinate, riferimenti, asset opzionali/obbligatori |
| `scripts/build_staging.py` | Prepara un JSON inerte per un futuro importatore, senza API/SQL |
| `tests/test_renderer.py` | Test sintetici per formato tile, maschera, immagini e coordinate |

## Immagini: materializzazione locale (obbligatoria prima dell'import)

Le 253 associazioni sono già predisposte in `data/maps.json`. I PNG originali **non sono già presenti nel branch**: non è verificato il diritto di redistribuzione sul repository pubblico. Il codice non scarica o pubblica asset; usare un checkout locale dei dati sorgenti e delle grafiche per i quali si dispone dei diritti d'uso. Non occorre compilare o eseguire il videogioco, né distribuire ROM. L'origine è tracciata per ogni mappa. Per la copertina della regione, riferimento [Bulbagarden](https://archives.bulbagarden.net/wiki/File:KantoTownMap.png); per il confronto visivo [VGMaps](https://vgmaps.de/maps/gba/pokemon-firered-and-leafgreen-versions). Non assumere licenza libera per i loro PNG.

Esempio (Python 3.10+; Git, Pillow). Scaricare solo risorse autorizzate, in una cartella separata dal pacchetto. Il comando di clone della fonte è illustrativo, da eseguire dall'utente sul proprio computer:

```bash
git clone --branch Kanto --single-branch https://github.com/claudio-corona/PokeLar.git Pokelar-Kanto
cd Pokelar-Kanto
git -c core.autocrlf=false clone https://github.com/pret/pokefirered.git ../frlg-source
git -C ../frlg-source checkout ce6406d8c2eaf46d543c8a2606de0c3cb1951982
python -m pip install Pillow
python scripts/validate_pack.py
python scripts/render_maps.py --source ../frlg-source --preflight --only PalletTown Route1 PalletTown_ProfessorOaksLab
python scripts/render_maps.py --source ../frlg-source --only PalletTown Route1 PalletTown_ProfessorOaksLab
```

Verificare il risultato del pilot (dimensioni, porte, colore, animazioni non rappresentate). Per renderizzare tutte le mappe:

```bash
python scripts/render_maps.py --source ../frlg-source --preflight
python scripts/render_maps.py --source ../frlg-source --overwrite
python scripts/validate_pack.py --require-images
```

I file vengono prodotti in `private-assets/maps/<sourceMap>.png`; `.gitignore` esclude l'intera cartella, compreso il report con SHA-256. Renderer statico a 16 px/metatile, 8 px/tile, palette primaria 0–6 e secondaria 7–15, flip e sovrapposizione dei due strati; nessuno sprite attore, nessun percorso automatico. Il tileset SilphCo riusa i PNG/palette di Condominiums come dichiarato in headers.h. I tile animati o mancanti possono produrre avvisi, e le mappe con dati non supportati falliscono esplicitamente; non è stato eseguito il rendering sull'intera fonte reale in questa sessione. Controllare ogni immagine e non usare un PNG con marcatori, padding o crop diversi dalle dimensioni dichiarate: le coordinate sono centri delle celle originali. Se si usano immagini Tiled o altre immagini legittime, mantenerne geometria esatta o ricalibrare le coordinate a mano. Non usare link remoti come URL runtime di immagini riservate. Fog of War lato server, storage privato e autorizzazioni di Luoghi devono essere rispettati.

## Compatibilità Luoghi 1.0 e Campagne

Il dataset usa chiavi esterne leggibili, non ID MariaDB. Un'eventuale importazione va realizzata in seguito, dopo R03/R04-Dist e CAM, con nuova campagna creata dall'Admin, membership Master esplicita, ID/slug locali e tutti i riferimenti risolti nello stesso scope. Non duplicare campagne né copiare dati da Monte Argento. Nessun campo `campaign_id` inventato, nessun `INSERT`, nessuna migrazione automatica. `build_staging.py` richiede immagini valide e una chiave esplicita della nuova campagna, crea solo un JSON locale (non lo importa). In alternativa `--plan-only` produce una bozza metadati NON importabile anche in assenza delle immagini. I due formati e stati sono distinti.

```bash
python scripts/build_staging.py --campaign-key KANTO_NUOVA_CAMPAGNA --plan-only --out local-build/kanto-plan.json
python scripts/build_staging.py --campaign-key KANTO_NUOVA_CAMPAGNA --out local-build/kanto-staging.json
```

## Per il Master: review necessaria

- Gerarchia proposta: regioni/città/percorsi/complessi/edifici/piani. I nodi organizzativi non sono scene fisiche; un eventuale `coverMapId` è solo una copertina. Nome italiano ove noto, altri nomi generici derivati dalla fonte; non sono descrizioni narrative ufficiali complete.
- Gli accessi direzionali preservano i warp originali. Non dedurre bidirezionalità da un nome: porte, scale, teletrasporti, dislivelli e accessi condizionali vanno classificati. I bordi fra mappe hanno un ancoraggio mediano nell'intervallo comune, **non certificato percorribile**. I 29 record speciali sono classificati in `data/topology_review.json`: 24 collegamenti multiplayer esclusi e 5 uscite dinamiche per 3 ascensori. I 19 piani di destinazione sono verificati sugli script FRLG fissati nel manifest e sulle porte in `links.json`. Non diventano accessi automatici: ascensori, variante di Zafferanopoli e collegamenti bloccati richiedono configurazione Master. Il grafo statico raggiunge tutte le 253 mappe da Biancavilla ignorando condizioni e percorribilità. Nessuna autorizzazione di movimento libera preimpostata.
- Tutti i POI, presenze, Entità e loot sono candidati nascosti o inattivi, non schedati automaticamente: verificare identità (stessa persona può apparire più volte), Pokémon statici, attori condizionali, oggetti-regalo, dialoghi, posizioni fuori mappa e contenuti segreti. I 7 clone di confine senza posizione locale sono ricondotti ai rispettivi oggetti canonici con `cloneAliases`: non creare entità indipendenti. Non importare script, flag, badge, livelli, soldi o automatismi del videogioco come regole Pokérole. Le cure del Centro Pokémon restano Master, non automatiche.
- Distribuzione H1–H16: offerte originali conservate come riferimento: 72 offerte con prezzo Corebook (27 strumenti distinti), 6 MT da decidere tra TR e TM, 19 senza corrispondenza verificata. Catalogo e prezzo non confermati restano inattivi; Revitalizzante richiede stock limitato da definire (p.120). Nessun limite individuale o rifornimento automatico preimpostato; vendite e politiche da configurare. Strutture senza tabella `pokemart` rimangono disabilitate; non inventare prezzo o catalogo. H2 presenza effettiva nella stanza; E18 loot fisso e AS-02 Foraging restano distinti.
- Le tabelle incontri adattate aggregano per specie e riportano il Rank suggerito del Corebook (pp.134–183, 198); i pesi FRLG indicano composizione di riferimento, non probabilità automatica. Nessun incontro automatico e nessun nuovo sistema di livelli. Il Master assegna le statistiche usando Pokérole 3.0 e le schede esistenti.
- Non caricare la mappa master integrale nel client prima della verifica della proiezione autorizzata. I dati del branch sono di preparazione, non dati pubblicabili ai PG.

## Test e limiti

`python -m unittest discover -s tests -v`: 5 test sintetici passati localmente (composizione primaria/secondaria, bit di metatile, lunghezza invalida, metatile mancante, path e coordinate). I controlli completi del dataset sono riportati in `data/validation.json` (audit JS su dati effettivi). Nessun rendering delle 253 immagini originali effettuato, nessuna importazione reale, nessun test MariaDB/runtime/browser. I dati sono completi per le mappe censite, ma non costituiscono una campagna Pokérole pronta al gioco: mancano revisione narrativa, schede, configurazione Master degli accessi condizionali, asset materializzati e writer di importazione definitivo. L'audit complementare della topologia ha superato 84 controlli JS sui dati effettivi e sulle fonti fissate; il nuovo metadato viene incluso nello staging inerte, ma l'export completo con immagini non è stato eseguito. Branch da conservare separato; nessun merge/deploy.

## Avanzamento KANTO-03–09

- KANTO-03: preflight implementato; rendering bloccato. Il container non risolve GitHub; tre layout ricevuti dal connettore hanno lunghezze incompatibili (Biancavilla 1419/960 byte, Percorso 1 2288/1920, laboratorio Oak 613/364). Nessun PNG generato o pubblicato.
- KANTO-04: 295 luoghi revisionati, 96 nomi aggiornati. Riferimento nomenclatura [Pokémon Central Wiki](https://wiki.pokemoncentral.it/Kanto); nomi di stanze generiche e piani sono convenzioni del pacchetto, non toponimi ufficiali.
- KANTO-05: 377 identità candidate, 394 apparizioni collegate; 335 allenatori con etichette sorgente provvisorie, non nomi localizzati verificati. 12 infermiere recuperate, Bill unificato tra due forme, due bambole non Pokémon, 36 addetti multiplayer solo riferimento. Non sono schede Pokérole complete.
- KANTO-06: 527 POI classificati, 98 ostacoli aggiunti; 5 persone recuperate da POI, 888 presenze complessive. 118 POI di ispezione generica richiedono review, così come le condizioni delle porte. Nessun automatismo.
- KANTO-07: 97 offerte revisionate; prezzi ufficiali Corebook pp.117–126 dove verificati. MT di terza generazione: [elenco](https://wiki.pokemoncentral.it/Elenco_delle_posizioni_delle_MT_e_delle_MN_%28terza_generazione%29). Nessun item ID del catalogo PokéLar assegnato.
- KANTO-08: 360 tabelle adattate, 91 specie, 1124 voci aggregate; Master sceglie incontro e scheda.
- KANTO-09: preparazione offline, validatore esteso e bozza metadati; 7223 controlli JS sui dati del branch senza anomalie segnalate. Il nuovo validatore Python e l'export non sono stati eseguiti su checkout reale; writer DB e importazione restano bloccati fino a immagini, configurazione Master e prerequisiti CAM/R03/R04-Dist verificati. Nessun merge/deploy.
