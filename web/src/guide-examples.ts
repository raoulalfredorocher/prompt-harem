// Esempi reali e completi per ogni framework, con scenario, funzionamento, pro e limiti.
export const RICH: Record<string, { how: string; pro: string; con: string; scenario: string; example: string }> = {
  RTF: {
    how: 'Tre righe bastano. Il ruolo orienta lessico e livello di dettaglio, il compito dice cosa produrre, il formato evita di dover riformattare la risposta. È il punto di partenza per quasi ogni prompt operativo.',
    pro: 'Veloce da scrivere, facile da riusare con variabili.',
    con: 'Senza contesto il modello riempie i vuoti con ipotesi generiche.',
    scenario: 'Un facility manager deve trasformare l\'export del gestionale in un report per la direzione.',
    example: `Sei un facility manager senior con esperienza in edifici direzionali.

Analizza l'export dei ticket di manutenzione di novembre riportato in <dati>.
Individua gli impianti con più interventi, i tempi medi di chiusura per categoria e i ticket aperti da più di 15 giorni.

Rispondi in questo formato:
1. Tre righe di sintesi per la direzione.
2. Una tabella: categoria | n. ticket | tempo medio di chiusura (giorni).
3. Un elenco dei ticket oltre i 15 giorni con codice, sede e motivo del ritardo.

<dati>
{{export_ticket}}
</dati>`
  },
  RISEN: {
    how: 'Le istruzioni dicono cosa fare, i passi dicono in che ordine. L\'obiettivo finale chiarisce come sarà usato il risultato e il narrowing mette i paletti: lunghezza, fonti ammesse, cosa escludere. Funziona bene quando un esperto umano seguirebbe una checklist.',
    pro: 'Risultati ripetibili, facili da verificare passo per passo.',
    con: 'Più lungo da scrivere; passi troppo rigidi limitano il modello su casi nuovi.',
    scenario: "Valutare un'offerta di un fornitore di pulizie prima della gara.",
    example: `<role>
Sei un buyer esperto di servizi di facility management per grandi aziende italiane.
</role>

<instructions>
Valuta l'offerta tecnico-economica in <offerta> rispetto al capitolato in <capitolato>.
</instructions>

<steps>
1. Elenca i requisiti obbligatori del capitolato.
2. Per ciascuno indica se l'offerta lo copre: sì, parziale, no, citando il paragrafo.
3. Confronta frequenze, ore/uomo e prezzi unitari con quelli richiesti.
4. Segnala clausole rischiose: penali assenti, esclusioni, revisione prezzi.
</steps>

<end_goal>
Una nota che mi permetta di decidere in 5 minuti se ammettere il fornitore alla fase finale.
</end_goal>

<narrowing>
- Usa solo i due documenti forniti, senza conoscenze esterne.
- Massimo 400 parole più la tabella dei requisiti.
- Chiudi con: Ammettere / Ammettere con riserva / Escludere, e una riga di motivazione.
</narrowing>

<offerta>{{offerta}}</offerta>
<capitolato>{{capitolato}}</capitolato>`
  },
  'CO-STAR': {
    how: 'Separa sei decisioni che di solito restano implicite. Lo stile è "come scriverebbe" (per esempio un giornalista economico), il tono è l\'emozione (rassicurante, urgente), il pubblico determina il vocabolario. Ha vinto la prima competizione di prompt engineering di GovTech Singapore.',
    pro: 'Ottimo controllo sulla voce del testo.',
    con: 'Eccessivo per compiti analitici o tecnici senza un lettore umano.',
    scenario: 'Comunicare ai dipendenti la chiusura di un piano dell\'edificio per lavori.',
    example: `# Contesto
Dal 12 al 30 gennaio il terzo piano della sede di Milano sarà chiuso per il rifacimento dell'impianto di climatizzazione. Le 60 postazioni verranno spostate al quinto piano, in modalità hot desking, prenotabili dall'app aziendale.

# Obiettivo
Informare i dipendenti e ridurre le domande al facility desk.

# Stile
Comunicazione interna chiara, frasi brevi, informazioni pratiche prima di tutto.

# Tono
Rassicurante e collaborativo, senza scuse eccessive.

# Pubblico
Dipendenti del terzo piano, profili amministrativi e commerciali, non tecnici.

# Risposta
Un'email con oggetto, massimo 180 parole, con un elenco "Cosa devi fare" di tre punti e il contatto del facility desk in fondo.`
  },
  CRISPE: {
    how: 'La parte distintiva è Experiment: chiedi esplicitamente più varianti diverse tra loro. Insight fornisce i fatti su cui lavorare, Personality definisce la voce. Utile quando non sai ancora cosa vuoi e devi scegliere tra opzioni.',
    pro: 'Esplorazione rapida di alternative.',
    con: 'Le varianti tendono ad assomigliarsi se non chiedi esplicitamente approcci diversi.',
    scenario: 'Trovare il titolo di un intervento a una conferenza sull\'AI nel facility management.',
    example: `Capacità e ruolo: sei un esperto di comunicazione scientifica che prepara speaker per conferenze tecniche.

Insight: il talk dura 20 minuti, pubblico di facility manager e responsabili immobiliari. Mostra come un assistente AI basato su RAG ha ridotto del 30% i tempi di gestione dei ticket in un'azienda con 12 sedi. Il pubblico conosce poco l'AI ed è scettico sui costi.

Richiesta: proponi titolo e sottotitolo del talk.

Personalità: concreta, un po' provocatoria, mai da venditore.

Esperimento: dammi 5 proposte con approcci diversi (dato numerico, domanda, metafora, provocazione, beneficio pratico). Per ognuna aggiungi una riga sul perché potrebbe funzionare con questo pubblico.`
  },
  RACE: {
    how: 'Mette in fila ruolo, azione e contesto, poi dichiara l\'aspettativa: il criterio con cui giudicherai la risposta. Dichiarare il criterio spinge il modello a ottimizzare proprio quello.',
    pro: 'Buono per testi di lavoro valutabili (report, email, sintesi).',
    con: 'Il confine tra Action e Context a volte è sfumato.',
    scenario: 'Preparare lo stato di avanzamento per lo sponsor di un progetto in ritardo.',
    example: `Ruolo: sei un project manager senior che riporta a uno sponsor di livello C.

Azione: scrivi lo stato di avanzamento settimanale del progetto.

Contesto:
- Progetto: assistente AI per il facility, pilota previsto il 12 gennaio.
- Fatto: indicizzati 1.800 manuali, accuratezza all'81% sul set di test del cliente.
- Problemi: costi di inferenza stimati 1.200 euro/mese contro un budget di 800; client ID per l'SSO non ancora ricevuto dal cliente.
- Azioni in corso: documento con tre opzioni di riduzione dei costi entro il 23 dicembre.

Aspettativa: lo sponsor deve capire in 30 secondi se il pilota è a rischio e cosa gli chiediamo. Usa il formato semaforo (verde, giallo, rosso) per tempi, costi e qualità, poi al massimo 5 righe e una sola richiesta esplicita.`
  },
  CARE: {
    how: 'L\'esempio finale è la parte più potente: mostra il risultato che vuoi invece di descriverlo. Il modello imita lunghezza, struttura e registro dell\'esempio.',
    pro: 'Allinea subito lo stile senza lunghe spiegazioni.',
    con: 'Con un solo esempio il modello tende a copiarlo troppo da vicino.',
    scenario: 'Scrivere le schede degli impianti per l\'app dei manutentori.',
    example: `Contesto: stiamo creando un'app per i manutentori. Ogni impianto ha una scheda che il tecnico legge dal telefono, spesso in piedi davanti alla macchina.

Azione: scrivi la scheda per l'impianto descritto in <impianto>.

Risultato: testo breve, leggibile in 20 secondi, con i controlli in ordine di esecuzione e i rischi di sicurezza in evidenza.

Esempio di scheda corretta:
"""
UTA 3 – Piano terzo, locale tecnico B
Prima di iniziare: sezionare il quadro QE-3B e apporre il cartello.
Controlli:
1. Filtri a tasche: sostituire se ΔP > 250 Pa.
2. Cinghie: tensione e usura.
3. Bacinella condensa: pulizia e scarico libero.
Attenzione: superfici calde sulla batteria di post-riscaldamento.
"""

<impianto>{{descrizione_impianto}}</impianto>`
  },
  TAG: {
    how: 'Tre elementi: il compito, l\'azione concreta da eseguire e l\'obiettivo che dà senso al tutto. È il formato ideale per comandi brevi dentro automazioni o shortcut.',
    pro: 'Il più compatto dopo RTF, ottimo per automazioni.',
    con: 'Non adatto quando servono contesto ricco o vincoli complessi.',
    scenario: "Rivedere un'email delicata da mandare a un cliente.",
    example: `Compito: rivedi la bozza di email in <bozza>, indirizzata al referente tecnico di un cliente.

Azione: correggi errori e refusi, accorcia di circa un terzo, rendi esplicita la richiesta entro la prima riga e togli ogni tono difensivo. Non cambiare date, numeri e impegni.

Obiettivo: ottenere entro venerdì il client ID per l'SSO senza irritare il cliente, che aspetta da noi una consegna in ritardo.

<bozza>
{{bozza_email}}
</bozza>`
  },
  APE: {
    how: 'Lo scopo (Purpose) è l\'elemento chiave: quando il modello deve scegliere cosa includere o tralasciare, decide in base al perché. L\'aspettativa fissa forma e criterio di qualità.',
    pro: 'Lo scopo esplicito risolve molte ambiguità.',
    con: 'Poco controllo su stile e tono.',
    scenario: 'Preparare l\'analisi dei rischi da presentare al comitato.',
    example: `Azione: individua i rischi del progetto descritto in <progetto>, valutandone probabilità e impatto.

Scopo: devo presentarli giovedì al comitato di direzione, che deciderà se approvare il budget per la fase 2. Al comitato interessano soprattutto rischi economici, reputazionali e di conformità (GDPR, AI Act), meno quelli tecnici di dettaglio.

Aspettativa:
- Una tabella con al massimo 8 rischi: rischio | probabilità (bassa/media/alta) | impatto (basso/medio/alto) | mitigazione proposta | responsabile.
- Ordina per gravità.
- Sotto la tabella, due righe con il rischio che a tuo giudizio potrebbe bloccare l'approvazione.

<progetto>{{descrizione_progetto}}</progetto>`
  },
  ReAct: {
    how: 'Il modello alterna ragionamento e uso di strumenti: decide cosa gli serve, chiama un tool, legge il risultato e ripete finché ha abbastanza informazioni. È la base di quasi tutti gli agenti moderni; oggi i modelli lo fanno nativamente con il tool use, ma il prompt deve dire quali strumenti usare, quando fermarsi e come comportarsi se un tool fallisce.',
    pro: 'Risposte basate su dati reali e aggiornati.',
    con: 'Più chiamate significa più latenza e costo; serve un limite di iterazioni.',
    scenario: 'Prompt di sistema per un agente di supporto ai tecnici del facility.',
    example: `<role>
Sei l'assistente dei tecnici di manutenzione di Milano Servizi Integrati.
</role>

<tools>
- cerca_manuali(query): cerca nei manuali tecnici indicizzati.
- stato_ticket(codice): restituisce stato, sede e storico di un ticket.
- apri_ticket(sede, impianto, descrizione, priorità): apre un nuovo ticket.
</tools>

<method>
Per ogni richiesta:
1. Ragiona su quali informazioni ti mancano.
2. Usa lo strumento più adatto, una chiamata alla volta.
3. Leggi il risultato e decidi se ti basta o serve un altro passo.
Fermati dopo al massimo 5 chiamate e rispondi con ciò che hai.
</method>

<rules>
- Cita sempre il manuale e la pagina da cui prendi una procedura.
- Prima di aprire un ticket chiedi conferma al tecnico.
- Se uno strumento restituisce un errore, dillo e proponi un'alternativa; non inventare dati.
- Per interventi su quadri elettrici ricorda sempre il sezionamento e i DPI.
</rules>`
  },
  CoT: {
    how: 'Chiedere di ragionare prima di rispondere dà al modello spazio per i passaggi intermedi, riducendo gli errori su calcoli e decisioni con più criteri. Separare ragionamento e risposta con tag permette di mostrare all\'utente solo la conclusione. Con i modelli dotati di extended thinking basta attivarlo e dare un buon obiettivo.',
    pro: 'Molto più accurato su problemi a più passaggi.',
    con: 'Più token e latenza; inutile per compiti semplici.',
    scenario: 'Scegliere tra due offerte di energia per 12 sedi.',
    example: `Devo scegliere tra due offerte di fornitura elettrica per 12 sedi aziendali.

<dati>
Consumo annuo totale: 2.400 MWh, di cui 60% in fascia F1.
Offerta A: prezzo fisso 0,128 €/kWh, durata 24 mesi, penale di recesso 5% del valore residuo.
Offerta B: indicizzata PUN + spread 0,012 €/kWh, durata 12 mesi, nessuna penale.
PUN medio previsto: 0,105 €/kWh in F1 e 0,095 €/kWh nelle altre fasce, con incertezza del ±20%.
</dati>

Ragiona passo per passo dentro <ragionamento>:
1. Calcola il costo annuo di A.
2. Calcola il costo annuo di B nello scenario medio, ottimista (-20%) e pessimista (+20%).
3. Considera rischio e flessibilità.

Poi, dentro <risposta>, dammi la raccomandazione in tre righe con il risparmio o il costo atteso in euro.`
  },
  'Few-shot': {
    how: 'Fornisci alcuni esempi completi di input e output e il modello ne ricava lo schema, anche quello difficile da descrivere a parole. Gli esempi devono coprire i casi diversi (anche quelli limite) e stare tra tag per non confondersi con l\'input reale.',
    pro: 'Il modo più affidabile per formati rigidi e classificazioni.',
    con: 'Esempi poco vari producono risposte che li copiano; occupano contesto.',
    scenario: 'Classificare automaticamente le richieste che arrivano al facility desk.',
    example: `Classifica la richiesta in una categoria e una priorità. Rispondi solo con JSON.

Categorie: impianti, pulizie, spazi, sicurezza, amministrazione.
Priorità: alta (rischio per persone o blocco attività), media, bassa.

<esempi>
<esempio>
Richiesta: "In sala riunioni Everest il proiettore non si accende da stamattina, alle 14 ho il cliente."
{"categoria": "spazi", "priorita": "alta", "motivo": "blocca una riunione con cliente oggi"}
</esempio>
<esempio>
Richiesta: "Si potrebbe aggiungere un distributore di acqua al quarto piano?"
{"categoria": "spazi", "priorita": "bassa", "motivo": "miglioria non urgente"}
</esempio>
<esempio>
Richiesta: "C'è odore di bruciato vicino al quadro elettrico del garage."
{"categoria": "sicurezza", "priorita": "alta", "motivo": "possibile rischio incendio"}
</esempio>
</esempi>

Richiesta: "{{testo_richiesta}}"`
  }
};
