# PokéLar — Luoghi: piano di test e accettazione

> Revisione documentale 1.1: applicare [DECISIONI.md](DECISIONI.md) A1–F20, approvate il 6 dicembre 2026. Le specifiche tecniche restano proposte da validare.

> v0.1 | 6 dicembre 2026 | Scenari da eseguire, non risultati di esecuzione.
> Fonti: [LUOGHI.md](LUOGHI.md) §14, [AUDIT.md](AUDIT.md) §8, [DATABASE.md](DATABASE.md) §14, [API.md](API.md), [REGOLE.md](REGOLE.md), [INTERFACCIA.md](INTERFACCIA.md).

## 1. Ambiente e metodo

Testare su MariaDB temporaneo isolato e backend PHP di test; mai sulla campagna reale. Verificare e riutilizzare i pattern di `tests/module_synergies.py` (fixture MariaDB su socket privato, migrazione ripetuta) e `tests/battle_targets_balls.php`. Codex sceglie i nomi degli script coerenti col repository, documenta comandi effettivi e dipendenze; le suite esistenti non vengono sostituite. Test API mediante sessioni reali di fixture e ispezione JSON, non soltanto UI. Test UI su desktop e touch/PWA, su due account distinti. Verificare DB dopo ogni mutazione e dopo ricarica. Usare dati sintetici, non segreti o credenziali reali. I casi su default tecnici proposti vanno adeguati alle decisioni D02–D10 prima di essere resi vincolanti.

## 2. Fixture minima riproducibile

Esempio non canonico (ID assegnati dal setup, non imposti in produzione):

| Entità fixture | Dato |
|---|---|
| Master M; PG A, PG B; account revocato C | Sessioni distinte. A senza modulo MAP, B con MAP/CAMERA dove previsto dal test. |
| Luogo L1 | Edificio di prova, pubblicato, due mappe P0/P1 con immagine sintetica 1600×900. |
| Sottoluoghi L1a, L1b, L1c | Corridoio, deposito, stanza segreta; poligoni non sovrapposti, più caso apposito di sovrapposizione. |
| Luogo L2 | Rifugio senza planimetria. |
| Luogo L3 | Bozza non pubblicata. |
| Luogo legacy L4 | map_image_url e camera_image_url distinti, uno o più loot, uno già raccolto. |
| PNG N, Pokémon selvatico W | Identità reale riconoscibile solo dal Master; A unknown, B identified, poi hidden. |
| Pokémon A1/A2/A3 | Squadra A: ball, follow, stay; riserva A4 per rifiuto. |
| POI Cassa Q | Due loot, uno disponibile; stato autonomo, descrizione pubblica e nota Master. |
| POI Terminale T | Solo se contratto Entità disponibile; riferimento a entità reale della fixture. |
| Accessi X/Y/Z | X bidirezionale P0↔P1; Y bloccato; Z unidirezionale/nascosto verso L2. |
| Media | Originale con testo segreto leggibile nella stanza nascosta; immagine CAMERA indipendente; asset pubblico normale. |

Il PG A in L1a, B in L1b, A2 segue A, A3 rimane in un'altra stanza. Inizializzare modalità e visibilità esplicitamente; non assumere i default proposti come approvati. Nessun contenuto di Ambientazione demo necessario.

## 3. Archivio, editor e migrazione

