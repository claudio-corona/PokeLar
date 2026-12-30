# Primo collaudo di PokéLar su Cloudflare

Questa guida usa il ramo `cloudflare` di [PokeLar](https://github.com/claudio-corona/PokeLar). Il codice è già su GitHub. GitHub Actions compila l'app, converte la copia SQL e usa Wrangler per pubblicare il Worker e gli asset. Lascia invariati il dominio principale, il database Cloudways e il ramo `deploy`. Le partite sui due ambienti restano separate.

## 1. Controlla le destinazioni prima di scrivere

Apri [Cloudflare](https://dash.cloudflare.com/) e confronta le risorse con [wrangler.jsonc](../wrangler.jsonc).

| Risorsa | Valore previsto |
| --- | --- |
| Account | ID che termina con `438578` |
| Workers & Pages → sottodominio | `pokelar.workers.dev` |
| Worker creato dalla pubblicazione | `pokelar-staging` |
| D1 → database → Settings | ID `5959fbb2-ae2a-44d0-baac-f50b76cf7ae3` |
| R2 → bucket → Settings | `pokelar`, accesso pubblico r2.dev disattivato, nessun dominio pubblico attivo |
| Durable Object | `CampaignRoom`, creato da Wrangler al deploy |

L'indirizzo previsto è **https://pokelar-staging.pokelar.workers.dev**. Se il sottodominio effettivo è diverso, usa il valore mostrato da Cloudflare anche per Google. Non serve creare un progetto Pages o collegare un secondo sistema di build.

In D1 → Console esegui questa lettura.

```sql
SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name;
```

- **Nessuna tabella applicativa** e D1 dedicato al test appena creato → primo caricamento.
- **Esiste accounts** → esegui `SELECT COUNT(*) AS attivi FROM accounts WHERE active=1;`. Se ci sono utenti attivi, verifica che sia la copia corretta e segui il punto 6. Se hai solo uno schema parziale o zero utenti dopo un tentativo fallito, fermati e verifica la precedente esecuzione.
- **Dati sconosciuti o risorse condivise con la produzione** → fermati. Verifica destinazione e backup prima di procedere. Conserva una copia dei dati e dei file originali fuori dal repository.

## 2. Abilita l'avvio manuale di GitHub Actions

Apri [Pokelar Cloudflare staging](https://github.com/claudio-corona/PokeLar/actions/workflows/cloudflare.yml). Se compare **Run workflow** e puoi selezionare `cloudflare`, passa al punto 3.

GitHub [richiede il workflow sul ramo predefinito](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow). Alla verifica iniziale `main` non contiene il file. Un normale push su `main` avvia **Build and Publish Cloudways Deploy Branch**. Vedere esecuzioni verdi del ramo `cloudflare` non garantisce che il pulsante manuale sia disponibile.

Se manca il pulsante, verifica prima di avere accesso in scrittura e Actions attivo. Per abilitare il comando serve un intervento separato e autorizzato sul repository.

1. Prepara un ramo da `main` e copia **solo** [il workflow cloudflare.yml](../.github/workflows/cloudflare.yml) nello stesso percorso `.github/workflows/cloudflare.yml`. Apri una PR verso `main`. Il job ha un controllo che consente l'esecuzione solo su `refs/heads/cloudflare`.
2. Prima del merge concorda una finestra senza altri push. Per evitare la pubblicazione su Cloudways, un amministratore autorizzato può sospendere temporaneamente **solo** il workflow di deploy Cloudways da Actions → nome workflow → … → Disable workflow. Mantieni i controlli obbligatori. Se il progetto non consente questa operazione, ferma il merge.
3. Unisci solo la PR verificata, ripristina subito il workflow Cloudways se prima era attivo e verifica che `deploy` sia invariato. Controlla di nuovo **Run workflow**. Il ramo da selezionare per ogni prova è sempre `cloudflare`.

## 3. Autorizzazioni e login

- In Cloudflare → My Profile → API Tokens, verifica il token esistente oppure crea un Custom Token limitato all'account di staging. Permessi Account con **Edit** per Workers Scripts, D1 e Workers R2 Storage. Non servono modifiche DNS. Mantieni privato il bucket.
- In [GitHub → Settings → Secrets and variables → Actions](https://github.com/claudio-corona/PokeLar/settings/secrets/actions) salva il valore in **Secrets → New repository secret** col nome `CLOUDFLARE_API_TOKEN`. Se già presente e valido, riusalo. Mai nel codice, nelle variabili pubbliche o in chat.
- In [Google Auth Platform → Clients](https://console.cloud.google.com/auth/clients) seleziona il client web corrispondente a `GOOGLE_CLIENT_ID` in wrangler.jsonc, quello che inizia con `939731658661-f3d40`. Aggiungi alle **Origini JavaScript autorizzate** `https://pokelar-staging.pokelar.workers.dev` senza percorso. Conserva le origini Cloudways. Salva. Se l'app Google è in test, includi i due account di prova negli utenti di test.
- Prima della pubblicazione limita l'accesso allo staging al gruppo di collaudo, ad esempio tramite Cloudflare Access. L'indirizzo workers.dev può essere raggiungibile da Internet. Il login Google dell'app resta necessario e gli account importati possono essere reali.

## 4. Primo caricamento su D1 vuoto

1. Apri [GitHub → Actions → Variables](https://github.com/claudio-corona/PokeLar/settings/variables/actions). Crea una **Repository variable** chiamata `POKELAR_CF_INITIAL_IMPORT` con valore `yes`. È distinta dal secret del token.
2. In Actions → Pokelar Cloudflare staging → Run workflow scegli **cloudflare**. Spunta soltanto **Applica migrazioni e dati incrementali a D1 di staging** (`prepare_d1`). Lascia deselezionata la pubblicazione. Avvia una volta sola.
3. Attendi la conclusione e controlla che **Prepare D1 and optionally publish the Worker** sia verde e non saltato. **Elimina subito la variabile POKELAR_CF_INITIAL_IMPORT anche in caso di errore**. Conserva il secret.
4. In D1 → Console controlla i risultati.

```sql
SELECT COUNT(*) AS utenti FROM accounts WHERE active=1;
SELECT COUNT(*) AS campagne FROM campaigns;
SELECT role, COUNT(*) AS membri FROM active_members GROUP BY role;
```

Verifica la presenza della campagna e dei ruoli Master e giocatore attesi. Se mancano dati, non pubblicare. Lo script usa uno snapshot SQL fissato nel repository, non legge Cloudways in tempo reale. Non caricare il dump MariaDB direttamente in D1. I media differiti e le tracce escluse dal dump non vengono recuperati automaticamente.

## 5. Pubblica e verifica

Con la variabile iniziale rimossa, avvia lo stesso workflow sul ramo **cloudflare** spuntando solo **Prepara D1 e pubblica il Worker di staging su workers.dev** (`publish_worker`). Questa opzione include la preparazione D1. Verifica l'URL effettivo nel log del deploy e le restrizioni di accesso prima di invitare altri utenti.

1. Apri [health](https://pokelar-staging.pokelar.workers.dev/api/health). Cerca `runtime: "cloudflare"`, `dbConnected: true`, `schemaReady: true`. Quest'ultimo verifica la presenza di almeno un membro attivo.
2. Apri [PokéLar staging](https://pokelar-staging.pokelar.workers.dev) in due profili browser diversi. Accedi con un Master e un giocatore già associati alla copia. Esegui un nuovo login dopo il rilascio del ripristino sessione. Entro un’ora ricarica entrambi con Ctrl+Maiusc+R e apri Luoghi. Verifica ruolo e campagna senza un secondo accesso Google. Con più campagne autorizzate è prevista la scelta della campagna. Esci da un profilo e ricaricalo, verificando che richieda il login e che l’altro resti attivo.
3. Annota la posizione del PG. Condividi in SILPH LIVE una mappa diversa con un elemento privato e uno visibile. Con il giocatore in Luoghi usa **Mostra a tutti** dalla Regia. Controlla che il giocatore veda solo gli elementi consentiti, senza comandi operativi. Disconnetti la rete del giocatore, cambia la mappa condivisa, poi riconnettilo. Controlla che riceva la scena aggiornata senza ricaricare. Interrompi la diretta e verifica il ritorno alla posizione iniziale del PG. Un media mancante può appartenere al gruppo differito.
4. In Regia Audio carica un breve file di prova autorizzato. Salva, ricarica e riascolta dal giocatore. Disattiva il monitor Master. Verifica il file nel bucket sotto `pokelar/v1/audio/`. Le tracce senza file vengono saltate. Usa **Ricollega file** sulla voce esistente in Libreria per conservare playlist, luoghi e impostazioni. Usa **Carica file** per una nuova voce.
5. Prova una riparazione su dati di prova. Verifica un solo addebito UT e la chiusura dal Master. Annota l'esito prima di estendere il collaudo.

## 6. Aggiornamenti e problemi

Per aggiornare una copia funzionante, verifica backup e commit scelto, lascia assente la variabile iniziale e ripeti il punto 5. Un push ordinario su `cloudflare` esegue solo la CI. La pubblicazione manuale può applicare nuove migrazioni e gruppi di dati mancanti.

| Sintomo | Primo controllo |
| --- | --- |
| Errore 403 nel job remoto | Account e permessi del token per la risorsa indicata |
| Bucket non privato | Controlla accesso gestito e domini personalizzati R2 |
| Google segnala origine non valida | Verifica client web, protocollo HTTPS e hostname esatto |
| Import interrotto o parziale | Rimuovi la variabile iniziale. Conserva i dati e identifica l'ultimo passo riuscito prima di riprovare |
| Worker instabile | Sospendi il test e continua su Cloudways. Il rollback del Worker da solo non ripristina D1 o R2 |

Per assistenza comunica il link alla run, lo step fallito e il messaggio senza credenziali o dati personali. Il passaggio in produzione richiede una decisione separata.
