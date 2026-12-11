# PokéLar — Kanto (pacchetto dati FRLG)

Branch autonomo di **soli dati e strumenti offline**, non ramo runtime e non da unire in `main`. Fonte geografica: Pokémon Rosso Fuoco / Verde Foglia, `pret/pokefirered` commit `ce6406d8c2eaf46d543c8a2606de0c3cb1951982`. Il mondo comprende Kanto, non il Settipelago; escluse le mappe di link multiplayer e gli interni `Unused`, inclusa come variante da revisionare `SaffronCity_Connection`. Nessun dato di Monte Argento, nessun workflow, credenziale, ROM o file grafico originale distribuito.

## Contenuto

| File | Funzione |
|---|---|
| `data/manifest.json` | Fonte fissata e perimetro |
| `data/locations.json` | 295 luoghi con nomenclatura italiana revisionata, 253 mappe fisiche e 42 nodi organizzativi |
| `data/maps.json` | 253 associazioni univoche, dimensioni esatte, layout originali, percorso PNG locale e riferimento al catalogo immagini |
| `data/image_catalog.json` | 253 schede fonte immagini FRLG esistenti, dimensioni attese, candidati e stato di allineamento |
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
| `scripts/fetch_existing_maps.py` | Recupero locale di immagini esistenti, cache, report, anteprime e applicazione review esplicita |
| `scripts/render_maps.py` | Fallback opzionale: non è più il metodo principale |
| `scripts/validate_pack.py` | Controlla copertura, gerarchia, coordinate, riferimenti, asset opzionali/obbligatori |
| `scripts/build_staging.py` | Prepara un JSON inerte per un futuro importatore, senza API/SQL |
| `tests/test_renderer.py` | Test sintetici per formato tile, maschera, immagini e coordinate |

## Immagini esistenti: catalogo e recupero locale

