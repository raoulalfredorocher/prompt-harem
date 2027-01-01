# Prompt Harem

Catalogo personale di prompt, skill, tool e agenti: web app installabile (PWA) per PC, tablet e telefono, più API REST e server MCP per usarli da altre applicazioni. Contiene anche Raoul News AI 24, la rassegna quotidiana di notizie sull'AI. Costo di esercizio: zero.

| Componente | Servizio (piano gratuito) | Cartella |
|---|---|---|
| Web app React + Vite + TypeScript, PWA | Firebase Hosting (Spark) | `web/` |
| Database e login Google | Firestore + Firebase Auth (Spark) | `firestore.rules` |
| API REST, server MCP, avvio dei giri delle notizie | Cloudflare Workers (Free) | `worker/` |
| Raccolta e selezione delle notizie | GitHub Actions + Gemini API (free tier) | `news/` |
| Logica comune (modello dati, ricerca, variabili) | nessuno | `shared/` |
| Test delle regole Firestore (emulatore) | nessuno | `rules-test/` |
| Controlli e pubblicazione | GitHub Actions | `.github/workflows/` |

## Pubblicazione

App: <https://prompt-harem.web.app>.

- **App e regole**: a mano, insieme, con un account che può pubblicare su Firebase. L'email del proprietario va solo nella copia locale delle regole, mai nel repository.
  ```bash
  cd web && npm ci --ignore-scripts && npm run build && cd ..
  sed "s/__OWNER_EMAIL__/$OWNER_EMAIL/" firestore.rules > firestore.deploy.rules
  sed 's/"firestore.rules"/"firestore.deploy.rules"/' firebase.json > firebase.deploy.json
  npx firebase-tools deploy --config firebase.deploy.json --only hosting,firestore:rules --project prompt-harem
  rm firestore.deploy.rules firebase.deploy.json
  ```
  Con il secret `FIREBASE_SERVICE_ACCOUNT_PROMPT_HAREM` il workflow `deploy-web.yml` pubblica da solo l'app (non le regole) a ogni push su `main`. Senza il secret esegue solo i controlli.
- **Worker**: il workflow `deploy-worker.yml` lo pubblica a ogni modifica su `main` (secret `CLOUDFLARE_API_TOKEN`) e scrive il suo indirizzo in `worker-url.txt`.
- **Chiave Gemini** della ricerca semantica: nel documento Firestore `config/gemini`, leggibile solo dal proprietario, limitata ai domini dell'app.

## Uso da altre applicazioni

L'app copia il catalogo, senza gli indici semantici, in `exports/<eid>/items` nella stessa scrittura con cui salva un template. `<eid>` è un id casuale di almeno 128 bit: è la chiave di accesso e si trova nel menu account, **Connettore Claude**. Il Worker legge quella copia senza altre credenziali.

Il link non scade: non va condiviso né mostrato in uno screenshot. Se è stato visto da qualcuno, o se si toglie l'accesso a un editor, usare **Rigenera link**: il vecchio smette subito di funzionare e quello nuovo va inserito di nuovo in Claude.

### API REST
| Metodo e percorso | Funzione |
|---|---|
| `GET /api/<eid>/prompts?q=&type=&category=&framework=&tag=&status=&limit=` | ricerca testuale con filtri |
| `GET /api/<eid>/prompts/<id o nome>` | template completo |
| `POST /api/<eid>/prompts/<id o nome>/render` `{"variables": {...}}` | testo compilato |
| `GET /api/<eid>/catalog` | elenco, categorie, framework, tag, totale |

```bash
curl "https://prompt-harem.<sottodominio>.workers.dev/api/$EID/prompts?q=sintesi%20riunione&limit=3"
```

### Server MCP
Endpoint: `https://prompt-harem.<sottodominio>.workers.dev/mcp/<eid>` (trasporto Streamable HTTP, al massimo 20 messaggi per richiesta).

- **Prompts**: `prompts/list` e `prompts/get` espongono ogni template come prompt MCP; le variabili `{{nome}}` diventano argomenti.
- **Tools**: `search_prompts` (ricerca per compito), `prepare_prompt` (variabili da chiedere), `get_prompt` (testo compilato), `list_catalog`.

```bash
claude mcp add --transport http prompt-harem "https://prompt-harem.<sottodominio>.workers.dev/mcp/$EID"
```

## Raoul News AI 24

Il cron del Worker avvia il workflow `news.yml` alle 03:20 (con gli account X), 05:20, 11:30 e 17:30 UTC. Se il Worker non riesce, GitHub ha due giri di riserva, alle 05:40 e alle 18:45 UTC. Il risultato è `news.json` sul branch `news-data`.

Secret usati: `GEMINI_API_KEY`, `APIFY_TOKEN` (con tetto di spesa in `news/selection.json`), `WORKER_GH_TOKEN` (avvio dei giri dal Worker) e, come riserva per i testi, `WORKERS_AI_TOKEN`: un token Cloudflare con il solo permesso Workers AI. Finché manca si usa `CLOUDFLARE_API_TOKEN`.

## Sviluppo locale
```bash
cd web && cp .env.example .env   # compila i valori
npm ci && npm run dev             # http://localhost:5173  (http://localhost:5173/?demo per la grafica con dati di esempio)
npm test
cd ../worker && npm ci && npm test
cd ../rules-test && npm ci && npm test   # richiede Java 21
```

## Backup

**Esporta backup JSON** (menu account) salva i template con il loro storico e, per l'admin, anche fonti, pareri, feedback e Cabina social. Non contiene utenti, chiavi e link del connettore. **Importa da JSON** chiede conferma, mette nello storico le versioni sostituite e, per il resto, aggiunge solo ciò che manca.

## Limiti dei piani gratuiti

| Risorsa | Limite | Impatto per uso personale |
|---|---|---|
| Firestore letture | 50.000/giorno | La web app usa la cache locale; il Worker tiene il catalogo in memoria 30 s e poi lo rilegge solo se è cambiato. |
| Firestore scritture | 20.000/giorno | Irrilevante. |
| Firestore storage | 1 GiB | Ogni template pesa pochi KB (indice compresso a 1 KB). |
| Firebase Hosting | 10 GB storage, 360 MB/giorno di traffico | Al primo avvio si scaricano circa 278 KB compressi di JavaScript; le altre sezioni a richiesta. |
| Cloudflare Workers | 100.000 richieste/giorno, 10 ms di CPU per richiesta | Con 500 template la ricerca richiede circa 7 ms, misurati in Node. |
| Gemini embedding | limiti al minuto/giorno del free tier | Una chiamata per salvataggio e per ricerca. Se la quota finisce la ricerca ripiega su quella testuale. |
| Backup Firestore | non disponibili su Spark | Usare **Esporta backup JSON**. |
