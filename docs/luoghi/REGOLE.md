# PokéLar — Luoghi: regole operative e transizioni

> Revisione documentale 1.1: applicare [DECISIONI.md](DECISIONI.md) A1–F20, approvate il 6 dicembre 2026. Le specifiche tecniche restano proposte da validare.

> v0.1 | 6 dicembre 2026 | Baseline funzionale approvata; dettagli tecnici **proposti**, non ulteriori regole Pokérole.
> Fonti: [LUOGHI.md](LUOGHI.md) §§5–10, [DATABASE.md](DATABASE.md) §§6–11, [AUDIT.md](AUDIT.md).

## 1. Invarianti approvate

- La posizione fisica è distinta dalla mappa consultata. Il Master può osservare qualsiasi luogo senza spostare nessuno; il PG usa MAP per consultare le planimetrie precedenti autorizzate senza acquisire presenze live remote.
- Luogo, mappa, punto e sottoluogo sono dati diversi; una stanza è un sottoluogo, non una scheda duplicata. Nessuna simulazione di collisioni, velocità, distanze o percorsi.
- Il server è autorevole. Il Master può intervenire sulle azioni. La chiusura dell'app o della sessione non resetta il mondo, gli oggetti o le scoperte.
- Visibilità, identificazione, accessibilità fisica e compatibilità di un modulo non sono equivalenti. Un luogo noto non è necessariamente accessibile, una porta visibile può essere bloccata.

## 2. Modalità di movimento

| Modalità approvata | Click PG | Azione Master |
|---|---|---|
| Libero (`free`) | Applica se destinazione valida e autorizzata. | Può spostare o bloccare. |
| Su richiesta (`request`) | Crea richiesta, posizione immutata fino alla decisione. | Approva, rifiuta, annulla. |
| Bloccato (`locked`) | Nessuna mutazione; mostra indicatore. | Può spostare direttamente. |

**Approvato A1:** override individuale se presente, altrimenti default globale. Un comando esplicito «tutto il party» imposta il default e azzera gli override. Default iniziale `locked` è proposta tecnica conservativa. Nessun quarto stato.

**Approvato A2/D14:** stessa modalità per tutti e cinque i comandi Pokémon; in request rimangono pendenti, in locked sono bloccati. Master può intervenire. Sospendere le azioni esplorative dei partecipanti alla battaglia, lasciando gli altri PG liberi secondo la loro modalità. Nessuna gittata o prova automatica nuova.

## 3. Click, coordinate e sottoluoghi

Click/tap su mappa corrente = intento di movimento PG; su marker/POI/accesso = selezione contestuale, non movimento. Gesto pan, pinch, zoom, doppio tap per zoom (se adottato) non genera ordini. Durante «Vai lì!» la selezione della destinazione è destinata al Pokémon, non al PG; Annulla ripristina la modalità normale senza scritture.

Proposta: determinare il sottoluogo da un poligono autorizzato che contiene il punto. Se più poligoni sovrapposti, preferire quello discendente più specifico; in caso ambiguo tra fratelli non dedurre automaticamente: chiedere scelta/regia Master. Un punto fuori da poligoni può appartenere al luogo proprietario della mappa se sfondo visibile. Non autorizzare un ingresso nascosto solo perché il punto è geometricamente valido. Dopo un ingresso effettivo autorizzato, rivelare automaticamente al PG la stanza (B9); nessuna rivelazione dei contenuti nascosti. Non calcolare una traiettoria: il Master decide se un ostacolo impedisce l'azione.

Coordinate fisiche opzionali; se manca mappa, non esiste click di spostamento grafico. La regia o un accesso autorizzato può collocare il PG nel luogo narrativo. Spostamenti di gruppo sono atomici: nessun gruppo a metà in caso di errore.

## 4. Richieste e concorrenza

```mermaid
stateDiagram-v2
    [*] --> pending: richiesta autorizzabile
    [*] --> applied: azione libera valida
    pending --> applied: approvazione + applicazione atomica
    pending --> rejected: rifiuto
    pending --> cancelled: obsoleta/annullata
```