Su richiesta del Master, non si rigenerano le mappe da tile: si usano le immagini esistenti di Rosso Fuoco / Verde Foglia. Fonti: [Bulbagarden Archives](https://archives.bulbagarden.net/wiki/Category:FireRed_and_LeafGreen_maps), [VGMaps](https://vgmaps.de/maps/gba/pokemon-firered-and-leafgreen-versions), [atlante VGMaps con dimensioni](https://www.vgmaps.com/Atlas/GBA/index.htm), [The Spriters Resource](https://www.spriters-resource.com/game_boy_advance/pokemonfireredleafgreen/).

Il catalogo contiene una riga per ciascuna delle 253 mappe:
- 83 immagini singole candidate con dimensioni pubblicate identiche alla griglia;
- 29 candidati che riusano layout condivisi (negozi, centri, varchi);
- 54 immagini da allineare;
- 4 mappe da separare da immagini composite;
- 82 mappe con una pista verso schede/raccolte, ma senza immagine singola identificata;
- 1 variante specifica (SaffronCity_Connection) da trovare.

Le 253 scene corrispondono a 180 layout originali, con 15 gruppi di layout condiviso (73 istanze aggiuntive). `layoutGroups` registra i riferimenti verificati a layoutId, file layout, dimensioni e mappe. Riutilizzare soltanto lo sfondo già revisionato, mai PNG, oggetti, eventi, modifiche dinamiche o Fog of War tra due scene.

La compatibilità delle dimensioni dichiarate non prova ancora la compatibilità delle coordinate. Gli URL e i titoli derivano dagli indici pubblicati; non sono file binari scaricati né verificati visivamente. Il container non risolve il DNS degli archivi e il tentativo di download tramite browser del PNG/WEBP campione non è riuscito. Nessuna grafica viene pubblicata su GitHub: controllare i diritti e utilizzare solo copie autorizzate.

Per il recupero sul proprio PC con connessione Internet (Python 3.10+):

```bash
git clone --branch Kanto --single-branch https://github.com/claudio-corona/PokeLar.git Pokelar-Kanto
cd Pokelar-Kanto
python -m pip install requests beautifulsoup4 Pillow
python scripts/validate_pack.py
python scripts/fetch_existing_maps.py --download --only PalletTown Route1 ViridianCity
python scripts/fetch_existing_maps.py --download --all-candidates
```

Il recuperatore usa le pagine degli archivi e segue i link immagine espliciti, senza indovinare URL di file. Se una pagina cambia struttura o nega accesso, registra l'errore nel report e non aggira il blocco. Riusa la cache per le fonti condivise. Salva i file originali in `private-assets/source-images/`, i PNG candidati di dimensioni compatibili in `private-assets/map-candidates/` e il report (anche per gli errori) in `private-assets/download-report.json`. Le schede composite e i risultati non allineati non diventano PNG di scena automatici. La copertina geografica è una fonte distinta, non una scena fisica.

Prima di passare una mappa a `private-assets/maps/`, verificare visivamente porte, scale, griglia, presenza di sprite/etichette e origine dei pixel. `--apply-review` accetta un JSON locale contenente un elenco di record approvati. Esempio di formato (valori illustrativi, sostituire tutti i placeholder con evidenza reale):

```json
[
  {
    "mapId": "map:PalletTown",
    "sourceFile": "NOME_FILE_DAL_DOWNLOAD_REPORT.png",
    "sourceSha256": "SHA256_DAL_REPORT",
    "sourceUrl": "https://archives.bulbagarden.net/wiki/File:Pallet_Town_FRLG.png",
    "crop": null,
    "geometryVerified": true,
    "visualReviewed": true,
    "rightsConfirmed": true,
    "reviewer": "NOME_DEL_REVISORE",
    "coordinateEvidence": "Descrizione effettiva delle porte e dell'origine della griglia verificate."
  }
]
```

`crop` può essere una lista [sinistra, alto, destra, basso] in pixel; deve essere verificata, non dedotta dalla sola differenza di dimensioni. Non si ridimensiona una mappa per forzarne la coincidenza. Se necessario, annotare una correzione di coordinate separata e non importare la scena fino alla revisione.

```bash
python scripts/fetch_existing_maps.py --apply-review private-assets/image-review.json
python scripts/validate_pack.py --require-images
```

Il validatore finale richiede tutte le 253 immagini, le dimensioni previste e la rispettiva attestazione locale di review legata allo SHA-256. Le immagini, le attestazioni e i report sono esclusi da Git tramite .gitignore. Nessun hotlink pubblico durante il gioco; rispettare storage privato, autorizzazioni e Fog of War. Il vecchio renderer è conservato solo come fallback opzionale, non va utilizzato al posto delle immagini esistenti senza nuova decisione del Master; eventuali output devono essere sottoposti alla stessa revisione locale.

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

- KANTO-03: metodo aggiornato a immagini già esistenti; catalogo 253/253 e recuperatore locale predisposto. 170 candidate selezionate, 83 ancora da identificare a livello di singola immagine. Download e validazione visiva non eseguiti per blocco rete; nessun PNG effettivamente acquisito o pubblicato.
- KANTO-04: 295 luoghi revisionati, 96 nomi aggiornati. Riferimento nomenclatura [Pokémon Central Wiki](https://wiki.pokemoncentral.it/Kanto); nomi di stanze generiche e piani sono convenzioni del pacchetto, non toponimi ufficiali.
- KANTO-05: 377 identità candidate, 394 apparizioni collegate; 335 allenatori con etichette sorgente provvisorie, non nomi localizzati verificati. 12 infermiere recuperate, Bill unificato tra due forme, due bambole non Pokémon, 36 addetti multiplayer solo riferimento. Non sono schede Pokérole complete.
- KANTO-06: 527 POI classificati, 98 ostacoli aggiunti; 5 persone recuperate da POI, 888 presenze complessive. 118 POI di ispezione generica richiedono review, così come le condizioni delle porte. Nessun automatismo.
- KANTO-07: 97 offerte revisionate; prezzi ufficiali Corebook pp.117–126 dove verificati. MT di terza generazione: [elenco](https://wiki.pokemoncentral.it/Elenco_delle_posizioni_delle_MT_e_delle_MN_%28terza_generazione%29). Nessun item ID del catalogo PokéLar assegnato.
- KANTO-08: 360 tabelle adattate, 91 specie, 1124 voci aggregate; Master sceglie incontro e scheda.
- KANTO-09: preparazione offline, validatore esteso e bozza metadati; 7223 controlli JS sui dati del branch senza anomalie segnalate. Il nuovo validatore Python e l'export non sono stati eseguiti su checkout reale; writer DB e importazione restano bloccati fino a immagini, configurazione Master e prerequisiti CAM/R03/R04-Dist verificati. Nessun merge/deploy.

Audit catalogo immagini: 253 ID univoci e corrispondenti a maps.json; mantenute dimensioni, percorsi e coordinate originali. I nuovi script di acquisizione non sono stati collaudati sui siti reali in questo ambiente; la struttura delle pagine e la disponibilità delle immagini vanno verificate con il pilot. Le vecchie dichiarazioni di audit del dataset non equivalgono a un controllo visivo delle immagini.
