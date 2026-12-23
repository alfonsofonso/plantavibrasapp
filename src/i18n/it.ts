import type { Strings } from './en'

const durationIt = (m: number) => {
  if (m === 0) return 'Infinito'
  if (m < 1) return `${Math.round(m * 60)} s`
  if (m >= 1440) {
    const d = Math.round(m / 1440)
    return `${d} ${d === 1 ? 'giorno' : 'giorni'}`
  }
  if (m >= 60 && m % 60 === 0) return `${m / 60} h`
  return `${m} min`
}

/** Italian. Informal "tu"; states as nouns and gender-free phrasings where possible. */
export const it: Strings = {
  locale: 'it-IT',
  langName: 'Italiano',
  langToggle: 'Lingua',

  home: {
    menu: 'Menu principale',
    vibrate: 'Vibra',
    tune: 'Accorda',
    lab: 'Laboratorio',
    forest: 'Il mio bosco',
    privacy: 'Privacy',
  },

  common: {
    menu: 'Menu',
    home: 'Home',
    cancel: 'Annulla',
    continue: 'Continua',
    tryAgain: 'Riprova',
    tune: 'Accorda',
    arrived: 'Arrivo',
  },

  safety: {
    title: 'Prima di ascoltare',
    items: [
      'Questo è un paesaggio sonoro per rilassarti o concentrarti. Non è una terapia né un dispositivo medico.',
      'Volume basso: dovresti ancora sentire qualcuno che parla a un braccio di distanza.',
      "I battimenti binaurali richiedono le cuffie. Con l'altoparlante senti un battimento monoaurale più delicato.",
      'Le sessioni durano 20 minuti e si fermano sempre a 60. Il silenzioso è a un tocco.',
      'Se senti capogiri o disagio, fermati.',
    ],
    check: 'Ho letto e mi fermerò se sento disagio.',
  },

  dest: { calm: 'Calma', focus: 'Focus', energy: 'Energia', sleep: 'Sonno', connect: 'Connessione' },
  destPlace: { calm: 'Riva', focus: 'Bottega', energy: 'Vetta', sleep: 'Grotta', connect: 'Piazza' },
  need: { calm: 'Ridurre lo stress', energy: 'Aumentare la mia energia vitale', connect: 'Socializzare di più' },
  weather: {
    clear: 'Sereno',
    breezy: 'Brezza',
    overcast: 'Nuvoloso',
    fog: 'Nebbia',
    drizzle: 'Pioggerella',
    storm: 'Tempesta',
    starry: 'Notte stellata',
  },
  spot: { jaw: 'Mascella', shoulders: 'Spalle', chest: 'Petto', belly: 'Pancia', head: 'Testa' },
  landscape: {
    forest: 'Bosco',
    sea: 'Mare',
    mountain: 'Montagna',
    desert: 'Deserto',
    nightsky: 'Cielo notturno',
    citydawn: "Città all'alba",
  },
  noise: { silent: 'Silenzio', murmur: 'Brusio', street: 'Strada', loud: 'Forte' },
  sleepSound: { silence: 'Silenzio', rain: 'Pioggia', sea: 'Mare', fan: 'Un ventilatore', melody: 'Una melodia' },
  quadrant: { calm: 'Calma', excited: 'Entusiasmo', tense: 'Tensione', fatigued: 'Stanchezza' },

  knots: (n) => (n === 0 ? 'nessun nodo' : n === 1 ? '1 nodo' : `${n} nodi`),

  questions: {
    weather: "Che tempo fa dentro di te?",
    tight: 'Dove stringe?',
    breathTapBpm: 'Tocca ogni volta che inspiri',
    sleepHours: 'Quante ore hai dormito?',
    openLoops: 'Quante cose in sospeso hai in testa?',
    destination: 'Dove vai?',
    landscape: "Com'è quel posto?",
    minutes: 'Per quanto tempo?',
    body: 'Il corpo in numeri (facoltativo)',
    profile: 'Qualcosa su di te',
    setting: "Quanto rumore c'è intorno a te?",
    screenHours: 'Quante ore al giorno passi davanti a uno schermo?',
    practices: 'Quante attività spirituali o religiose fai in un anno?',
    dreams: 'Quanti sogni riesci a ricordare in una settimana?',
    covidDoses: 'Sei vaccinato contro il covid? Quante volte?',
    orgasmsWeek: 'Quanti orgasmi hai di solito a settimana?',
    need: 'Qual è il tuo bisogno prioritario?',
  },

  tune: {
    head: (i, total) => `Accordatura ${i}/${total}`,
    progress: 'Accordature fatte',
    seeRoute: 'Vedi il mio percorso',
    nowhere: 'Da nessuna parte',
    next: 'Avanti',
    skip: 'Salta',
    answerLater: 'Rispondi più tardi',
    tapAll: 'Puoi sceglierne più di uno.',
    minutes: (m) => durationIt(m),
    heartbeats: 'Mano sul petto: conta i battiti per 10 s',
    perMinute: (n) => `${n} al minuto`,
    caffeine: 'Caffè, tè o mate finora?',
    bodyNote: 'Puoi saltarne qualsiasi. I conti restano su questo telefono.',
    practices: "Pratiche spirituali all'anno",
    fallAsleep: 'Con cosa ti addormenteresti?',
    screenHours: 'Ore di schermo al giorno',
    plants: 'Quante piante vivono con te?',
    profileNote: 'Te lo chiediamo una volta sola e resta su questo telefono.',
    noiseAround: 'Rumore intorno a te',
    restHint: 'Una notte corta: forse ti fanno bene la Riva o la Grotta.',
    countdown: (s) => `${s} s…`,
    again: 'Di nuovo',
    startTimer: (s) => `Avvia ${s} s`,
    count: 'Conteggio',
    less: (label) => `${label}: meno`,
    more: (label) => `${label}: più`,
  },

  breath: {
    asIs: 'Respira come adesso, senza cambiare niente.',
    unsteady: 'I tocchi erano irregolari. Continua a toccare a ogni inspirazione.',
    implausible: 'Non sembra un respiro. Tocca una volta per inspirazione.',
    about: (bpm) => `Circa ${bpm} respiri al minuto.`,
    padLabel: 'Tocca quando inspiri',
    in: 'Inspira',
    youBreathe: (bpm) => `Respiri circa ${bpm} volte al minuto`,
    guideStarts: (bpm) => `; la guida parte da ${bpm}`,
    startsAt: (bpm) => `Parte da ${bpm} al minuto.`,
    tapAgain: 'Tocca di nuovo',
    match: 'Segui il mio respiro',
    tapHint: (n, of) => `Respira come adesso. Tocca ogni volta che inizi a inspirare (${n} di ${of}).`,
    guide: 'Guida al respiro',
  },

  summary: {
    title: (minutes, dest) => (minutes === 0 ? `Viaggio infinito verso ${dest}` : `${durationIt(minutes)} verso ${dest}`),
    line: (weather, knots, landscape) => `${weather} dentro, ${knots} → ${landscape}`,
    now: (state) => `Ora: ${state}`,
    variables: 'Variabili',
    soundLab: 'Laboratorio del suono',
    eyesClosed: "Tanto schermo oggi: prova questo viaggio a occhi chiusi.",
    again: 'Accorda di nuovo',
    pickGoal: 'Dove vuoi andare?',
    goalTouch: 'Tocca la mappa dove vuoi arrivare. Trascina per regolare.',
    pickWhich: 'Quale punto posizionare',
    to: (dest) => `Verso: ${dest}`,
  },

  place: {
    ask: 'Vuoi dare forma al suono con il tempo che fa dove sei?',
    privacy: 'Solo posizione approssimativa (circa 10 km). Mai salvata.',
    use: 'Usa la mia posizione',
    notNow: 'Non ora',
    locating: 'Sto cercando dove sei…',
    fetching: (where) => `Leggo il tempo vicino a ${where}…`,
    near: (where) => `Vicino a ${where}`,
    offline: 'Nessuna lettura del tempo al momento. La luce del giorno è reale; pioggia e vento sono immaginati.',
    staysImagined: 'Il tempo resta immaginato.',
    browserSaid: (detail) => `Il browser dice: ${detail}`,
    useWeather: 'Usa il tempo che fa dove sei',
    card: 'Il tempo dove sei',
    attribution: 'Dati di MET Norway',
    failure: {
      insecure: "La posizione funziona solo su una pagina sicura (https o localhost). Apri l'app su localhost e riprova.",
      denied: "La posizione è bloccata per questa pagina. Consentila nelle impostazioni del sito del browser (l'icona a sinistra dell'indirizzo) e riprova.",
      unavailable: 'Questo dispositivo non ha trovato una posizione. Su un computer, controlla che i servizi di localizzazione del sistema siano attivi.',
      timeout: 'Trovare la posizione ha richiesto troppo tempo.',
    },
    reading: {
      wind: (kmh) => `Vento ${kmh} km/h`,
      rain: (mm) => `pioggia ${mm} mm`,
      dry: 'asciutto',
      cloud: (pct) => `${pct} % di nuvole`,
    },
  },


  trip: {
    beat: 'Battimento',
    carrier: (hz) => `portante ${hz} Hz`,
    left: (time) => `mancano ${time}`,
    planned: (minutes, dest) => (minutes === 0 ? `Viaggio infinito verso ${dest}` : `Viaggio di ${durationIt(minutes)} verso ${dest}`),
    mute: 'Muto',
    unmute: 'Audio',
    level: 'Volume',
    planets: 'Pianeti',
    tunnel: 'Tunnel',
    garden: 'Giardino',
    visualsAria: (now, next) => `Visual: ${now}. Passa a ${next}`,
    showControls: 'Mostra i controlli',
    skipIntro: 'Tocca per saltare',
    hideControls: 'Nascondi i controlli',
    play: 'Riproduci',
    pause: 'Pausa',
    end: 'Fine',
  },

  recheck: {
    after: (minutes, dest) => (minutes === 0 ? `Dopo il viaggio verso ${dest}` : `Dopo ${durationIt(minutes)} verso ${dest}`),
    where: 'Dove sei ora?',
    legend: "Anello: la partenza. Turchese: l'obiettivo. Lime: tu, ora.",
    touch: 'Tocca la mappa dove senti di essere. Trascina per regolare.',
    backToMenu: 'Torna al menu',
    thisIsMe: 'Sono qui',
    efficiency: 'Efficacia',
    effAria: (pct, word) => `Efficacia della sessione: ${pct} per cento. ${word}.`,
    along: 'del percorso',
    moved: 'spostamento',
    leftToGoal: "all'obiettivo",
    word: {
      arrived: 'Arrivo',
      most: 'Quasi tutta la strada',
      part: 'Parte della strada',
      steady: 'Stabile',
      elsewhere: 'Verso altrove',
    },
  },

  history: {
    title: 'Laboratorio',
    empty: 'Ancora niente. Ogni accordatura resta qui, con come ti sentivi dopo il viaggio.',
    count: (c, t) =>
      `${c} ${c === 1 ? 'accordatura' : 'accordature'} · ${t} ${t === 1 ? 'viaggio' : 'viaggi'}`,
    privacy: 'Solo su questo dispositivo. Mai inviato altrove.',
    confirmClear: (n) => (n === 1 ? "Eliminare l'accordatura? Non si può annullare." : `Eliminare tutte le ${n} accordature? Non si può annullare.`),
    deleteAll: 'Elimina tutto',
    keep: 'Tieni',
    deleteJourney: 'Elimina tutto il tuo viaggio',
    heatmap: 'Mappa di calore',
    all: 'Tutto',
    heat: { start: 'Partenza', goal: 'Obiettivo', after: 'Risultato' },
    show: 'Mostra',
    trend: { efficiency: 'Efficacia', valence: 'Umore', arousal: 'Energia' },
    trendEmpty: 'Posizionati sulla mappa dopo un viaggio per vedere come ti muovono i viaggi.',
    trendAria: (item) => `${item} prima e dopo ogni viaggio`,
  },

  forest: {
    title: 'Il mio bosco',
    empty: 'Il tuo primo viaggio pianta il tuo primo albero.',
    count: (n) => `${n} ${n === 1 ? 'pianta' : 'piante'}`,
    hint: 'Trascina per girare, pizzica per avvicinarti, tocca una pianta.',
    unavailable: 'Questo dispositivo non può disegnare il bosco in 3D.',
    close: 'Chiudi',
    result: (pct) => `${pct}% del percorso`,
    noResult: 'Nessuna verifica',
  },

  map: {
    charged: 'Attivazione',
    quiet: 'Quiete',
    unpleasant: 'Sgradevole',
    pleasant: 'Piacevole',
    valence: 'valenza',
    arousal: 'attivazione',
    goal: "l'obiettivo",
    pickAria: 'Mappa del sentire. Toccala, o usa le frecce, per posizionarti. Da sinistra a destra: da sgradevole a piacevole. Dal basso in alto: da quiete ad attivazione.',
    at: (x, y) => `${x} in orizzontale, ${y} in verticale`,
    nowAt: (where) => ` Ora a ${where}.`,
    heatAria: (where) =>
      `Mappa di calore del sentire. La valenza va da sinistra a destra, da sgradevole a piacevole; l'attivazione dal basso in alto, da quiete ad attivazione. Ombreggiato dove cadono più spesso ${where}.`,
    heatWhere: { start: 'le partenze', goal: 'gli obiettivi', after: 'gli arrivi' },
    routeAria: (dest) =>
      `Mappa del sentire. La valenza va da sinistra a destra, da sgradevole a piacevole; l'attivazione dal basso in alto, da quiete ad attivazione. Il tuo punto di partenza e il percorso verso ${dest}.`,
  },
}