| ID | Azione | Accettazione |
|---|---|---|
| LOC-DB01 | Creare luogo con solo nome; aprirlo senza mappa | Successo, altri campi facoltativi, vista narrativa. |
| LOC-DB02 | Creare stanze omonime sotto padri differenti | ID/slug distinti, nessuna sovrascrittura. |
| LOC-DB03 | Impostare parent inesistente, auto-parent o ciclo; due cambi padre concorrenti | Rifiuto e gerarchia intatta. |
| LOC-DB04 | Aggiungere due mappe allo stesso luogo e poligoni di sottoluogo | Associazioni coerenti; nessuna duplicazione scheda stanza. |
| LOC-DB05 | Coordinate parziali/fuori range; poligono degenerato/autointersecante; mappa estranea | Validazione server, nessuna riga incoerente. |
| LOC-DB06 | Posizionare un POI senza mappa e uno su mappa del padre | Persistenza valida, nessuna coordinata obbligatoria se non grafica. |
| LOC-DB07 | Tentare eliminazione luogo/mappa/POI referenziato | Conflitto leggibile; nessuna perdita di loot, schede, richieste. |
| LOC-DB08 | Migrare snapshot legacy con mappe pubbliche/segrete/vuote e loot raccolto | ID e contenuti preservati, nessun inventario aggiunto, mappe importate una volta, originali protetti. |
| LOC-DB09 | Ripetere migrazione dopo modifica della mappa importata | Nessun duplicato, modifica non sovrascritta. |
| LOC-DB10 | Fresh install vs upgrade e schema incompleto | Schema coerente; funzioni nuove non attive senza prerequisiti; migrazione ripetibile. |
| LOC-DB11 | Tentare doppia posizione dello stesso soggetto o riga con entrambi i riferimenti | UQ/XOR, nessun marker duplicato. |

## 4. Live, movimento e Pokémon

| ID | Azione | Accettazione |
|---|---|---|
| LOC-L01 | Master osserva L2 mentre A/B sono in L1; divide party | Posizioni persistenti immutate dal solo cambio vista. |
| LOC-L02 | Movimento libero di A su punto valido | Posizione e follower aggiornati atomicamente; B e stay invariati. |
| LOC-L03 | Movimento request; Master approva, poi ripete approvazione | Prima posizione invariata; poi unica applicazione. |
| LOC-L04 | Movimento locked via UI e POST diretto | Nessuna mutazione; Master può spostare. |
| LOC-L05 | Override B e modifica di gruppo | Risultato conforme alla precedenza approvata; nessun override ambiguo. |
| LOC-L06 | Stessa requestKey ripetuta, poi payload diverso | Esito originale senza doppio movimento; payload diverso in conflitto. |
| LOC-L07 | Richiesta pendente, Master cambia posizione o blocca, poi approvazione tardiva | Rivalidazione, nessun movimento obsoleto. |
| LOC-L08 | PG prova a muovere altro PG o selezionare ID non autorizzato | Rifiuto, DB invariato. |
| LOC-L09 | A1 Esci, Seguimi, Resta qui, Vai lì, Rientra | Stati e marker coerenti a ogni passo, nessuna modifica a proprietà/HP/slot/ball assegnata. |
| LOC-L10 | A cambia piano con A2 follow e A3 stay | A2 segue; A3 rimane; A1 in ball assente. |
| LOC-L11 | PG comanda Pokémon altrui, selvatico o riserva | Rifiuto secondo policy della squadra attiva. |
| LOC-L12 | Richiamo/follow da altro luogo; comando in modalità locked/request | Gestione Master e policy approvata, nessun teletrasporto remoto non autorizzato. |
| LOC-L13 | Master rimuove PNG/Pokémon dalla scena | Nessun marker, scheda preservata. |
| LOC-L14 | Ricarica, due dispositivi, rete persa/ripristinata | DB autorevole; nessuna scrittura offline o duplicazione; revisione aggiornata. |

## 5. Sicurezza e visibilità

