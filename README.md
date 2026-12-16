# Prompt Harem

Catalogo personale di prompt, skill e capability: web app installabile (PWA) per PC, tablet e telefono, più API REST e server MCP per usarli da altre applicazioni. Costo di esercizio: zero.

| Componente | Servizio (piano gratuito) | Cartella |
|---|---|---|
| Web app React + Vite + TypeScript, PWA | Firebase Hosting (Spark) | `web/` |
| Database e login Google | Firestore + Firebase Auth (Spark) | `firestore.rules` |
| API REST, server MCP, embedding | Cloudflare Workers (Free) + Gemini API (free tier) | `worker/` |
| Logica comune (modello dati, ricerca, variabili) | — | `shared/` |
| Deploy automatico | GitHub Actions | `.github/workflows/` |

## Configurazione iniziale (una volta sola)

Servono circa 30 minuti. Annota i valori indicati con **→** : li inserirai su GitHub al passo 6.

### 1. Progetto Firebase
1. Apri <https://console.firebase.google.com> e scegli **Crea un progetto**. Nome: `prompt-harem` (Google aggiunge un suffisso). Disattiva Google Analytics.
   **→ FIREBASE_PROJECT_ID**: l'ID mostrato sotto il nome (es. `prompt-harem-a1b2c`).
2. Il piano resta **Spark**: non collegare carte.
3. Menu **Build › Firestore Database › Crea database**: modalità *produzione*, località `eur3 (europe-west)`.
4. Menu **Build › Authentication › Inizia › Sign-in method › Google › Abilita**, indica la tua email di assistenza e salva.
5. **Impostazioni progetto (ingranaggio) › Generali › Le tue app › icona Web `</>`**. Nome `web`, *non* spuntare Hosting qui. Dalla configurazione mostrata copia:
   **→ FIREBASE_API_KEY** (`apiKey`) e **→ FIREBASE_APP_ID** (`appId`).
6. Menu **Build › Hosting › Inizia**: premi *Avanti* fino alla fine (i comandi indicati non servono, li esegue GitHub).

### 2. Service account per il deploy (GitHub → Firebase)
1. Apri <https://console.cloud.google.com/iam-admin/serviceaccounts> e seleziona il progetto Firebase.
2. **Crea account di servizio**: nome `github-deploy`. Ruolo: **Firebase Admin**. Fine.
3. Apri l'account creato › **Chiavi › Aggiungi chiave › Crea nuova chiave › JSON**. Si scarica un file.
   **→ FIREBASE_SERVICE_ACCOUNT**: l'intero contenuto del file.

### 3. Service account per il Worker (lettura del catalogo)
1. Stessa pagina, **Crea account di servizio**: nome `prompt-harem-worker`. Ruolo: **Cloud Datastore User** (solo lettura/scrittura documenti, nessun accesso amministrativo).
2. Crea una chiave JSON come sopra.
   **→ WORKER_SERVICE_ACCOUNT**: l'intero contenuto del file.
3. Cancella i due file JSON dal computer dopo averli copiati su GitHub.

### 4. Chiave Gemini (ricerca semantica)
1. Apri <https://aistudio.google.com/apikey> › **Create API key** › seleziona il progetto Firebase.
   **→ GEMINI_API_KEY**.
2. Nota: sul piano gratuito Google può usare i contenuti inviati per migliorare i propri prodotti. Non salvare nel catalogo prompt con dati riservati di clienti.

### 5. Cloudflare
1. Registrati su <https://dash.cloudflare.com/sign-up> (piano Free, nessuna carta).
2. **Workers & Pages**: alla prima apertura scegli il sottodominio `*.workers.dev` (es. `raoul`).
3. Copia l'**Account ID** dalla colonna destra di *Workers & Pages* o dall'URL.
   **→ CLOUDFLARE_ACCOUNT_ID**.
4. Profilo › **API Tokens › Create Token › modello "Edit Cloudflare Workers" › Use template**. *Account Resources*: il tuo account; *Zone Resources*: All zones. Crea e copia.
   **→ CLOUDFLARE_API_TOKEN**.
5. L'URL del Worker sarà `https://prompt-harem.<sottodominio>.workers.dev`.
   **→ WORKER_URL**.

### 6. GitHub
Nel repository: **Settings › Secrets and variables › Actions**.

Scheda **Secrets** (*New repository secret*):

| Nome | Valore |
|---|---|
| `OWNER_EMAIL` | l'email Google con cui accederai all'app |
| `FIREBASE_SERVICE_ACCOUNT` | JSON del passo 2 |
| `WORKER_SERVICE_ACCOUNT` | JSON del passo 3 |
| `GEMINI_API_KEY` | passo 4 |
| `CLOUDFLARE_API_TOKEN` | passo 5.4 |
| `CLOUDFLARE_ACCOUNT_ID` | passo 5.3 |
| `MCP_API_KEY` | una stringa casuale lunga: generala con `openssl rand -hex 32` nel Terminale del Mac |

