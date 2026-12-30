# Staging Cloudflare · procedura autorizzata

Prima di procedere controllare [stato](../STATUS.md), [importazione e salvaguardie](../docs/DATABASE.md) e [workflow](../.github/workflows/cloudflare.yml). I comandi locali sono nel [README](../README.md).

Prima del primo avvio seguire la [guida al collaudo](../docs/COLLAUDO_CLOUDFLARE.md), compreso il controllo del workflow sul ramo predefinito.

## Pubblicazione su GitHub Actions

Ogni push su `cloudflare` esegue build, smoke, dry run e verifica di conversione su MariaDB temporanea isolata a partire dal blob SQL verificato per hash. Il token Cloudflare è disponibile solo nel passo remoto manuale.

In GitHub Actions selezionare **Pokelar Cloudflare staging** sul ramo `cloudflare`. Dopo i controlli valgono queste opzioni.

| Scelta manuale | Effetto |
|---|---|
| Nessuna opzione | Solo verifica |
| `prepare_d1` | Applica migrazioni e gruppi incrementali mancanti |
| `publish_worker`, anche da solo | Prepara D1 e pubblica il Worker su workers.dev |

Prima di scrivere controllare backup, D1 e bucket privato `pokelar` (prefisso `pokelar/v1/`). Il secret `CLOUDFLARE_API_TOKEN` deve consentire le operazioni richieste su Workers Scripts, D1 e R2 nel solo account di staging. Se manca, il passo remoto fallisce prima di scrivere.

Solo per il primo caricamento su D1 vuoto impostare la variabile `POKELAR_CF_INITIAL_IMPORT` a `yes`, avviare `prepare_d1` e rimuoverla subito dopo. Per pubblicare, attivare il sottodominio workers.dev e registrare l’origine HTTPS del Worker nel client OAuth Google. Verificare con account di prova. Lasciare invariato il DNS di produzione.

## Confronto in sola lettura

Conservare la directory esportata fuori dal repository. Il file privato `source-counts.json` contiene conteggi, identificativi, impronte dei media e identificativi degli effetti esclusi dalla proiezione della stessa transazione MariaDB. Il controllo locale confronta allenatori attivi, luoghi, Pokémon e proprietari. Le differenze di perimetro sullo storico sono segnalate separatamente e richiedono verifica prima del passaggio in produzione.

Su una copia di staging isolata, senza scritture concorrenti, eseguire `node cloudflare/import.mjs /percorso/privato --audit-staging` con un token di lettura per D1 e R2. Usare lo stesso estratto completo del caricamento, inclusi file e marcatori. Un estratto con media differiti non è sufficiente.

Il confronto verifica migrazioni, marcatori, vincoli, conteggi, chiavi, proprietari, riferimenti e contenuti R2 in ingresso. Differenze nei dati di gioco modificati dopo il caricamento possono produrre scostamenti. Il controllo non certifica ogni campo dei documenti JSON, né individua file orfani o dati assenti dalla sorgente, inclusa la musica esclusa dal dump.

## Recupero e verifica libreria audio (1.05)

Lo snapshot SQL rivisto in CI esclude `campaign_audio_parts`. Quando è disponibile una fonte autorizzata completa (con `campaign_audio` e `campaign_audio_parts`), esportare un pacchetto dedicato fuori dal repository:

`php -d memory_limit=512M cloudflare/export.php /percorso/audio-privato --audio-only`

L’esportazione verifica identificativi a 32 caratteri esadecimali, limiti parti (`1..128`), firme MIME reali (`MP3`/`WAV`/`OGG`), rileva eventuali parti orfane e genera `audio-manifest.json` (revisione, impronta configurazione mixer, tracce, parti e conteggi contesto audio).

Sequenza su staging:

1. Controllo locale: `node cloudflare/import.mjs /percorso/audio-privato --check`
2. Caricamento riprendibile e idempotente (richiede `soundboards` allineata): `node cloudflare/import.mjs /percorso/audio-privato --apply-staging`
3. Verifica in sola lettura di mixer, tracce, R2 e conteggi audio: `node cloudflare/import.mjs /percorso/audio-privato --audit-audio`
