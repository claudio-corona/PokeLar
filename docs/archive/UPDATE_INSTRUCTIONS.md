# Aggiornamento del ramo sviluppo-ai con le modifiche dal main

> Archivio storico. Per il lavoro corrente consultare [STATUS](../../STATUS.md). Le procedure qui riportate non sono istruzioni operative.

## Passaggi per sincronizzare sviluppo-ai con main:

1. **Assicurati di essere sul ramo sviluppo-ai:**
   ```bash
   git checkout sviluppo-ai
   ```

2. **Fai il fetch dei cambiamenti remoti:**
   ```bash
   git fetch origin
   ```

3. **Esegui il merge del ramo main nel ramo sviluppo-ai:**
   ```bash
   git merge origin/main
   ```

4. **Se ci sono conflitti, risolvili manualmente e poi fai il commit:**
   ```bash
   git add .
   git commit -m "Merge main into sviluppo-ai"
   ```

5. **Pubblica le modifiche:**
   ```bash
   git push origin sviluppo-ai
   ```

## Nota importante:
Questo processo può creare conflitti se ci sono modifiche che riguardano lo stesso file in entrambi i rami. In tal caso, dovrai risolvere manualmente i conflitti.

## Alternative:
Se preferisci un approccio più sicuro, puoi anche fare un rebase invece di un merge:
```bash
git checkout sviluppo-ai
git fetch origin
git rebase origin/main
```