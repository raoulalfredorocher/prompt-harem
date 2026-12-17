# Prompt Harem

Catalogo personale di prompt, skill e capability: web app installabile (PWA) per PC, tablet e telefono, più API REST e server MCP per usarli da altre applicazioni. Costo di esercizio: zero.

| Componente | Servizio (piano gratuito) | Cartella |
|---|---|---|
| Web app React + Vite + TypeScript, PWA | Firebase Hosting (Spark) | `web/` |
| Database e login Google | Firestore + Firebase Auth (Spark) | `firestore.rules` |
| API REST, server MCP, embedding | Cloudflare Workers (Free) + Gemini API (free tier) | `worker/` |
| Logica comune (modello dati, ricerca, variabili) | — | `shared/` |
| Deploy automatico | GitHub Actions | `.github/workflows/` |

## Deploy

App: <https://prompt-harem.web.app>. Ogni push su `main` la ripubblica su Firebase Hosting (workflow `deploy-web.yml`, secret `FIREBASE_SERVICE_ACCOUNT_PROMPT_HAREM`).

- La chiave Gemini per la ricerca semantica è nel documento Firestore `config/gemini`, leggibile solo dal proprietario, e limitata ai domini dell'app.
- Le regole Firestore (`firestore.rules`, segnaposto `__OWNER_EMAIL__`) si pubblicano a mano: `firebase deploy --only firestore:rules` dopo aver sostituito il segnaposto.

## Uso da altre applicazioni (non ancora attivo)

Il Worker in `worker/` è pronto ma non pubblicato: richiede un account Cloudflare.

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

## Privacy: anonimizzazione e pseudonimizzazione

Scheda **Privacy** della web app. Tutto avviene nel browser (`shared/pii.ts`): nessuna chiamata di rete, niente Firestore, niente Gemini.

| Modalità | Sostituzione | Mappa | Uso |
|---|---|---|---|
| Pseudonimizza (default) | `[PERSONA_1]`, `[EMAIL_1]`, coerenti nel testo e tra sessioni | `localStorage` del dispositivo, cancellata dopo 30 giorni senza uso | inviare a Claude e poi **Ripristinare** i valori reali nella risposta |
| Anonimizza | `[PERSONA]`, `[EMAIL]` | nessuna | esempi, casi di studio, materiale didattico |

- Riconoscimento: formati con cifra di controllo (codice fiscale, IBAN, P.IVA, carte con Luhn), email, telefoni, IP, targhe, indirizzi, date di nascita con contesto, aziende con forma giuridica, nomi da dizionario, titoli e formule di cortesia, firme. Cognomi e ragioni sociali citati da soli ereditano il segnaposto del valore completo.
- Revisione manuale: clic su un'evidenziazione per escluderla, aggiunta di termini (anche ricordati sul dispositivo, utile per i nomi dei clienti), elenco "mai mascherare".
- La capability "Rilevatore e mascheratore di PII" del catalogo usa la stessa tassonomia: il pulsante in fondo alla scheda ne prepara l'input JSON (`pre_detected`, `existing_tokens`) per un modello in perimetro fidato.
- Non è esposta come tool MCP: il testo in chiaro transiterebbe sul Worker Cloudflare e arriverebbe a Claude prima del mascheramento.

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
