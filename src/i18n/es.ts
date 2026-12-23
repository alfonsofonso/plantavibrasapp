import type { Strings } from './en'

const durationEs = (m: number) => {
  if (m === 0) return 'Infinito'
  if (m < 1) return `${Math.round(m * 60)} s`
  if (m >= 1440) {
    const d = Math.round(m / 1440)
    return `${d} ${d === 1 ? 'día' : 'días'}`
  }
  if (m >= 60 && m % 60 === 0) return `${m / 60} h`
  return `${m} min`
}

/** Spanish. Informal "tú"; question titles from the v2 questions doc. States as nouns (no gender). */
export const es: Strings = {
  locale: 'es-ES',
  langName: 'Español',
  langToggle: 'Idioma',

  home: {
    menu: 'Menú principal',
    vibrate: 'Vibra',
    tune: 'Afina',
    lab: 'Laboratorio',
    forest: 'Mi bosque',
    privacy: 'Privacidad',
  },

  common: {
    menu: 'Menú',
    home: 'Inicio',
    cancel: 'Cancelar',
    continue: 'Continuar',
    tryAgain: 'Reintentar',
    tune: 'Afina',
    arrived: 'Llegada',
  },

  safety: {
    title: 'Antes de escuchar',
    items: [
      'Esto es un paisaje sonoro para relajarte o concentrarte. No es un tratamiento ni un dispositivo médico.',
      'Volumen bajo: deberías poder oír a alguien que te habla a un brazo de distancia.',
      'Los pulsos binaurales necesitan auriculares. Con el altavoz oirás un pulso monoaural más suave.',
      'Las sesiones duran 20 minutos y siempre se detienen a los 60. Silenciar está a un toque.',
      'Si notas mareo o malestar, para.',
    ],
    check: 'Lo he leído y pararé si noto malestar.',
  },

  dest: { calm: 'Calma', focus: 'Enfoque', energy: 'Energía', sleep: 'Sueño', connect: 'Conexión' },
  destPlace: { calm: 'Orilla', focus: 'Taller', energy: 'Cumbre', sleep: 'Cueva', connect: 'Plaza' },
  need: { calm: 'Reducir el estrés', energy: 'Aumentar mi energía vital', connect: 'Socializar más' },
  weather: {
    clear: 'Despejado',
    breezy: 'Brisa',
    overcast: 'Nublado',
    fog: 'Niebla',
    drizzle: 'Llovizna',
    storm: 'Tormenta',
    starry: 'Noche estrellada',
  },
  spot: { jaw: 'Mandíbula', shoulders: 'Hombros', chest: 'Pecho', belly: 'Barriga', head: 'Cabeza' },
  landscape: {
    forest: 'Bosque',
    sea: 'Mar',
    mountain: 'Montaña',
    desert: 'Desierto',
    nightsky: 'Cielo nocturno',
    citydawn: 'Ciudad al alba',
  },
  noise: { silent: 'Silencio', murmur: 'Murmullo', street: 'Calle', loud: 'Fuerte' },
  sleepSound: { silence: 'Silencio', rain: 'Lluvia', sea: 'Mar', fan: 'Un ventilador', melody: 'Una melodía' },
  quadrant: { calm: 'Calma', excited: 'Entusiasmo', tense: 'Tensión', fatigued: 'Cansancio' },

  knots: (n) => (n === 0 ? 'ningún nudo' : n === 1 ? '1 nudo' : `${n} nudos`),

  questions: {
    weather: '¿Qué tiempo hace dentro de ti?',
    tight: '¿Dónde aprieta?',
    breathTapBpm: 'Toca cada vez que inspiras',
    sleepHours: '¿Cuántas horas has dormido?',
    openLoops: '¿Cuántas cosas pendientes tienes en la cabeza?',
    destination: '¿Adónde vas?',
    landscape: '¿Cómo es ese lugar?',
    minutes: '¿Cuánto tiempo?',
    body: 'Cuentas del cuerpo (opcional)',
    profile: 'Algunas cosas sobre ti',
    setting: '¿Cuánto ruido hay a tu alrededor?',
    screenHours: '¿Cuántas horas diarias pasas mirando una pantalla?',
    practices: '¿Cuántas actividades de carácter espiritual o religioso realizas en un año?',
    dreams: '¿Cuántos sueños eres capaz de recordar en una semana?',
    covidDoses: '¿Estás vacunado de covid? ¿Cuántas veces?',
    orgasmsWeek: '¿Cuántos orgasmos semanales sueles tener?',
    need: '¿Cuál es tu necesidad prioritaria?',
  },

  tune: {
    head: (i, total) => `Afinador ${i}/${total}`,
    progress: 'Afinadores hechos',
    seeRoute: 'Ver mi ruta',
    nowhere: 'En ningún sitio',
    next: 'Siguiente',
    skip: 'Saltar',
    answerLater: 'Responder más tarde',
    tapAll: 'Puedes elegir más de uno.',
    minutes: (m) => durationEs(m),
    heartbeats: 'Mano en el pecho: cuenta los latidos durante 10 s',
    perMinute: (n) => `${n} por minuto`,
    caffeine: '¿Cafés, tés o mates hasta ahora?',
    bodyNote: 'Puedes saltar cualquiera. Las cuentas se quedan en este móvil.',
    practices: 'Prácticas espirituales al año',
    fallAsleep: '¿Con qué te dormirías?',
    screenHours: 'Horas de pantalla al día',
    plants: '¿Cuántas plantas viven contigo?',
    profileNote: 'Se pregunta una sola vez y se queda en este móvil.',
    noiseAround: 'Ruido a tu alrededor',
    restHint: 'Una noche corta: quizá te vayan bien la Orilla o la Cueva.',
    countdown: (s) => `${s} s…`,
    again: 'Otra vez',
    startTimer: (s) => `Empezar ${s} s`,
    count: 'Cuenta',
    less: (label) => `${label}: menos`,
    more: (label) => `${label}: más`,
  },

  breath: {
    asIs: 'Respira como ahora, sin cambiar nada.',
    unsteady: 'Los toques han sido irregulares. Sigue tocando en cada inspiración.',
    implausible: 'Eso no parece una respiración. Toca una vez por inspiración.',
    about: (bpm) => `Unas ${bpm} respiraciones por minuto.`,
    padLabel: 'Toca al inspirar',
    in: 'Inspira',
    youBreathe: (bpm) => `Respiras unas ${bpm} veces por minuto`,
    guideStarts: (bpm) => `; la guía empieza en ${bpm}`,
    startsAt: (bpm) => `Empieza en ${bpm} por minuto.`,
    tapAgain: 'Volver a tocar',
    match: 'Seguir mi respiración',
    tapHint: (n, of) => `Respira como ahora. Toca cada vez que empieces a inspirar (${n} de ${of}).`,
    guide: 'Guía de respiración',
  },

  summary: {
    title: (minutes, dest) => (minutes === 0 ? `Viaje infinito hacia ${dest}` : `${durationEs(minutes)} hacia ${dest}`),
    line: (weather, knots, landscape) => `${weather} por dentro, ${knots} → ${landscape}`,
    now: (state) => `Ahora: ${state}`,
    variables: 'Variables',
    soundLab: 'Laboratorio de sonido',
    eyesClosed: 'Mucha pantalla hoy: prueba este viaje con los ojos cerrados.',
    again: 'Volver a afinar',
    pickGoal: '¿A dónde quieres ir?',
    goalTouch: 'Toca el mapa donde quieres llegar. Arrastra para ajustar.',
    pickWhich: 'Qué punto colocar',
    to: (dest) => `Hacia: ${dest}`,
  },

  place: {
    ask: '¿Quieres dar forma al sonido con el tiempo que hace donde estás?',
    privacy: 'Solo ubicación aproximada (unos 10 km). Nunca se guarda.',
    use: 'Usar mi ubicación',
    notNow: 'Ahora no',
    locating: 'Buscando dónde estás…',
    fetching: (where) => `Leyendo el tiempo cerca de ${where}…`,
    near: (where) => `Cerca de ${where}`,
    offline: 'Ahora no hay lectura del tiempo. La luz del día es real; la lluvia y el viento, imaginados.',
    staysImagined: 'El tiempo sigue imaginado.',
    browserSaid: (detail) => `El navegador dice: ${detail}`,
    useWeather: 'Usar el tiempo que hace donde estás',
    card: 'El tiempo donde estás',
    attribution: 'Datos de MET Norway',
    failure: {
      insecure: 'La ubicación solo funciona en una página segura (https o localhost). Abre la app en localhost y vuelve a intentarlo.',
      denied: 'La ubicación está bloqueada en esta página. Permítela en la configuración del sitio del navegador (el icono a la izquierda de la dirección) y vuelve a intentarlo.',
      unavailable: 'Este dispositivo no ha encontrado ninguna posición. En un ordenador, comprueba que los servicios de ubicación del sistema estén activados.',
      timeout: 'Encontrar la posición ha tardado demasiado.',
    },
    reading: {
      wind: (kmh) => `Viento ${kmh} km/h`,
      rain: (mm) => `lluvia ${mm} mm`,
      dry: 'seco',
      cloud: (pct) => `${pct} % de nubes`,
    },
  },


  trip: {
    beat: 'Pulso',
    carrier: (hz) => `portadora ${hz} Hz`,
    left: (time) => `quedan ${time}`,
    planned: (minutes, dest) => (minutes === 0 ? `Viaje infinito hacia ${dest}` : `Viaje de ${durationEs(minutes)} hacia ${dest}`),
    mute: 'Silenciar',
    unmute: 'Activar sonido',
    level: 'Volumen',
    planets: 'Planetas',
    tunnel: 'Túnel',
    garden: 'Jardín',
    visualsAria: (now, next) => `Visuales: ${now}. Cambiar a ${next}`,
    showControls: 'Mostrar controles',
    skipIntro: 'Toca para saltar',
    hideControls: 'Ocultar controles',
    play: 'Reproducir',
    pause: 'Pausa',
    end: 'Finalizar',
  },

  recheck: {
    after: (minutes, dest) => (minutes === 0 ? `Tras tu viaje hacia ${dest}` : `Tras ${durationEs(minutes)} hacia ${dest}`),
    where: '¿Dónde estás ahora?',
    legend: 'Anillo: de dónde saliste. Turquesa: el objetivo. Lima: tú, ahora.',
    touch: 'Toca el mapa donde sientes que estás. Arrastra para ajustar.',
    backToMenu: 'Volver al menú',
    thisIsMe: 'Estoy aquí',
    efficiency: 'Eficacia',
    effAria: (pct, word) => `Eficacia de la sesión: ${pct} por ciento. ${word}.`,
    along: 'del recorrido',
    moved: 'movimiento',
    leftToGoal: 'hasta el objetivo',
    word: {
      arrived: 'Llegada',
      most: 'Casi todo el camino',
      part: 'Parte del camino',
      steady: 'Estable',
      elsewhere: 'Hacia otro lugar',
    },
  },

  history: {
    title: 'Laboratorio',
    empty: 'Aún nada. Cada afinación se guarda aquí, con cómo te sentías tras el viaje.',
    count: (c, t) =>
      `${c} ${c === 1 ? 'afinación' : 'afinaciones'} · ${t} ${t === 1 ? 'viaje' : 'viajes'}`,
    privacy: 'Solo en este dispositivo. Nunca se envía.',
    confirmClear: (n) => (n === 1 ? '¿Borrar la afinación? No se puede deshacer.' : `¿Borrar las ${n} afinaciones? No se puede deshacer.`),
    deleteAll: 'Borrar todo',
    keep: 'Conservar',
    deleteJourney: 'Borrar todo tu viaje',
    heatmap: 'Mapa de calor',
    all: 'Todo',
    heat: { start: 'Inicio', goal: 'Objetivo', after: 'Resultado' },
    show: 'Mostrar',
    trend: { efficiency: 'Eficacia', valence: 'Ánimo', arousal: 'Energía' },
    trendEmpty: 'Sitúate en el mapa después de un viaje para ver cómo te mueven los viajes.',
    trendAria: (item) => `${item} antes y después de cada viaje`,
  },

  forest: {
    title: 'Mi bosque',
    empty: 'Tu primer viaje planta tu primer árbol.',
    count: (n) => `${n} ${n === 1 ? 'planta' : 'plantas'}`,
    hint: 'Arrastra para rodearlo, pellizca para acercarte, toca una planta.',
    unavailable: 'Este dispositivo no puede dibujar el bosque en 3D.',
    close: 'Cerrar',
    result: (pct) => `${pct}% del camino`,
    noResult: 'Sin revisión',
  },

  map: {
    charged: 'Activación',
    quiet: 'Quietud',
    unpleasant: 'Desagradable',
    pleasant: 'Agradable',
    valence: 'valencia',
    arousal: 'activación',
    goal: 'el objetivo',
    pickAria: 'Mapa del sentir. Tócalo, o usa las flechas, para situarte. De izquierda a derecha: de desagradable a agradable. De abajo arriba: de quietud a activación.',
    at: (x, y) => `${x} en horizontal, ${y} en vertical`,
    nowAt: (where) => ` Ahora en ${where}.`,
    heatAria: (where) =>
      `Mapa de calor del sentir. La valencia va de izquierda a derecha, de desagradable a agradable; la activación, de abajo arriba, de quietud a activación. Sombreado donde ${where} más a menudo.`,
    heatWhere: { start: 'empezaste', goal: 'apuntaste', after: 'llegaste' },
    routeAria: (dest) =>
      `Mapa del sentir. La valencia va de izquierda a derecha, de desagradable a agradable; la activación, de abajo arriba, de quietud a activación. Tu punto de partida y la ruta hacia ${dest}.`,
  },
}
