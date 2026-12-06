# Pokélar — pacchetto preliminare per Codex
Revisione del combattimento, specifiche COM-01–20 approvate. Data: 6 dicembre 2026.

Repository: https://github.com/claudio-corona/PokeLar — branch main, audit statico dei file elencati in 01_AUDIT_CODICE.md. Non è un fork, una patch o un aggiornamento del repository. Nessun test applicativo eseguito. I JSON sono contratti proposti, non formati già supportati dal progetto.

## Come usarlo
Copiare questa cartella in `docs/combat-rework/` nel checkout di lavoro. Leggere prima 01–03, quindi usare catalogo 04 e matrice 05, specifiche UI 06, casi 07 e regressioni 08. Il file 09 contiene sei prompt eseguibili separatamente. Eseguire i sei interventi in ordine, con test e commit separati; rileggere il codice aggiornato prima di ogni intervento. Non applicare in produzione automaticamente.

## Perimetro
Approvati COM-01/02/03, 05A/B/C, 06/07/08/09/10, 12/13/14/15/16/17/18/19/20. COM-04: mantenere l'iniziativa amministrata dal Master, correggere solo l'integrazione con le zone. COM-11: escluso ogni sistema di distanza, griglia o movimento spaziale.

La fonte normativa è il Corebook Pokérole 3.0 del progetto (pagine stampate, non indice PDF). I testi UI sono riassunti originali in italiano. Le proposte tecniche e i punti non ancora confermati sono segnalati separatamente. Non introdurre nuovi automatismi sulle regole incerte senza conferma del Master.

## Livello 2 — codice candidato
Leggi `level2/README.md` e `level2/PROMPT_INTEGRAZIONE.md` per moduli, test unitari eseguiti e istruzioni di integrazione.