Approvato A3: annullare richieste obsolete. Non imporre un limite narrativo al numero di richieste. Ogni richiesta ha requestKey e revisione soggetto attesa. Quando una mutazione significativa sposta il soggetto, le richieste incompatibili diventano obsolete; nessuna viene applicata usando la vecchia origine. Un cambio mappa osservata non invalida posizione. Cambio policy o blocco richiede rivalidazione; se sopravviene blocco, annullare richieste PG di quel soggetto ancora pendenti, non eseguire automaticamente quando torna libero. Master può effettuare un nuovo spostamento diretto. Le richieste terminali restano idempotenti. L’eventuale blocco movimento non costituisce di per sé autorizzazione o divieto generale di interazione: E18 resta sempre soggetta alla decisione Master; i comandi Pokémon restano bloccati come A2. Non introdurre notifiche esterne, timer o scadenze di gioco.

Se due dispositivi inviano ordini simultanei, solo il primo valido rispetto alla revisione corrente si applica; l'altro rilegge e riprova con una nuova chiave se desiderato. Il cambio di un altro PG non invalida da solo la richiesta. L'interfaccia mostra attesa, esito e motivazione pubblicabile; nessun testo riservato.

## 5. Pokémon

| Stato tecnico | Presenza | Comportamento |
|---|---|---|
| `ball` | Nessun marker, nessuna posizione fisica | Il luogo del proprietario può essere derivato. |
| `follow` | Presente presso il proprietario | Si sposta con lui, anche nei trasferimenti. |
| `stay` | Presente alla posizione assegnata | Non segue automaticamente. |
| Non configurato | Nessun marker finché non collocato | Stato tecnico di setup, non quarto comando o nuova regola. |

| Comando | Precondizione proposta | Effetto |
|---|---|---|
| Esci dalla Pokéball! | ball, proprietario collocato, Pokémon della squadra attiva, consentito | follow accanto al PG (stessa posizione canonica con offset solo grafico se utile). |
| Rientra! | follow/stay, richiamo possibile secondo Master | ball; azzera luogo, mappa, x/y. |
| Seguimi! | presente, proprietario valido; contesto compatibile | follow; sincronizza posizione. Se in altro luogo, richiedere decisione Master, non teletrasporto remoto. |
| Resta qui! | presente | stay, conserva posizione. |
| Vai lì! | follow/stay e destinazione sulla mappa fisica autorizzata | stay nella nuova posizione. |

Rientra e Seguimi non impongono distanza metrica; un Pokémon separato dal proprietario richiede regia, secondo possibilità narrative. Comandi ripetuti senza modifica non devono creare altri marker. Nessun comando altera HP, Will, fedeltà, proprietà, slot, riserva o Pokéball assegnata. I Pokémon in riserva non sono comandabili dalla squadra attiva; i selvatici e i Pokémon PNG sono gestiti dal Master. Il Master decide lo stato iniziale, non assumere che tutti i Pokémon senza posizione siano in ball. Follow richiede proprietario collocato; se il Master rimuove l'allenatore dalla scena, decidere esplicitamente come rimuovere o lasciare i follower, senza perdere le schede. Lo spostamento e i follower sono una singola transazione.

## 6. Visibilità e fog of war

| Stato presenza | Proiezione PG |
|---|---|
| hidden | Nessuna presenza/ID. |
| unknown | Marker anonimo: persona, Pokémon o presenza di natura ignota, solo se tale natura è autorizzata. |
| identified | Nome, avatar e informazioni esplicitamente consentiti. |

