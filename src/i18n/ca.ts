import type { Strings } from './en'

const durationCa = (m: number) => {
  if (m === 0) return 'Infinit'
  if (m < 1) return `${Math.round(m * 60)} s`
  if (m >= 1440) {
    const d = Math.round(m / 1440)
    return `${d} ${d === 1 ? 'dia' : 'dies'}`
  }
  if (m >= 60 && m % 60 === 0) return `${m / 60} h`
  return `${m} min`
}

/** Catalan (default). Informal "tu"; states as nouns to avoid gendered adjectives. */
export const ca: Strings = {
  locale: 'ca-ES',
  langName: 'Català',
  langToggle: 'Idioma',

  home: {
    menu: 'Menú principal',
    vibrate: 'Vibra',
    tune: 'Afina',
    lab: 'Laboratori',
    forest: 'El meu bosc',
    privacy: 'Privacitat',
  },

  common: {
    menu: 'Menú',
    home: 'Inici',
    cancel: 'Cancel·la',
    continue: 'Continua',
    tryAgain: 'Torna-ho a provar',
    tune: 'Afina',
    arrived: 'Arribada',
  },

  safety: {
    title: "Abans d'escoltar",
    items: [
      'Això és un paisatge sonor per relaxar-te o concentrar-te. No és cap tractament ni cap dispositiu mèdic.',
      'Volum baix: hauries de poder sentir algú que et parla a un braç de distància.',
      "Els batecs binaurals necessiten auriculars. Amb l'altaveu sentiràs un batec monoaural més suau.",
      "Les sessions duren 20 minuts i sempre s'aturen als 60. Silenciar és a un toc.",
      'Si notes mareig o malestar, para.',
    ],
    check: 'Ho he llegit i pararé si noto malestar.',
  },

  dest: { calm: 'Calma', focus: 'Focus', energy: 'Energia', sleep: 'Son', connect: 'Connexió' },
  destPlace: { calm: 'Platja', focus: 'Taller', energy: 'Cim', sleep: 'Cova', connect: 'Plaça' },
  need: { calm: "Reduir l'estrès", energy: 'Augmentar la meva energia vital', connect: 'Socialitzar més' },
  weather: {
    clear: 'Serè',
    breezy: 'Brisa',
    overcast: 'Ennuvolat',
    fog: 'Boira',
    drizzle: 'Plugim',
    storm: 'Tempesta',
    starry: 'Nit estrellada',
  },
  spot: { jaw: 'Mandíbula', shoulders: 'Espatlles', chest: 'Pit', belly: 'Panxa', head: 'Cap' },
  landscape: {
    forest: 'Bosc',
    sea: 'Mar',
    mountain: 'Muntanya',
    desert: 'Desert',
    nightsky: 'Cel de nit',
    citydawn: "Ciutat a l'alba",
  },
  noise: { silent: 'Silenci', murmur: 'Murmuri', street: 'Carrer', loud: 'Fort' },
  sleepSound: { silence: 'Silenci', rain: 'Pluja', sea: 'Mar', fan: 'Un ventilador', melody: 'Una melodia' },
  quadrant: { calm: 'Calma', excited: 'Entusiasme', tense: 'Tensió', fatigued: 'Cansament' },

  knots: (n) => (n === 0 ? 'cap nus' : n === 1 ? '1 nus' : `${n} nusos`),

  questions: {
    weather: 'Quin temps fa dins teu?',
    tight: 'On estreny?',
    breathTapBpm: 'Toca cada cop que inspiris',
    sleepHours: 'Quantes hores has dormit?',
    openLoops: 'Quantes coses pendents tens al cap?',
    destination: 'On vas?',
    landscape: 'Com és aquell lloc?',
    minutes: 'Quanta estona?',
    body: 'Comptes del cos (opcional)',
    profile: 'Unes quantes coses sobre tu',
    setting: 'Quant soroll hi ha al teu voltant?',
    screenHours: 'Quantes hores al dia passes mirant una pantalla?',
    practices: "Quantes activitats de caràcter espiritual o religiós fas en un any?",
    dreams: 'Quants somnis ets capaç de recordar en una setmana?',
    covidDoses: 'Estàs vacunat de la covid? Quantes vegades?',
    orgasmsWeek: 'Quants orgasmes setmanals sols tenir?',
    need: 'Quina és la teva necessitat prioritària?',
  },

  tune: {
    head: (i, total) => `Afinador ${i}/${total}`,
    progress: 'Afinadors fets',
    seeRoute: 'Mostra la meva ruta',
    nowhere: 'Enlloc',
    next: 'Següent',
    skip: 'Salta',
    answerLater: 'Respondre més tard',
    tapAll: "Pots triar-ne més d'un.",
    minutes: (m) => durationCa(m),
    heartbeats: 'Mà al pit: compta els batecs durant 10 s',
    perMinute: (n) => `${n} per minut`,
    caffeine: 'Cafès, tes o mates fins ara?',
    bodyNote: 'Pots saltar qualsevol. Els comptes es queden en aquest mòbil.',
    practices: "Pràctiques espirituals a l'any",
    fallAsleep: "Amb què t'adormiries?",
    screenHours: 'Hores de pantalla al dia',
    plants: 'Quantes plantes viuen amb tu?',
    profileNote: 'Només es pregunta un cop i es queda en aquest mòbil.',
    noiseAround: 'Soroll al teu voltant',
    restHint: 'Una nit curta: potser et va bé la Platja o la Cova.',
    countdown: (s) => `${s} s…`,
    again: 'Un altre cop',
    startTimer: (s) => `Comença ${s} s`,
    count: 'Compte',
    less: (label) => `${label}: menys`,
    more: (label) => `${label}: més`,
  },

  breath: {
    asIs: 'Respira com ara, sense canviar res.',
    unsteady: 'Els tocs han estat irregulars. Continua tocant a cada inspiració.',
    implausible: 'Això no sembla una respiració. Toca un cop per inspiració.',
    about: (bpm) => `Unes ${bpm} respiracions per minut.`,
    padLabel: 'Toca quan inspiris',
    in: 'Inspira',
    youBreathe: (bpm) => `Respires unes ${bpm} vegades per minut`,
    guideStarts: (bpm) => `; la guia comença a ${bpm}`,
    startsAt: (bpm) => `Comença a ${bpm} per minut.`,
    tapAgain: 'Torna a tocar',
    match: 'Segueix la meva respiració',
    tapHint: (n, of) => `Respira com ara. Toca cada cop que comencis a inspirar (${n} de ${of}).`,
    guide: 'Guia de respiració',
  },

  summary: {
    title: (minutes, dest) => (minutes === 0 ? `Viatge infinit cap a ${dest}` : `${durationCa(minutes)} cap a ${dest}`),
    line: (weather, knots, landscape) => `${weather} per dins, ${knots} → ${landscape}`,
    now: (state) => `Ara: ${state}`,
    variables: 'Variables',
    soundLab: 'Laboratori de so',
    eyesClosed: 'Molta pantalla avui: prova aquest viatge amb els ulls tancats.',
    again: 'Torna a afinar',
    pickGoal: 'On vols anar?',
    goalTouch: 'Toca el mapa on vols arribar. Arrossega per ajustar.',
    pickWhich: 'Quin punt col·locar',
    to: (dest) => `Cap a: ${dest}`,
  },

  place: {
    ask: 'Vols donar forma al so amb el temps que fa on ets?',
    privacy: 'Només ubicació aproximada (uns 10 km). No es desa mai.',
    use: 'Fes servir la meva ubicació',
    notNow: 'Ara no',
    locating: 'Buscant on ets…',
    fetching: (where) => `Llegint el temps a prop de ${where}…`,
    near: (where) => `A prop de ${where}`,
    offline: 'Ara no hi ha lectura del temps. La llum del dia és real; la pluja i el vent, imaginats.',
    staysImagined: 'El temps continua imaginat.',
    browserSaid: (detail) => `El navegador diu: ${detail}`,
    useWeather: 'Fes servir el temps que fa on ets',
    card: 'El temps on ets',
    attribution: 'Dades de MET Norway',
    failure: {
      insecure: "La ubicació només funciona en una pàgina segura (https o localhost). Obre l'app a localhost i torna-ho a provar.",
      denied: "La ubicació està bloquejada en aquesta pàgina. Permet-la a la configuració del lloc del navegador (la icona a l'esquerra de l'adreça) i torna-ho a provar.",
      unavailable: "Aquest dispositiu no ha trobat cap posició. En un ordinador, comprova que els serveis d'ubicació del sistema estiguin activats.",
      timeout: 'Trobar la posició ha trigat massa.',
    },
    reading: {
      wind: (kmh) => `Vent ${kmh} km/h`,
      rain: (mm) => `pluja ${mm} mm`,
      dry: 'sec',
      cloud: (pct) => `${pct} % de núvols`,
    },
  },


  trip: {
    beat: 'Batec',
    carrier: (hz) => `portadora ${hz} Hz`,
    left: (time) => `queden ${time}`,
    planned: (minutes, dest) => (minutes === 0 ? `Viatge infinit cap a ${dest}` : `Viatge de ${durationCa(minutes)} cap a ${dest}`),
    mute: 'Silencia',
    unmute: 'Activa el so',
    level: 'Volum',
    planets: 'Planetes',
    tunnel: 'Túnel',
    garden: 'Jardí',
    visualsAria: (now, next) => `Visuals: ${now}. Canvia a ${next}`,
    showControls: 'Mostra els controls',
    skipIntro: 'Toca per saltar',
    hideControls: 'Amaga els controls',
    play: 'Reprodueix',
    pause: 'Pausa',
    end: 'Finalitza',
  },

  recheck: {
    after: (minutes, dest) => (minutes === 0 ? `Després del viatge cap a ${dest}` : `Després de ${durationCa(minutes)} cap a ${dest}`),
    where: 'On ets ara?',
    legend: "Anell: d'on has sortit. Turquesa: l'objectiu. Llima: tu, ara.",
    touch: 'Toca el mapa on sents que ets. Arrossega per ajustar.',
    backToMenu: 'Torna al menú',
    thisIsMe: 'Soc aquí',
    efficiency: 'Eficàcia',
    effAria: (pct, word) => `Eficàcia de la sessió: ${pct} per cent. ${word}.`,
    along: 'del recorregut',
    moved: 'moviment',
    leftToGoal: "fins a l'objectiu",
    word: {
      arrived: 'Arribada',
      most: 'Gairebé tot el camí',
      part: 'Part del camí',
      steady: 'Estable',
      elsewhere: 'Cap a un altre lloc',
    },
  },

  history: {
    title: 'Laboratori',
    empty: 'Encara res. Cada afinació es guarda aquí, amb com et senties després del viatge.',
    count: (c, t) =>
      `${c} ${c === 1 ? 'afinació' : 'afinacions'} · ${t} ${t === 1 ? 'viatge' : 'viatges'}`,
    privacy: "Només en aquest dispositiu. No s'envia enlloc.",
    confirmClear: (n) => (n === 1 ? "Vols esborrar l'afinació? No es pot desfer." : `Vols esborrar les ${n} afinacions? No es pot desfer.`),
    deleteAll: "Esborra-ho tot",
    keep: 'Conserva',
    deleteJourney: 'Esborra tot el teu viatge',
    heatmap: 'Mapa de calor',
    all: 'Tot',
    heat: { start: 'Inici', goal: 'Objectiu', after: 'Resultat' },
    show: 'Mostra',
    trend: { efficiency: 'Eficàcia', valence: 'Ànim', arousal: 'Energia' },
    trendEmpty: "Situa't al mapa després d'un viatge per veure com et mouen els viatges.",
    trendAria: (item) => `${item} abans i després de cada viatge`,
  },

  forest: {
    title: 'El meu bosc',
    empty: 'El teu primer viatge planta el teu primer arbre.',
    count: (n) => `${n} ${n === 1 ? 'planta' : 'plantes'}`,
    hint: "Arrossega per voltar, pinça per acostar-te, toca una planta.",
    unavailable: 'Aquest dispositiu no pot dibuixar el bosc en 3D.',
    close: 'Tanca',
    result: (pct) => `${pct}% del camí`,
    noResult: 'Sense revisió',
  },

  map: {
    charged: 'Activació',
    quiet: 'Quietud',
    unpleasant: 'Desagradable',
    pleasant: 'Agradable',
    valence: 'valència',
    arousal: 'activació',
    goal: "l'objectiu",
    pickAria: "Mapa del sentir. Toca'l, o fes servir les fletxes, per situar-t'hi. D'esquerra a dreta: de desagradable a agradable. De baix a dalt: de quietud a activació.",
    at: (x, y) => `${x} en horitzontal, ${y} en vertical`,
    nowAt: (where) => ` Ara a ${where}.`,
    heatAria: (where) =>
      `Mapa de calor del sentir. La valència va d'esquerra a dreta, de desagradable a agradable; l'activació, de baix a dalt, de quietud a activació. Ombrejat on ${where} més sovint.`,
    heatWhere: { start: 'has començat', goal: 'has apuntat', after: 'has arribat' },
    routeAria: (dest) =>
      `Mapa del sentir. La valència va d'esquerra a dreta, de desagradable a agradable; l'activació, de baix a dalt, de quietud a activació. El teu punt d'inici i la ruta cap a ${dest}.`,
  },
}
