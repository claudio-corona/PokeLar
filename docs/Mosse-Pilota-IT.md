# Pokérole 3.0 — 10 mosse pilota per Pokelar

Fonte meccanica: Corebook 3.0, pagina 442 (tutte le dieci schede). Nomi italiani: nomenclatura Pokémon, non fonte delle meccaniche (https://wiki.pokemoncentral.it/Telatrappola). Descrizioni italiane parafrasate. I nomi inglesi e le formule sono chiavi tecniche: mantenere gli identificatori già presenti nel progetto. `null` significa non applicabile, non potenza zero. Tutte le mosse hanno tipo `Bug` (Coleottero). Le categorie tecniche sono `Physical`, `Special`, `Support` (Fisica, Speciale, Supporto). Gli attributi Special, Strength, Dexterity e Insight non corrispondono automaticamente alle statistiche dei videogiochi. Chance Die = dado probabilità; Flinch = tentennamento; Confuse = confusione; Blocks = condizione di blocco; Entry Hazard = pericolo all'ingresso; Shield Move = mossa scudo. Conservare le regole generali del sistema.

| Nome | Nome EN | Tipo | Categoria | Power | Accuracy | Damage Pool |
|---|---|---|---|---|---|---|
| Segnoraggio | Signal Beam | Bug | Special | 3 | Special + Channel | Special + 3 |
| Rulloduro | Steamroller | Bug | Physical | 2 | Dexterity + Brawl | Strength + 2 |
| Telatrappola | Silk Trap | Bug | Support | null | Insight + Stealth | null |
| Rete Vischiosa | Sticky Web | Bug | Support | null | Insight + Nature | null |
| Ventargenteo | Silver Wind | Bug | Special | 2 | Special + Channel | Special + 2 |
| Millebave | String Shot | Bug | Support | null | Dexterity + Channel | null |
| Strisciacolpo | Skitter Smack | Bug | Physical | 3 | Strength + Stealth | Strength + 3 |
| Entomoblocco | Struggle Bug | Bug | Special | 1 | Insight + Channel | Special + 1 |
| Ragnatela | Spider Web | Bug | Support | null | Insight + Stealth | null |
| Codadiluce | Tail Glow | Bug | Support | null | Insight + Nature | null |

## Signal Beam — Segnoraggio
- Effetto: bersaglio singolo. Tira 1 dado probabilità per infliggere Confusione al nemico.
- Descrizione: un raggio vibrante disorienta il nemico, attirandolo verso le luci intense.

## Steamroller — Rulloduro
- Effetto: bersaglio singolo. Tira 3 dadi probabilità per far tentennare il bersaglio.
- Descrizione: il Pokémon si appallottola e rotola a tutta velocità per travolgere il nemico.

## Silk Trap — Telatrappola
- Effetto: bersaglio utilizzatore. Reaction 4. Shield Move. Riduce di 3 i danni che l'utilizzatore riceverebbe da una mossa che infligge danni. Se il nemico ha usato contro di lui una mossa fisica non a distanza (Non-Ranged), riduce di 2 la Dexterity di quel nemico.
- Descrizione: fili di seta avvolgono il Pokémon, proteggendolo e intrappolando chi lo assale.

## Sticky Web — Rete Vischiosa
- Effetto: bersaglio lato nemico del campo. Entry Hazard. Riduce di 1 la Dexterity dei nemici che entrano sul campo. I Pokémon immuni al tipo Ground (Terra) non sono influenzati.
- Descrizione: il Pokémon ricopre il terreno con una rete appiccicosa che ostacola i nuovi arrivati.

## Silver Wind — Ventargenteo
- Effetto: bersaglio singolo. Tira 1 dado probabilità per aumentare di 1 ciascuna delle seguenti caratteristiche dell'utilizzatore: Strength, Dexterity, Special, Defense e Sp. Defense.
- Descrizione: una raffica di polvere argentata investe il nemico e può rinvigorire chi la produce.

## String Shot — Millebave
- Effetto: tutti i nemici entro portata. Riduce di 1 la Dexterity dei bersagli influenzati.
- Descrizione: fili sottili di seta avvolgono e rallentano gli avversari.

## Skitter Smack — Strisciacolpo
- Effetto: bersaglio singolo. Riduce di 1 lo Special del bersaglio.
- Descrizione: il Pokémon si avvicina furtivamente e colpisce, sfruttando eventuali ripari.

## Struggle Bug — Entomoblocco
- Effetto: tutti i nemici entro portata. Riduce di 1 lo Special dei bersagli influenzati.
- Descrizione: un segnale di allarme emesso dalle antenne disturba la concentrazione degli avversari.

## Spider Web — Ragnatela
- Effetto: bersaglio lato nemico del campo. Entry Hazard. Blocks. Durata: intera scena.
- Descrizione: il Pokémon dissemina ragnatele senza farsi notare, trasformando il campo in una trappola.

## Tail Glow — Codadiluce
- Effetto: bersaglio utilizzatore. Aumenta di 3 lo Special dell'utilizzatore.
- Descrizione: il Pokémon emette una luce intensa e si concentra sul proprio bagliore.

## Istruzioni di aggiornamento

1. Individuare i record esistenti mediante il nome inglese e preservare ID, relazioni e collegamenti. Non creare duplicati.
2. Aggiornare solo queste 10 mosse. Se lo schema non gestisce formule o effetti, proporre modifiche e attendere approvazione. Non sostituire le formule con percentuali.
3. Verificare che ogni scheda corrisponda ai valori sopra. Non implementare automatismi nuovi per gli effetti senza verificare le regole generali.
4. Testare le relazioni Pokémon–mosse, l'assenza di duplicati, la visualizzazione di formule e valori null, il mantenimento delle altre mosse. Eseguire i test disponibili.
5. Non fare commit, push, merge, modifiche al database di produzione o operazioni distruttive senza autorizzazione. Lavorare su sviluppo-ai.