**Approvato B7/B8:** identità già conosciuta persiste per PG anche tra luoghi; un mascheramento esplicito Master può rendere anonima una presenza altrimenti riconosciuta. Distinguere conoscenza da visibilità attuale, senza livelli avanzati. Le stanze esplorate restano note salvo oscuramento esplicito. Una presenza nascosta non appare; contenuti nascosti restano sotto controllo Master. Luogo in bozza non mostrato ai PG. Il breadcrumb omette antenati non autorizzati. Per la visibilità, semantica degli override di gruppo da convalidare tecnicamente; A1 riguarda il movimento.

**Approvato B6/B9:** Master imposta mappa iniziale completa/parziale/nascosta. L’ingresso fisico autorizzato del PG rivela la stanza, non gli elementi nascosti. Nessuna rivelazione per consultazione MAP o ingresso di un Pokémon (C12). Proposta tecnica: redazione lato server, sfondo coperto in modalità parziale, area nascosta prevalente in sovrapposizione; nessun originale privato al client. La geometria e la modalità tecnica vanno verificate in staging.

## 7. Accessi e trasferimenti

1. Verificare presenza sul lato di partenza, mappa corrente se prevista e direzione; l'accesso deve essere noto e disponibile.
2. Verificare stato effettivo della porta/macchinario presso il sistema proprietario; se requisiti narrativi, inoltrare al Master invece di interpretare testo automaticamente.
3. Approvato A4: `locked` impedisce richiesta PG; `request` richiede approvazione; `free` permette trasferimento diretto soltanto se l'accesso esplicitamente non richiede approvazione e destinazione autorizzata. Default accessi: richiesta Master e bloccato fino a configurazione, proposta tecnica (DATABASE §6).
4. Approva solo dopo rivalidazione. Se la destinazione non è nota, il Master rende fruibile il contesto autorizzato contestualmente, senza rivelare in anticipo il nome. Trasferisci PG e follower in modo atomico. Stay invariato. Unidirezionale non percorribile al contrario; bidirezionale = una sola riga.

Non introdurre tempo di viaggio, collisioni o requisiti di distanza automatici. L'override Master è narrativo ed esplicito, non un bypass dei permessi per il client.

## 8. POI, loot e documenti

Esamina = informazioni autorizzate; Interagisci = azione narrativa o sistema competente; Utilizza modulo compatibile = passaggio al modulo già esistente. Il solo fatto di cliccare un POI non assegna documenti né genera oggetti. Lo stato di un POI autonomo è salvato; per una entità collegata lo stato appartiene a Entità. Nessuna duplicazione di stato di porta/generatore.

**Approvato E18:** raccolta sempre soggetta ad autorizzazione esplicita del Master, anche se PG libero e oggetto accessibile. Il PG invia richiesta pendente, nessun inventario cambia. Master approva e applica atomicamente dopo rivalidazione di luogo/attore, visibilità, quantità e disponibilità. Un rifiuto o richiesta obsoleta non trasferisce nulla. Nessuna raccolta remota tramite MAP o API legacy; Master può assegnare direttamente con azione esplicita. Correzione flag raccolto non modifica inventario automaticamente. Coordinare riconciliazione con Inventari.

**Approvato E16/E17:** accesso PokéLar a terminale nella stessa stanza anche a distanza, rispettando permessi e requisiti; interazione tramite Pokémon proprio presente, secondo capacità e decisione Master/Entità, senza visione automatica.

## 9. Decisioni da convalidare con le altre chat

Le 20 decisioni funzionali sono approvate in DECISIONI.md. Restano contratti e scelte tecniche (D01, D04, D05, D06, D07, D08, D09); nessuna implementazione arbitraria dei sistemi altrui.

## 10. Combattimento ed esplorazione (D13–D15)

Avvia combattimento dalla gestione live selezionando presenze esistenti. Combattimenti governa le proprie zone/distanze. Sospendere azioni esplorative dei partecipanti; gli altri PG continuano. A fine battaglia: KO resta presente, catturato nella ball del nuovo proprietario, fuggiti Pokémon/PNG rimossi senza cancellare scheda, richiamato resta in ball, ancora in campo resta fuori. Il Master regola la posizione finale; integrazione tecnica da concordare.
