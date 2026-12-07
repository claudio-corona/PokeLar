# R01 — decisioni Q1–Q3 e COM-21–25 approvati
7 dicembre 2026. Competenza Combattimenti. Documento integrativo; non cambia ordine globale della regia. Baseline audit main 3d1639b76ff0a2d1e677357e7620b6295a6f3456.

## Decisioni approvate oggi (prevalgono sui passaggi incompatibili dei documenti precedenti)
- Q1 / COM-06: perdita riparo integrale = esposto subito, inserimento nell'ordine ordinario solo al round successivo. Nessuna nuova opportunità ordinaria gratuita nel round corrente; conservare reazioni consentite, azioni spese e gestione iniziativa Master.
- Q2 / COM-07–09: flag generale manuale prevale anche sulle eccezioni automatiche (Volo/Tuono). Grant Master per singolo attacco, non reset di flag/carica; vulnerabilità solo se già prevista dalla regola automatica. Non supera altri vincoli di ammissibilità.
- Q3 / COM-08: automatizzare danni ai trainer; condizioni temporaneamente gestite dal Master. La scelta vale anche per mosse che infliggono solo condizioni: mostrare esito e indicazione esplicita di gestione Master, non scartare silenziosamente la mossa. Non inventare probabilità, tiri o immunità. Mantenere difese, PS, KO, manovre e compatibilità per gli effetti già supportati. Le condizioni automatiche umane, relativa persistenza/tick/recupero e integrazione Tempo sono rinviate, non autorizzate da R01. Il manuale pp.63,84–85 consente condizioni umane; rinvio è scelta di implementazione, non regola di gioco. Danno letale soltanto secondo regola opzionale già applicabile; nessuna attivazione implicita. Rivedere i test e i prompt COM-08 in base a questa decisione; non dichiarare l'intero supporto condizioni implementato.
- Test di accettazione aggiuntivi proposti: copertura persa fra due turni, nessun turno extra e nuovo round corretto; flag+eccezione automatica+grant, senza perdita di vulnerabilità prevista; danno+condizione e sola condizione su umano con notifica Master, nessuna scrittura su trainer_pokemon o stato umano automatico, nessun effetto fittizio. Non eseguiti in questo commit.

## COM-21 (APPROVATO) — editor guidato degli effetti del campo
Richiesta: il Master non deve indovinare il nome esatto dell'effetto. Mostrare scelte contestuali e descrizioni; mantenere libertà narrativa. Non è approvato un ampliamento delle meccaniche meteo/terreno o nuovo sistema ambientale.

### Audit statico
- BattleControl.tsx:357–399: FieldControls usa categorie fisse ma name e team liberi. Round vuoto -> omesso. Selezione bersaglio solo Pokémon attivi; protezione target/effect facoltativa, visibilità penalty 1–6. Cambio categoria non azzera automaticamente tutte le proprietà residue. Rimozione per key. Non esiste un catalogo contestuale nel pannello.
- battle_routes.php:1097–1132: field crea record generico con key di richiesta, kind/name/rounds/team/secret. Non usa i setter canonici meteo/terreno; Sostituto richiede Pokémon attivo e imposta 2 HP; protezione stage validata ma team è testo libero. 1145–1154: applica effetti di fine round, poi decrementa durata non-null. Più meteo/terreni manuali possono coesistere; il più recente viene letto e alla sua rimozione/scadenza quello vecchio può riemergere. Non assumere che sia comportamento voluto.
- battle_rules.php:334–360,463–484: meteo riconosciuto tramite slug di name; bonus dadi, difesa, riduzione e danni periodici dipendono da valori riconosciuti. Un nome non canonico può avere effetti parziali o nessuno e può oscurare un meteo valido. Copertura integrale meteo usa nomi riparo-completo/copertura-completa e team; controllare scope del singolo protetto (COM-06). Non dichiarare tutte le interazioni meteo complete.
- battle_effects.php:369–384 setter meteo rimuove i precedenti, rispetta Air Lock/soppressione e gerarchia estremi, non aggiorna durata se stesso meteo. 914–925/963–971 riconoscimento/setter terreno. Cura campo erboso legacy in rules:480–484 dipende da managed-terrain, team e proprietà; testo manuale non equivalente alla mossa.
- battle_effects.php:154–161/233–256: Riflesso/Schermoluce usano key canonica o fieldRule; Distortozona usa trick-room. Aggiungere solo name con key casuale non garantisce effetto. 335–360: pericoli entrata da fieldRule.hazard o key spikes:/toxic-spikes:, non da nome libero. 1208–1237: Blocco generico ha semantica effettiva per team/target, non equivale a Grapple. Protezioni e Sostituto hanno altre guardie: non crearli indiscriminatamente come annotazioni operative.
- Fonti regolamento: Corebook 3.0 pp.88–90 meteo; p.90 sfide ambientali opzionali. Il catalogo UI dovrà spiegare effetti normativi separandoli da quelli effettivamente automatizzati, con test e riferimenti.

