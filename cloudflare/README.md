# Staging Cloudflare · procedura autorizzata

Prima di procedere controllare [stato](../STATUS.md), [dati e salvaguardie](../docs/DATABASE.md) e [workflow](../.github/workflows/cloudflare.yml). I comandi locali sono nel [README](../README.md).

Prima del primo avvio seguire la [guida al collaudo](../docs/COLLAUDO_CLOUDFLARE.md), compreso il controllo del workflow sul ramo predefinito.

## Pubblicazione su GitHub Actions

Ogni push su `cloudflare` esegue build, smoke, dry run del pacchetto Worker e verifiche dei client. Il token Cloudflare è disponibile solo nel passo remoto manuale.

In GitHub Actions selezionare **Pokelar Cloudflare staging** sul ramo `cloudflare`. Dopo i controlli valgono queste opzioni.

| Scelta manuale | Effetto |
|---|---|
| Nessuna opzione | Solo verifica |
| `prepare_d1` | Applica le migrazioni D1 pendenti |
| `publish_worker`, anche da solo | Prepara D1 e pubblica il Worker su workers.dev |
| `audit_maps` | Verifica in sola lettura planimetrie D1 e oggetti R2 |

Prima di scrivere controllare backup, D1 e bucket privato `pokelar` (prefisso `pokelar/v1/`). Il secret `CLOUDFLARE_API_TOKEN` deve consentire le operazioni richieste su Workers Scripts e D1 nel solo account di staging. Se manca, il passo remoto fallisce prima di scrivere. Per pubblicare, attivare il sottodominio workers.dev e registrare l’origine HTTPS del Worker nel client OAuth Google. Verificare con account di prova. Lasciare invariato il DNS di produzione.

Le scritture remote su D1 e R2 sono consentite solo tramite questi percorsi. Il caricamento dei dati su una destinazione nuova è una procedura autorizzata gestita dal proprietario (vedi [DATABASE](../docs/DATABASE.md)).