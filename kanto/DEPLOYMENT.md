# PokéLar Kanto — installazione separata

Il branch `Kanto` contiene il runtime PokéLar 3.0 basato su main 0f62d77 e conserva integralmente il pacchetto FRLG originale in questa cartella. Non importare automaticamente dati candidati, trigger o proposte tecniche. Nessun dato di Monte Argento è cancellato o importato da questa preparazione.

## Cloudways

1. Creare una **nuova applicazione Cloudways**, associata a `kanto.coronaclaudio.com`, con SSL. Un semplice dominio aggiuntivo della vecchia applicazione NON separa database, upload e configurazione.
2. Creare un database e un utente DB distinti. Importarvi una copia del database attuale. Non utilizzare le credenziali DB dell'applicazione Monte Argento.
3. Configurare il nuovo `pokelar-config.php` esterno alla webroot con le credenziali del nuovo DB, un nuovo `SESSION_SECRET` casuale e un `UPLOADS_DIR` privato dedicato. Il file va copiato dal template `public/api/config.example.php` e completato sul server: non committare segreti.
4. Se si vogliono mantenere visibili i media del DB copiato, copiare anche gli upload nella cartella privata della nuova applicazione, preservando i percorsi relativi. Il dump SQL da solo non contiene i file.
5. Aggiungere `https://kanto.coronaclaudio.com` alle origini JavaScript autorizzate del client Google OAuth utilizzato e configurare lo stesso client ID nel backend. Nessun cambio di privilegi tramite email o client.
6. Deployment Git Cloudways: repository PokeLar, branch **deploy-kanto**, percorso **public_html/**; webroot dell'applicazione **public_html/dist**. Non selezionare deploy: quello continua a seguire Monte Argento/main.
7. Il workflow `deploy-kanto.yml` compila esclusivamente `Kanto` e pubblica `deploy-kanto`. Dopo la build verde eseguire Fetch/Pull su Cloudways. Non serve npm sul server.
8. Verificare che il login e la campagna utilizzino il DB nuovo prima di effettuare pulizie. La copia del DB conserva utenti, ruoli e campagne: non crea automaticamente una campagna Kanto. Nome e dati si possono poi sistemare solo nell'installazione nuova.

## Stato delle mappe e successivo import

Il pacchetto censisce 295 luoghi, 253 mappe fisiche, 527 POI e 993 collegamenti candidati. NON contiene PNG versionati. `data/maps.json` e `data/image_catalog.json` contengono riferimenti e dimensioni, non asset pronti da servire.

Dalla cartella `kanto/`, seguire README.md per recuperare/revisionare le immagini; eseguire `python3 scripts/validate_pack.py --help` per le opzioni e la verifica con immagini obbligatorie prima dell'import. Gli asset privati e i report locali rimangono esclusi da Git tramite `.gitignore`.

L'import SQL dei luoghi non è ancora eseguito né generato: va costruito sul DB Kanto effettivo dopo la pulizia, con associazioni ID canoniche e coordinate verificate. Gli accessi candidati, ascensori e alias devono rispettare `data/topology_review.json`; non considerarli tutti già giocabili. Associare i PNG tramite media privati `location_image`, con dimensioni reali, senza URL pubblici o hotlink.

I file di dati e gli script offline non vengono copiati nella webroot dal build. Mappe e POI verranno caricati nel DB solo con l'import esplicito successivo. Lo stile delle mappe sarà FRLG; l'interfaccia resta quella SILPH approvata.

## Aggiornamenti

Gli aggiornamenti futuri di main non entrano automaticamente in Kanto: integrarli intenzionalmente in questo branch, compilare e pubblicare su deploy-kanto. Non unire Kanto in main per pubblicarlo. Nessuno script di questa preparazione si collega a un database o esegue cancellazioni.
