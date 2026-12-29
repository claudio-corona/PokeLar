# Staging Cloudflare · procedura autorizzata

Prima di procedere controllare [stato](../STATUS.md), [importazione e salvaguardie](../docs/DATABASE.md) e [workflow](../.github/workflows/cloudflare.yml). I comandi locali sono nel [README](../README.md).

## Pubblicazione su GitHub Actions

Il workflow Pokelar Cloudflare staging si attiva su push a `cloudflare`. Senza credenziali verifica la compilazione e la conversione in una copia MariaDB temporanea isolata. La sorgente è fissata all'hash del dump verificato. Il file SQL resta fuori dal branch e dal bundle.

1. Verificare che il bucket `pokelar` sia privato e che il D1 indicato in wrangler.jsonc sia quello di staging. Il Worker usa il prefisso `pokelar/v1/`.
2. Impostare il secret di repository `CLOUDFLARE_API_TOKEN`. Servono i permessi di modifica Workers Scripts, D1 e Workers R2 Storage sul solo account di destinazione. Il passo che riceve il token prepara D1 anche quando la pubblicazione è disattivata.
3. In GitHub Actions aggiungere la variabile di repository `POKELAR_CF_INITIAL_IMPORT` con valore `yes` solo per il primo caricamento su D1 vuoto ed eseguire il workflow manualmente. Rimuoverla subito dopo. I push ignorano questa variabile. Attivare il sottodominio workers.dev in Workers & Pages prima della pubblicazione. I push compilano e preparano D1. Per pubblicare il Worker di staging, avviare il workflow manualmente con `publish_worker` attivo. Con questa opzione disattivata è possibile preparare D1 anche prima di attivare il sottodominio.
4. Registrare l'origine HTTPS di pokelar-staging su workers.dev tra le origini JavaScript autorizzate nel client OAuth Google. Verificare prima le viste con un account di test. Non modificare il DNS di produzione.

Con token configurato, `staging.sh` applica le migrazioni remote e `needs-stock.mjs` può richiedere il caricamento incrementale. Il flag di pubblicazione governa solo il Worker. Verificare destinazione e backup prima del push.
