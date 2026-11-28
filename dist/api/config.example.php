<?php
/**
 * Template configurazione backend PokéLar per Cloudways (PHP + MySQL/MariaDB).
 *
 * POSIZIONE CONSIGLIATA SU CLOUDWAYS (fuori da public_html, al sicuro dal web):
 * Copia questo file in `../../pokelar-config.php` rispetto alla webroot
 * (es. `/home/master/applications/<app_id>/pokelar-config.php`)
 * oppure rinominalo in `config.local.php` dentro `api/` (già escluso da .gitignore e .htaccess).
 */

return [
    'DB_HOST' => '127.0.0.1',
    'DB_PORT' => 3306,
    'DB_NAME' => 'INSERISCI_NOME_DB_CLOUDWAYS',
    'DB_USER' => 'INSERISCI_UTENTE_DB_CLOUDWAYS',
    'DB_PASS' => 'INSERISCI_PASSWORD_DB_CLOUDWAYS',

    // Deve coincidere con il Client ID OAuth Web configurato per pokelar.coronaclaudio.com
    'GOOGLE_OAUTH_CLIENT_ID' => '939731658661-f3d40bqfs54jnsra14bahg7cbs9naals.apps.googleusercontent.com',

    // Stringa casuale lunga almeno 32 caratteri per firmare i token di sessione
    'SESSION_SECRET' => 'SOSTITUISCI_CON_CHIAVE_CASUALE_LUNGA_ALMENO_64_CARATTERI',

    // Elenco email Google abilitate al ruolo Game Master (separate da virgola)
    'MASTER_EMAILS' => 'claudio.corona.1@gmail.com',
];