| ID | Azione | Accettazione |
|---|---|---|
| LOC-S01 | Anonimo, pending, revocato, PG senza assegnazione su API e media | 401/403 o risposta non rivelatrice; nessun dato riservato. |
| LOC-S02 | PG invoca rotte Master o passa viewerTrainerId altrui | Rifiuto; identità ricavata dalla sessione. |
| LOC-S03 | N unknown per A, identified per B | Ispezionare JSON: A non ha nome reale, sprite, ID scheda, owner o metadati identificativi; B solo campi autorizzati. |
| LOC-S04 | N hidden per A; area e POI nascosti | Nessuna riga, ID, geometria o segreto; note Master assenti. |
| LOC-S05 | Accesso segreto e destinazione non nota | Nessun nome, ID o breadcrumb segreto; richieste per ID indovinato non rivelatrici. |
| LOC-S06 | Tentare download originale via URL legacy, asset ID, storage, cache e route MAP/CAMERA | Rifiuto; nessun bypass; immagine PG realmente redatta e header privati. |
| LOC-S07 | Revoca durante polling, cambio account, logout, preview Master | Nuova vista corretta, blob revocati; preview uguale alla proiezione PG (non filtro CSS). |
| LOC-S08 | Consultare altra mappa nota da lontano tramite MAP | Disponibile solo con MAP; non in Luoghi/ARCHIVE. Nessun movimento, marker live remoto o raccolta. |
| LOC-S09 | Poligoni sovrapposti, sfondo non rivelato | Policy redazione concordata; pixel segreti mai ricevuti, coordinate immagine coerenti. |
| LOC-S10 | Cambiamento segreto non autorizzato | Nessun dettaglio inferibile dal payload/revisione globale pubblica; token descrive la vista autorizzata. |

Per S06 usare un segreto grafico sintetico e controllare i byte dell'immagine, non limitarsi a osservare il CSS. Controllare anche eventuali cache HTTP/CDN e service worker reali in staging. Non promettere revoca retroattiva di file già ottenuti.

## 6. Accessi, POI, loot e integrazioni

| ID | Azione | Accettazione |
|---|---|---|
| LOC-I01 | Percorrere accesso bidirezionale in entrambe le direzioni | Arrivo corretto, un'unica riga/stato. |
| LOC-I02 | Percorrere link bloccato, nascosto o unidirezionale al contrario | Rifiuto, nessuna posizione cambiata. |
| LOC-I03 | Accesso richiede Master; cambia stato mentre pendente | Rivalidazione; nessun trasferimento non autorizzato. |
| LOC-I04 | Esamina POI, modifica stato Master, ricarica | Descrizione/stato consentiti e persistenza. |
| LOC-I05 | Due PG richiedono stesso loot, Master approva entrambi/retry | Nessuna assegnazione prima dell’approvazione; una sola assegnazione in BORSA, stato e raccoglitore coerenti. |
| LOC-I06 | Loot remoto, POI nascosto; tentativo correzione flag Master | Rifiuto raccolta; correzione senza duplicazione involontaria secondo D07. |
| LOC-I07 | POI rimanda a documento senza assegnazione | Nessun accesso ARCHIVE implicito. |
| LOC-I08 | POI collegato a generatore/porta; cambio stato mediante Entità | Un solo stato effettivo, invalidazione vista; da eseguire dopo D04/D09. |
| LOC-I09 | Modulo compatibile/incompatibile, sinergia operativa | Riutilizzo motore esistente, nessuna nuova risposta parallela o accesso non autorizzato; dopo contratto. |
| LOC-I10 | MAP/CAMERA su mappe migrate e autorizzate | Compatibilità, nessuna esposizione immagine originale riservata. |
| LOC-I11 | Combattimento avviato/concluso, cattura/fuga/cambio proprietario | Verificare ciascun esito D15; dopo contratto D05, senza alterare regole battaglia. |

## 7. Interfaccia e regressioni