### Catalogo iniziale proposto (non nuovo schema runtime)
Meteo: Sole cocente (sole-cocente), Pioggia (pioggia), Neve (neve), Grandine (grandine, alias storico bufera), Tempesta di sabbia (tempesta-di-sabbia), Desertico (desertico), Temporale (temporale), Vento misterioso (vento-misterioso). Nessun meteo = comando di rimozione, non effetto aggiunto. Durata finita o finché rimosso; nessuna durata di mossa imposta al meteo naturale.
Terreno: Campo elettrico, Campo erboso, Campo psichico, Campo nebbioso. Barriere: Riflesso, Schermoluce, altri profili canonici verificati. Copertura: 1/4, 1/2, 3/4, integrale (integra COM-06; automatismi parziali da verificare). Pericoli: Punte, Fielepunte, Levitoroccia, Rete Vischiosa ove catalogo profili supporti. Sostituto, Blocco, Protezione: selezione soggetto/lato e profilo reale; distinguere da manovre e reazioni. Visibilità: Nebbia/Buio con penalità esistente, solo dove compatibile; Altro: annotazione personalizzata distinta dagli effetti automatici; eventuale Distortozona come preset reale da verificare. Nomi italiani definitivi da catalogo attuale.

### UX e integrazione proposte
Categoria -> scelta canonica -> spiegazione, automatizzazione effettiva (automatica/parziale/manuale) -> durata -> scope consentito -> conferma. Squadre ricavate dallo stato, no input stringa arbitrario; meteo globale; target coerente con categoria e COM-08. Mostrare effetti attivi, durata, origine, scope, possibilità di rimuovere/modificare. Segreto mantiene redazione server. Annotazioni libere esplicite, senza modificatori impliciti. ID stabile/profilo effettivo lato server, etichetta traducibile, riuso motore mosse/abilità e setter canonici, nessuna seconda fonte meteo o duplicazione fieldRule. Controllare compatibilità stati legacy; non riscrivere storico e non far riapparire meteo scaduti per errore. Gestire in modo esplicito il conflitto tra controllo ambientale del Master e meteo estremo generato da mosse/abilità: proposta rispettare regole ordinarie, eventuale forzatura Master separata e loggata da approvare; non aggirare soppressioni in modo tacito. Nessuna nuova regola ambientale senza conferma.

### Test futuri, non eseguiti
F01: selezione ogni meteo, normalizzazione alias e rifiuto slug inesistente; F02: sostituzione/rimozione/scadenza senza riapparizione accidentale; F03: durata e scope coerenti, segreto non divulgato; F04: Pioggia/Neve vs modificatori effettivi, Air Lock/estremi/abilità; F05: terreno e barriera equivalenti al profilo canonico, scope corretto; F06: pericolo scatta solo nelle entrate previste; F07: annotazione senza effetti, legacy e override Master; F08: cambio categoria ripulisce proprietà non pertinenti; F09: copertura individuale e danni meteo, COM-06/Q1. Verifiche API, UI e DB da integrare secondo l'ordine della regia; COM-21 approvato. Nessun test nuovo eseguito, nessun runtime, SQL, merge o deploy in questa consegna.

## COM-22–25 — decisioni funzionali approvate il 7 dicembre 2026

L'utente ha confermato tutte le proposte COM-21–25. Le specifiche tecniche e i contratti tra domini restano da verificare; nessun ordine globale nuovo.

| ID | Requisito approvato |
|---|---|
| COM-21 | Catalogo guidato di tutte le dieci categorie degli effetti campo, compresi meteo e terreni speciali, descrizioni, scope, durata, gestione effetti attivi, annotazioni narrative separate; riuso dei profili esistenti. |
| COM-22 | Separare gli ambienti naturali dalle condizioni meteo e dai terreni speciali; selezione multipla delle caratteristiche naturali pertinenti, raggruppando le varianti per ambiente e mostrando i tipi disponibili. |
| COM-23 | Ricavare i quattro terreni speciali dalle condizioni effettivamente attive e non da checkbox ambientali indipendenti; mantenere scelta tra le fonti ambientali realmente disponibili e autorità Master già prevista. |
| COM-24 | Spiegare quali mosse usano ambiente/terreno/notte e quali effetti producono; anteprima delle varianti. Nessun bonus generale al tipo perché è stato selezionato un ambiente. |
| COM-25 | Integrazione futura con Luoghi e Tempo: proporre le caratteristiche del luogo e il momento della giornata, con possibilità di correzione per il singolo incontro. Non attivare hook cross-domain prima dei contratti stabiliti dalla regia. |

