# Guida al Deploy su Cloudways (PHP 8 + MySQL/MariaDB) via GitHub

Questa guida spiega come pubblicare **PokéLar** sul tuo hosting **Cloudways** usando il deployment da GitHub, sostituendo completamente Firestore e Firebase Auth con **MySQL/MariaDB**, **API PHP 8 native** e **Google OAuth puro**.

---

## 1. Requisiti dell'Applicazione su Cloudways

1. Crea (o usa) un'applicazione **PHP Custom App** sul tuo server Cloudways (PHP **8.1+**, MariaDB **10.4+** / MySQL **8.0+**).
2. Collega il repository GitHub in **Deployment Via Git** su Cloudways.
3. Imposta **Application Settings -> Webroot** su:
   ```text
   public_html/dist
   ```
   *(Dopo `npm install && npm run build`, la cartella `dist/` contiene già il frontend React compilato, il Service Worker PWA, il file `.htaccess` e tutte le API PHP sotto `dist/api/`.)*

> **Nota sul build automatico:** se su Cloudways non esegui `npm run build` manualmente via SSH dopo il `git pull`, puoi eseguire `npm run build` in locale / GitHub Action e verificare che `dist/` venga servito come webroot, oppure lanciare via SSH su Cloudways:
> ```bash
> cd ~/applications/<app_id>/public_html
> npm ci && npm run build
> ```

---

## 2. Configurazione Sicura del Database e Sessioni

Le credenziali MySQL e il segreto di sessione non vanno mai inseriti nel repository Git.

1. Copia il file modello `public/api/config.example.php` **fuori dalla webroot** (`public_html/dist`), cioè dentro `public_html/` (o nella cartella parent `~/applications/<app_id>/`) rinominandolo:
   ```text
   pokelar-config.php
   ```
   L'API PHP (`public/api/bootstrap.php`) cerca automaticamente la configurazione in quest'ordine:
   1. `../../pokelar-config.php` (due livelli sopra `dist/api/`, cioè nella root dell'app fuori dalla webroot — **scelta consigliata**)
   2. `../pokelar-config.php`
   3. `config.local.php` (protetto comunque da `.htaccess`)
   4. Variabili d'ambiente del server

2. Compila `pokelar-config.php` con i dati del pannello **Access Details -> MySQL Access** di Cloudways:
   - `DB_HOST` (`localhost` o `127.0.0.1`)
   - `DB_NAME`
   - `DB_USER`
   - `DB_PASS`
   - `SESSION_SECRET`: stringa casuale lunga almeno 64 caratteri (es. generata con `openssl rand -hex 32`)
   - `GOOGLE_OAUTH_CLIENT_ID`: il tuo Client ID OAuth Web Google
   - `MASTER_EMAILS`: `['claudio.corona.1@gmail.com']`
   - `ALLOWED_ORIGINS`: `['https://tuo-dominio-cloudways.it']`

---

## 3. Creazione delle 21 Tabelle MySQL & Cataloghi Base

1. Apri il **Database Manager (phpMyAdmin)** dal pannello Cloudways.
2. Seleziona il database della tua app e importa il file:
   ```text
   database/full_install.sql
   ```
   Questo script crea tutte le **21 tabelle normalizzate** (`campaign_config`, `trainers`, `app_users`, `trainer_skills`, `pokemon_species`, `moves`, `move_property_notes`, `abilities`, `items`, `warehouse_items`, `mensa_items`, `trainer_pokemon`, `trainer_pokemon_moves`, `trainer_pokemon_abilities`, `trainer_inventory`, `trainer_pokedex`, `module_definitions`, `trainer_modules`, `master_module_responses`, `master_dex_target`, `archive_documents`) e pre-carica già:
   - **1.025 specie Pokémon**
   - **302 strumenti**, **16 articoli Magazzino Silph**, **71 mosse**, **54 abilità**
   - **11 moduli PokéLar**, risposte predefinite, bersaglio DEX iniziale e utente Master.

---

## 4. Configurazione Google Cloud Console (OAuth)

1. Vai su **Google Cloud Console -> API e servizi -> Credenziali -> Client ID OAuth 2.0**.
2. Aggiungi l'URL HTTPS del tuo sito Cloudways in **Origini JavaScript autorizzate**:
   - `https://tuo-dominio-cloudways.it`
   *(Mantieni gli eventuali URI locali/preview se testi ancora in locale.)*

---

## 5. Verifica Rapida e Migrazione Dati Completa

1. Visita `https://tuo-dominio-cloudways.it/api/health`: dovresti vedere JSON con `"ok": true`, `"dbConnected": true`, `"schemaReady": true` e i conteggi delle tabelle.
2. Accedi sul sito con il tuo account **Master** (`claudio.corona.1@gmail.com`).
3. Apri la **Console Master** -> tab **Migrazione Cloudways DB**:
   - L'app legge automaticamente i vecchi dati da **Firestore** (se presenti), il **Foglio Master Google PokéLar** e tutti i **fogli TRNR / documenti ARCHIVE** trovati su Google Drive.
   - Puoi associare direttamente ogni TRNR alla relativa **email Google** del giocatore (`app_users.trainer_id`).
   - Clicca su **Esegui Migrazione Completa su Cloudways DB** (oppure scarica il file `.sql` generato `pokelar_migrazione_*.sql` per importarlo in phpMyAdmin).
4. Dal tab **TRNR <-> Google** della Console Master potrai gestire in qualsiasi momento le associazioni tra account Google e profili Allenatore.