| ID | Azione | Accettazione |
|---|---|---|
| LOC-U01 | A senza MAP apre Luoghi su desktop e smartphone | Sezione disponibile, nessuna dipendenza dagli slot. |
| LOC-U02 | Zoom, pan, resize, cambio orientamento e pinch | Marker/poligoni allineati; nessun movimento durante gesto. |
| LOC-U03 | Click marker, POI, accesso vs punto libero; Vai lì e Annulla | Azione contestuale corretta, nessuno spostamento PG involontario. |
| LOC-U04 | Luogo senza mappa e PG non collocato | Vista utile e messaggio chiaro, nessuna scena inventata. |
| LOC-U05 | Console Master passa da editor a live e cambia mappa | Nessuna modifica accidentale scena; party e richieste visibili. |
| LOC-R01 | Suite esistenti: battaglie, cattura, progressione, inventario | Nessuna regressione verificata rispetto ai test baseline. |
| LOC-R02 | Suite sinergie, ARCHIVE, autenticazione, MAP/CAMERA | Funzioni esistenti preservate nei limiti autorizzati. |
| LOC-R03 | Verifica sotto carico del party simulato, polling e redazione | Nessun accumulo di richieste/lock; misurare latenza, memoria e dimensioni; soglie da fissare in staging. |

## 8. Tracciabilità e gate di accettazione

I casi LOC-DB01/04/06, L01–L13, S03–S09, I01–I11 e U01–U05 coprono i requisiti LUOGHI §14. Le verifiche DB-01…20 di DATABASE e SEC/LIVE/DB/LOOT/PKM/REG/UI di AUDIT restano riferimenti storici: la presente matrice li consolida, non li cancella. Ogni esecuzione registra commit, ambiente, versione MariaDB/PHP/browser, fixture, comando, risultato, errore e riproduzione. Stato iniziale di tutti i test: **NON ESEGUITO**. I casi dipendenti da Entità/Combattimenti sono bloccati fino ai contratti condivisi, non promossi artificialmente a superati. Rilascio soltanto dopo P0 sicurezza, migrazione/recovery, criteri funzionali della fase e regressioni pertinenti superati. Non usare dati reali, token o password negli artefatti di test.

## 9. Test aggiunti/precisati con le decisioni approvate

| ID | Scenario | Esito atteso |
|---|---|---|
| LOC-V12-01 | Override singolo, blocca tutti, sblocca tutti | Tutti liberi dopo comando finale; override rimossi. |
| LOC-V12-02 | Tutti e cinque i comandi Pokémon in locked/request | Nessuna azione in locked; pending in request fino a decisione. |
| LOC-V12-03 | Accesso libero con PG free, request, locked | Passaggio diretto solo free+free valido; request pending, locked negato. |
| LOC-V12-04 | Stanza inizialmente nascosta, ingresso autorizzato, uscita e nuovo oscuramento | Rivelazione al PG entrato; stanza resta nota fino a oscuramento; contenuti segreti invariati. |
| LOC-V12-05 | Identifica soggetto, nascondi, ricolloca altrove, maschera | Identità nota persiste; nascosto assente; mascherato anonimo senza leak. |
| LOC-V12-06 | Pokémon entra in area ignota senza PG | Nessuna rivelazione automatica al PG. |
| LOC-V12-07 | Avvia combattimento da presenze; party diviso | Nessuna ricerca duplicata; partecipanti sospesi, altri proseguono. |
| LOC-V12-08 | Fine battaglia: KO, cattura, fuga PNG/Pokémon, richiamo, ancora in campo | Esiti D15, schede conservate, Master può regolare posizione. |
| LOC-V12-09 | Terminale nella stessa stanza vs stanza diversa; stessa stanza ma permesso mancante | Accesso a distanza solo nel contesto consentito; requisiti rispettati. |
| LOC-V12-10 | Interazione via Pokémon proprio presente, tentativo via Pokémon altrui | Soggetto proprio valido; esito Master/Entità; nessuna visione automatica. |
| LOC-V12-11 | Raccolta PG libero, loot visibile, POST legacy, rifiuto e successiva approvazione valida | Sempre pending prima della decisione; rifiuto nessuna modifica; approvazione unica e transazionale. |
| LOC-V12-12 | PG senza MAP consulta corrente; tenta mappa precedente via Luoghi, ARCHIVE e API | Corrente disponibile; consultazione precedente negata senza MAP. Con MAP e autorizzazione disponibile senza presenze remote. |

Tutti NON ESEGUITI. I casi trasversali richiedono accordo tecnico prima della codifica.
