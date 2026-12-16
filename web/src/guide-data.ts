export interface Framework {
  id: string;
  name: string;
  full: string;
  summary: string;
  when: string;
  parts: { key: string; label: string; hint: string }[];
  example: string;
  how?: string;
  pro?: string;
  con?: string;
  scenario?: string;
}

export const RULES: { title: string; text: string }[] = [
  { title: 'Sii specifico', text: 'Scrivi cosa vuoi, per chi e con quali limiti. "Riassumi" è vago; "riassumi in 5 punti per un CTO" è un compito.' },
  { title: 'Dai contesto', text: 'Spiega lo scopo e il perché delle regole: il modello generalizza meglio quando capisce il motivo.' },
  { title: 'Separa istruzioni e dati', text: 'Racchiudi documenti e input tra tag XML (<documento>…</documento>). Riduci ambiguità e rischio di prompt injection.' },
  { title: 'Definisci il formato', text: 'Indica struttura, lunghezza e stile della risposta: elenco, tabella, JSON con schema, numero di parole.' },
  { title: 'Mostra esempi', text: 'Uno o tre esempi input → output valgono più di molte spiegazioni. Variali per evitare che il modello copi un solo schema.' },
  { title: 'Preferisci il "fai" al "non fare"', text: '"Scrivi in prosa scorrevole" funziona meglio di "non usare elenchi". Usa i divieti solo per i vincoli rigidi.' },
  { title: 'Lascia spazio al ragionamento', text: 'Per problemi complessi chiedi di ragionare prima di rispondere, o usa il thinking del modello.' },
  { title: 'Itera e misura', text: 'Un prompt è codice: versionalo, provalo su casi reali e cambia una cosa alla volta.' }
];

