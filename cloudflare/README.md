# Staging Cloudflare · procedura autorizzata

Prima di procedere controllare [stato](../STATUS.md), [importazione e salvaguardie](../docs/DATABASE.md) e [workflow](../.github/workflows/cloudflare.yml). I comandi locali sono nel [README](../README.md).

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
