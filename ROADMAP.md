# PokeLar 5.0 · Roadmap

Le direttive vincolanti di [AGENTS](AGENTS.md) si applicano a tutte le attività. Prese in carico, collaudi residui e problemi aperti sono in [STATUS](STATUS.md).

Legenda: TODO disponibile · IN_PROGRESS preso in carico · DONE obiettivo verificato senza regressioni note · BLOCKED prerequisito mancante.

## Migrazione Cloudflare — chiusa

La migrazione da PHP/MariaDB/Cloudways a Cloudflare (Workers, Hono, D1, R2, Durable Objects) è conclusa: il ramo `cloudflare` è il riferimento per lo sviluppo e tutte le funzioni esistenti e approvate sono migrate, con i collaudi funzionali residui tracciati in [STATUS](STATUS.md). Le fasi 0.00–3.00 (organizzazione, completamento migrazione, motore Pokérole 3.0, stabilizzazione funzionalità) si considerano chiuse; la cronologia dei task e delle consegne resta nel Git e nello storico di questo file.

Il passaggio in produzione richiede approvazione esplicita e separata del proprietario; il vecchio ambiente resta disponibile per il ripristino fino a dismissione approvata.

## Prossime priorità

Attività successive alla migrazione, nell'ordine indicato dal proprietario. Nessuna implementazione prima della presa in carico registrata in [STATUS](STATUS.md).

| Priorità | Area | Stato | Note |
| --- | --- | --- | --- |
| 1 | MapStudio 2D | IN_PROGRESS | Uso privato confermato, collaudo D1/R2 in corso |
| 2 | MapStudio 3D | IN_PROGRESS | Dipende dal MapStudio 2D (4.02) |
| 3 | Living World | IN_PROGRESS | Dipende dal MapStudio 3D (5.01) |
| 4 | Event Studio | TODO | Perimetro e requisiti da definire con il proprietario prima della presa in carico |

### 4.00 · MapStudio 2D

| ID | Task e obiettivo | Dipende da | Stato | Criterio di completamento |
| --- | --- | --- | --- | --- |
| 4.01 | Verificare provenienza e diritti delle risorse 2D e 3D | — | DONE | Uso privato nella campagna confermato dal proprietario. Asset e manifest esclusi da Git |
| 4.02 | MapStudio 2D ed editor delle mappe | 4.01 | IN_PROGRESS | Mappa creata in Regia, salvata, associata a Luoghi e riaperta con sprite nello stile di Rosso Fuoco. Posizioni e visibilità corrispondono a Luoghi |

### 5.00 · MapStudio 3D

| ID | Task e obiettivo | Dipende da | Stato | Criterio di completamento |
| --- | --- | --- | --- | --- |
| 5.01 | Rappresentare la scena in 3D | 4.02 | IN_PROGRESS | Stessa scena in prima persona con luce dinamica, modelli nello stile di Let’s Go, idle, camminata e verso, senza rivelare soggetti nascosti |

### 6.00 · Living World

| ID | Task e obiettivo | Dipende da | Stato | Criterio di completamento |
| --- | --- | --- | --- | --- |
| 6.01 | Integrare movimento di PNG e Pokémon | 5.01 | IN_PROGRESS | Movimento coerente in Regia e viste autorizzate anche dopo ricarica, senza duplicare lo stato di Luoghi |
| 6.02 | Gestire eventi ambientali dinamici | 6.01 | TODO | Trappole, incendi, allagamenti, frane e modifiche ambientali osservabili nelle viste previste, secondo decisioni approvate |
| 6.03 | Ulteriori funzionalità ed espansioni | — | TODO | Perimetro da definire solo dopo approvazione esplicita |

### 7.00 · Event Studio

| ID | Task e obiettivo | Dipende da | Stato | Criterio di completamento |
| --- | --- | --- | --- | --- |
| 7.01 | Definire perimetro ed espansione Event Studio | — | TODO | Perimetro, requisiti e criteri di completamento approvati esplicitamente dal proprietario prima qualsiasi implementazione |