export const FRAMEWORKS_GUIDE: Framework[] = [
  {
    id: 'RTF', name: 'RTF', full: 'Role, Task, Format',
    summary: 'Il framework più essenziale: chi è il modello, cosa deve fare, come deve rispondere.',
    when: 'Richieste rapide e ripetitive, quando il contesto è già chiaro.',
    parts: [
      { key: 'R', label: 'Role', hint: 'Il ruolo da assumere' },
      { key: 'T', label: 'Task', hint: 'Il compito preciso' },
      { key: 'F', label: 'Format', hint: 'La forma della risposta' }
    ],
    example: 'Sei un analista finanziario. Confronta i due bilanci allegati. Rispondi con una tabella a tre colonne: voce, anno 1, anno 2.'
  },
  {
    id: 'RISEN', name: 'RISEN', full: 'Role, Instructions, Steps, End goal, Narrowing',
    summary: 'Aggiunge a RTF una sequenza di passi e dei confini espliciti. Utile quando il processo conta quanto il risultato.',
    when: 'Compiti in più fasi, procedure, analisi con un metodo preciso.',
    parts: [
      { key: 'R', label: 'Role', hint: 'Il ruolo' },
      { key: 'I', label: 'Instructions', hint: 'Cosa fare' },
      { key: 'S', label: 'Steps', hint: 'In quale ordine' },
      { key: 'E', label: 'End goal', hint: 'Il risultato atteso' },
      { key: 'N', label: 'Narrowing', hint: 'Limiti e vincoli' }
    ],
    example: 'Ruolo: consulente di facility management.\nIstruzioni: valuta il piano di manutenzione.\nPassi: 1) elenca gli impianti 2) verifica le frequenze 3) segnala le lacune.\nObiettivo: una lista di interventi prioritari.\nVincoli: massimo 10 punti, solo norme italiane.'
  },
  {
    id: 'CO-STAR', name: 'CO-STAR', full: 'Context, Objective, Style, Tone, Audience, Response',
    summary: 'Pensato per i testi destinati a persone: separa lo stile (come si scrive) dal tono (che emozione trasmette) e dal pubblico.',
    when: 'Comunicazione, marketing, post, email, contenuti con un lettore preciso.',
    parts: [
      { key: 'C', label: 'Context', hint: 'Lo scenario' },
      { key: 'O', label: 'Objective', hint: 'Lo scopo' },
      { key: 'S', label: 'Style', hint: 'Lo stile di scrittura' },
      { key: 'T', label: 'Tone', hint: 'Il tono emotivo' },
      { key: 'A', label: 'Audience', hint: 'Chi legge' },
      { key: 'R', label: 'Response', hint: 'Il formato finale' }
    ],
    example: 'Contesto: lanciamo un assistente AI interno.\nObiettivo: annunciarlo ai dipendenti.\nStile: chiaro e concreto.\nTono: positivo, senza enfasi.\nPubblico: personale non tecnico.\nRisposta: email di 150 parole con oggetto.'
  },
  {
    id: 'CRISPE', name: 'CRISPE', full: 'Capacity and Role, Insight, Statement, Personality, Experiment',
    summary: 'Chiede più varianti della risposta ("Experiment"): ottimo per esplorare alternative.',
    when: 'Brainstorming, naming, testi creativi in cui vuoi confrontare opzioni.',
    parts: [
      { key: 'CR', label: 'Capacity & Role', hint: 'Competenza e ruolo' },
      { key: 'I', label: 'Insight', hint: 'Informazioni di contesto' },
      { key: 'S', label: 'Statement', hint: 'La richiesta' },
      { key: 'P', label: 'Personality', hint: 'Lo stile della voce' },
      { key: 'E', label: 'Experiment', hint: 'Quante varianti' }
    ],
    example: 'Sei un copywriter esperto di tecnologia. Il prodotto è un catalogo personale di prompt. Proponi uno slogan. Tono ironico ma professionale. Dammi 5 varianti diverse.'
  },
  {
    id: 'RACE', name: 'RACE', full: 'Role, Action, Context, Expectation',
    summary: 'Simile a RTF ma mette il contesto e le aspettative al centro.',
    when: 'Richieste di lavoro quotidiane in cui il risultato va valutato con un criterio.',
    parts: [
      { key: 'R', label: 'Role', hint: 'Il ruolo' },
      { key: 'A', label: 'Action', hint: "L'azione" },
      { key: 'C', label: 'Context', hint: 'Lo scenario' },
      { key: 'E', label: 'Expectation', hint: 'Come sarà giudicato' }
    ],
    example: 'Sei un project manager. Scrivi lo stato di avanzamento settimanale. Il progetto è in ritardo di una settimana sui test. Mi aspetto 5 righe con rischi e azioni correttive.'
  },
  {
    id: 'CARE', name: 'CARE', full: 'Context, Action, Result, Example',
    summary: 'Unisce richiesta ed esempio concreto del risultato voluto.',
    when: 'Quando hai già un modello di output da replicare.',
    parts: [
      { key: 'C', label: 'Context', hint: 'Lo scenario' },
      { key: 'A', label: 'Action', hint: 'Cosa fare' },
      { key: 'R', label: 'Result', hint: 'Il risultato' },
      { key: 'E', label: 'Example', hint: 'Un esempio' }
    ],
    example: 'Contesto: catalogo di ricette vegetariane.\nAzione: scrivi la descrizione di una ricetta.\nRisultato: 2 frasi invitanti.\nEsempio: "Risotto alla zucca: cremoso e dolce, con una nota di rosmarino."'
  },
  {
    id: 'TAG', name: 'TAG', full: 'Task, Action, Goal',
    summary: 'Tre elementi, molto snello: cosa, come, perché.',
    when: 'Istruzioni brevi, automazioni, comandi rapidi.',
    parts: [
      { key: 'T', label: 'Task', hint: 'Il compito' },
      { key: 'A', label: 'Action', hint: 'Come svolgerlo' },
      { key: 'G', label: 'Goal', hint: 'Lo scopo' }
    ],
    example: 'Compito: rivedi questa email. Azione: correggi errori e accorcia del 30%. Obiettivo: ottenere una risposta entro oggi.'
  },
  {
    id: 'APE', name: 'APE', full: 'Action, Purpose, Expectation',
    summary: 'Esplicita lo scopo, che orienta le scelte del modello nei casi ambigui.',
    when: 'Compiti semplici in cui il "perché" cambia il risultato.',
    parts: [
      { key: 'A', label: 'Action', hint: "L'azione" },
      { key: 'P', label: 'Purpose', hint: 'Il perché' },
      { key: 'E', label: 'Expectation', hint: 'Il risultato atteso' }
    ],
    example: 'Elenca i rischi del progetto, perché devo presentarli al comitato, in una tabella con probabilità e impatto.'
  },
  {
    id: 'ReAct', name: 'ReAct', full: 'Reasoning + Acting',
    summary: 'Tecnica per agenti: il modello alterna un pensiero, un\'azione con uno strumento e l\'osservazione del risultato, finché non risponde.',
    when: 'Agenti con tool (ricerca, API, database), problemi che richiedono informazioni esterne.',
    parts: [
      { key: 'T', label: 'Thought', hint: 'Cosa serve ora' },
      { key: 'A', label: 'Action', hint: 'Usa uno strumento' },
      { key: 'O', label: 'Observation', hint: 'Legge il risultato' }
    ],
    example: 'Pensiero: mi serve il ticket aperto più vecchio.\nAzione: cerca_ticket(stato="aperto", ordina="data")\nOsservazione: #4521, 12 giorni fa.\nRisposta: il ticket più vecchio è il #4521.'
  },
  {
    id: 'CoT', name: 'CoT', full: 'Chain of Thought',
    summary: 'Chiede al modello di ragionare passo per passo prima della risposta. Migliora calcoli, logica e analisi.',
    when: 'Matematica, decisioni con più criteri, diagnosi. Con i modelli dotati di thinking spesso basta attivarlo.',
    parts: [
      { key: '1', label: 'Problema', hint: 'La domanda' },
      { key: '2', label: 'Ragionamento', hint: 'Passi intermedi' },
      { key: '3', label: 'Risposta', hint: 'La conclusione' }
    ],
    example: 'Ragiona passo per passo dentro <ragionamento>, poi dai solo la risposta finale dentro <risposta>.'
  },
  {
    id: 'Few-shot', name: 'Few-shot', full: 'Apprendimento da pochi esempi',
    summary: 'Mostri alcuni esempi completi di input e output: il modello ne deduce lo schema.',
    when: 'Classificazioni, estrazione di dati, formati rigidi, stile da imitare.',
    parts: [
      { key: 'E1', label: 'Esempio 1', hint: 'Input → output' },
      { key: 'E2', label: 'Esempio 2', hint: 'Input → output' },
      { key: 'Q', label: 'Nuovo input', hint: 'Da completare' }
    ],
    example: '<esempio>Testo: "Il server non risponde" → Categoria: tecnico</esempio>\n<esempio>Testo: "Fattura errata" → Categoria: amministrativo</esempio>\nTesto: "Vorrei un preventivo" → Categoria:'
  }
];