Scheda **Variables** (*New repository variable*):

| Nome | Valore |
|---|---|
| `FIREBASE_PROJECT_ID` | passo 1.1 |
| `FIREBASE_API_KEY` | passo 1.5 |
| `FIREBASE_APP_ID` | passo 1.5 |
| `WORKER_URL` | passo 5.5 |

Poi **Actions** › esegui *Deploy API e MCP* e *Deploy web app e regole Firestore* (**Run workflow**). Da quel momento ogni push su `main` ripubblica in automatico.

L'app sarà su `https://<FIREBASE_PROJECT_ID>.web.app`. Per installarla: Safari › Condividi › *Aggiungi alla schermata Home* (iPhone/iPad), oppure l'icona di installazione nella barra di Chrome (Mac).

### 7. Primo avvio
1. Accedi con Google.
2. Per partire con quattro esempi: menu dell'avatar › **Importa da JSON** › `seed/esempi.json`. Poi menu › **Indicizza … template per la ricerca**.

## Uso da altre applicazioni

Tutte le chiamate richiedono `Authorization: Bearer <MCP_API_KEY>` (oppure l'header `X-API-Key`).

### API REST
| Metodo e percorso | Funzione |
|---|---|
| `GET /api/prompts?q=&type=&category=&framework=&tag=&status=&limit=` | ricerca ibrida (semantica + testuale) con filtri |
| `POST /api/search` `{query, type?, category?, framework?, tags?, limit?}` | come sopra, con body JSON |
| `GET /api/prompts/{id o nome}` | template completo |
| `POST /api/prompts/{id o nome}/render` `{variables: {...}}` | testo compilato, conta l'utilizzo |
| `GET /api/catalog` | categorie, framework, tag, totale |
| `GET /api/export` | backup JSON completo |

```bash
curl -H "Authorization: Bearer $KEY" "https://prompt-harem.<sottodominio>.workers.dev/api/prompts?q=sintesi%20riunione&limit=3"
```

### Server MCP
Endpoint: `https://prompt-harem.<sottodominio>.workers.dev/mcp` (trasporto Streamable HTTP).

- **Prompts**: `prompts/list` e `prompts/get` espongono ogni template come prompt MCP; le variabili `{{nome}}` diventano argomenti.
- **Tools**: `search_prompts` (ricerca per compito), `get_prompt` (testo compilato), `list_catalog`.

Claude Code:
```bash
claude mcp add --transport http prompt-harem https://prompt-harem.<sottodominio>.workers.dev/mcp --header "Authorization: Bearer $KEY"
```
Client che non permettono header personalizzati (es. connettori personalizzati di Claude.ai): usa l'URL `…/mcp/<MCP_API_KEY>`. La chiave finisce nell'URL: trattalo come un segreto.

A2A non è previsto: serve a far collaborare agenti su task, mentre qui il bisogno è leggere un catalogo. REST e MCP coprono entrambi i casi d'uso.

## Sviluppo locale
```bash
cd web && cp .env.example .env   # compila i valori
npm install && npm run dev        # http://localhost:5173  (http://localhost:5173/?demo per la grafica con dati di esempio)
cd ../worker && npm install && npm test
```
Per il Worker in locale crea `worker/.dev.vars` con `API_KEY=…`, `OWNER_EMAIL=…`, `GEMINI_API_KEY=…`, `GCP_SERVICE_ACCOUNT='{…}'`, `FIREBASE_PROJECT_ID=…` e lancia `npm run dev`.

## Limiti dei piani gratuiti

| Risorsa | Limite | Impatto per uso personale |
|---|---|---|
| Firestore letture | 50.000/giorno | La web app usa la cache locale; il Worker tiene il catalogo in memoria 60 s. Con 500 template, ~100 aperture/ricerche API al giorno restano sotto il 10%. |
| Firestore scritture | 20.000/giorno | Irrilevante. |
| Firestore storage | 1 GiB | Ogni template pesa pochi KB (embedding compresso a 1 KB). |
| Firebase Hosting | 10 GB storage, 360 MB/giorno di traffico | Il bundle pesa ~270 KB compressi; la PWA lo mette in cache. |
| Cloudflare Workers | 100.000 richieste/giorno, 10 ms di CPU per richiesta | Il collo di bottiglia è la CPU: oltre ~2.000 template la ricerca nel Worker può superare i 10 ms. |
| Gemini embedding | limiti al minuto/giorno del free tier | Una chiamata per salvataggio e per ricerca (con debounce e cache). Se la quota finisce la ricerca ripiega su quella testuale. |
| Backup Firestore | non disponibili su Spark | Usa **Esporta backup JSON** dal menu o `GET /api/export`. |