### Evidenza nel sorgente (baseline audit già indicata)
- BattleControl.tsx:322–341: settings.environment.v6 e v6Night; elenco `Object.entries(v6Environments).slice(0,12)` taglia 3 dei 15 valori e include impropriamente solo Campo Elettrico tra i quattro campi speciali.
- BattleActions.tsx: v6Environments contiene 15 varianti; il selettore mosse filtra le scelte PG tramite flag ambiente o confronto testuale con nomi effetti. Il Master può scegliere varianti non confermate.
- battle_moves_v6.php:7–12,44–50,228–254: POKELAR_V6_ENVIRONMENTS, ammissione lato server di ambiente selezionato o terreno attivo, effetto di Forzasegreta; tre dadi probabilità prima dei modificatori. Non trasformare il risultato eventuale in condizione garantita.
- battle_effects.php: pokelar_battle_effective_move usa v6Environment per tipo Naturforza (slug nature-s-power); terrain_type è la fonte per terreno effettivo, non il testo del nome in UI.
- battle_rules.php: pokelar_battle_move_healing legge v6Night per Lucelunare, con precedenza delle condizioni meteo previste. Non cambia l'orologio di campagna. tests/moves_v6.php contiene verifiche preesistenti di Lucelunare, Naturforza e Forzasegreta; rieseguire in ambiente autorizzato.
- Manuale Pokérole 3.0 p.530: scelta fra più fonti ambientali disponibili per Naturforza/Forzasegreta; Naturforza cambia tipo, Forzasegreta resta Normale e determina l'effetto aggiuntivo dall'ambiente.

### Matrice delle varianti effettive (derivata da POKELAR_V6_ENVIRONMENTS)
| ID | Ambiente / fonte | Naturforza | Forzasegreta: possibile effetto |
|---|---|---|---|
| city | Città | Elettro | Paralisi |
| city-steel | Città | Acciaio | Paralisi |
| plain | Pianura | Erba | Sonno |
| forest | Foresta | Coleottero | Avvelenamento |
| forest-poison | Foresta | Veleno | Avvelenamento |
| water | Acqua | Acqua | Forza -2 |
| mountain | Montagna | Lotta | Tentennamento |
| mountain-rock | Montagna | Roccia | Tentennamento |
| desert | Deserto | Fuoco | Scottatura, grado secondo regola esistente |
| desert-ground | Deserto | Terra | Scottatura, grado secondo regola esistente |
| snow | Ghiaccio o neve | Ghiaccio | Congelamento |
| electric | Campo Elettrico | Elettro | Paralisi |
| grass | Campo Erboso | Erba | Sonno |
| fairy | Campo Nebbioso | Folletto | Innamoramento |
| psychic | Campo Psichico | Psico | Confusione |

### Vincoli di integrazione e compatibilità
- Un solo stato canonico per meteo e terreno; i due pannelli possono mostrare gli stessi valori, non creare copie. Terrain attivo/soppresso determinato dal backend; la proiezione PG deve rispettare redazione/permessi anche nell'elenco varianti.
- Raggruppare graficamente le varianti naturali; conservare la granularità degli ID persistiti e degli incontri legacy. Non allargare silenziosamente un vecchio incontro con sola mountain-rock anche a mountain. Eventuali vecchi flag di terreno manuali: riconciliazione esplicita, senza attivare automaticamente un terreno meccanico o perdere dati storici. Non cambiare mosse di catalogo o inventare tipi.
- Luoghi è proprietario della posizione e dei dati ambientali condivisi quando il contratto sarà definito; Tempo è proprietario del clock. Nessuna inferenza vincolante da stringa location, nessun clock parallelo. Proporre impostazioni all'apertura; override locale autorizzato non scrive sul luogo o sul clock. Definire precedenza, momento di acquisizione e eventuale aggiornamento durante l'incontro con la regia; preservare il comportamento legacy finché gli hook non sono attivi.
- Non attivare nuove sfide ambientali opzionali, automatismi di copertura parziale non verificati, o forzature di meteo estremo oltre quanto approvato. Indicazione esplicita automatico/parziale/manuale. Q1–Q3 restano vincolanti, in particolare condizioni umane manuali.
- COM-21–24 appartengono al perimetro combattimenti; COM-25 è integrazione futura. Il coordinatore sceglie in quale fase inserirli; non cambiare autonomamente i sei prompt o il MASTER_ROADMAP centrale.

### Test di accettazione supplementari (specifiche, non eseguiti)
E01: tutte le 11 varianti naturali disponibili, raggruppamento comprensibile e selezione multipla; E02: mantenimento di un sottoinsieme legacy dopo apertura/salvataggio; E03: ciascuno dei quattro campi speciali attivo, sostituito, scaduto, rimosso o soppresso modifica la lista consentita senza checkbox divergente; E04: Naturforza e Forzasegreta su tutte le 15 varianti, tre dadi probabilità secondo regole esistenti, nessun bonus a mosse non pertinenti; E05: più fonti disponibili, scelta valida PG e rifiuto di fonte non disponibile, override Master nei limiti esistenti; E06: effetto segreto e autorizzazioni non divulgati; E07: Lucelunare giorno/notte e meteo, nessuna modifica campaign_hour; E08: stessi dati nei pannelli Ambiente ed Effetti del campo, rimozione senza stato residuo; E09: precompilazione da Luoghi/Tempo solo dopo contratto, override locale, assenza dati e fallback legacy. Aggiungere F01–F09 del paragrafo precedente e le regressioni V6. Nessun nuovo test eseguito in questa consegna, solo documentazione.
