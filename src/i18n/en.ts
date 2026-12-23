/**
 * English strings: the reference set. Every other language must fill the same
 * shape (`Strings`), so a missing key is a type error.
 * Dev-only text (sound lab, variables table, mock history) stays in English.
 */

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

const durationEn = (m: number) => {
  if (m === 0) return 'Infinite'
  if (m < 1) return `${Math.round(m * 60)} s`
  if (m >= 1440) return plural(Math.round(m / 1440), 'day', 'days')
  if (m >= 60 && m % 60 === 0) return `${m / 60} hr`
  return `${m} min`
}

export const en = {
  locale: 'en-GB',
  langName: 'English',
  langToggle: 'Language',

  home: {
    menu: 'Main menu',
    vibrate: 'Vibrate',
    tune: 'Tune',
    lab: 'Lab',
    forest: 'My forest',
    privacy: 'Privacy',
  },

  common: {
    menu: 'Menu',
    home: 'Home',
    cancel: 'Cancel',
    continue: 'Continue',
    tryAgain: 'Try again',
    tune: 'Tune',
    arrived: 'Arrived',
  },

  safety: {
    title: 'Before you listen',
    items: [
      'This is a soundscape for relaxing or focusing. It is not a treatment or a medical device.',
      "Keep it quiet: you should still hear someone speak at arm's length.",
      'Binaural beats need headphones. On a speaker you get a gentler monaural beat.',
      'Sessions last 20 minutes and always stop at 60. Mute is one tap away.',
      'If you feel dizzy or uncomfortable, stop.',
    ],
    check: 'I have read this and will stop if I feel uncomfortable.',
  },

  /** Destinations as the trip names them ("10 minutes to Calm"). */
  dest: { calm: 'Calm', focus: 'Focus', energy: 'Energy', sleep: 'Sleep', connect: 'Connect' },
  /** The places on the destination tuner. */
  destPlace: { calm: 'Shore', focus: 'Workshop', energy: 'Summit', sleep: 'Cave', connect: 'Square' },
  /** The form's priority needs, each one a destination. */
  need: { calm: 'Reduce stress', energy: 'More vital energy', connect: 'Socialize more' },
  weather: {
    clear: 'Clear',
    breezy: 'Breezy',
    overcast: 'Overcast',
    fog: 'Fog',
    drizzle: 'Drizzle',
    storm: 'Storm',
    starry: 'Starry night',
  },
  spot: { jaw: 'Jaw', shoulders: 'Shoulders', chest: 'Chest', belly: 'Belly', head: 'Head' },
  landscape: {
    forest: 'Forest',
    sea: 'Sea',
    mountain: 'Mountain',
    desert: 'Desert',
    nightsky: 'Night sky',
    citydawn: 'City at dawn',
  },
  noise: { silent: 'Silent', murmur: 'Murmur', street: 'Street', loud: 'Loud' },
  sleepSound: { silence: 'Silence', rain: 'Rain', sea: 'Sea', fan: 'A fan', melody: 'A melody' },
  /** The four corners of the feeling map, as states. */
  quadrant: { calm: 'Calm', excited: 'Excited', tense: 'Tense', fatigued: 'Fatigued' },

  /** "3 knots", "1 knot", "no knots". */
  knots: (n: number) => (n === 0 ? 'no knots' : plural(n, 'knot', 'knots')),

  questions: {
    weather: "What's the weather inside you?",
    tight: 'Where is it tight?',
    breathTapBpm: 'Tap each time you breathe in',
    sleepHours: 'Hours slept last night?',
    openLoops: 'How many open loops in your head?',
    destination: 'Where are you going?',
    landscape: 'What does it look like there?',
    minutes: 'How long?',
    body: 'Body counts (optional)',
    profile: 'A few things about you',
    setting: 'How noisy is it around you?',
    screenHours: 'How many hours a day do you spend looking at a screen?',
    practices: 'How many spiritual or religious activities do you do in a year?',
    dreams: 'How many dreams can you remember in a week?',
    covidDoses: 'Are you vaccinated against covid? How many times?',
    orgasmsWeek: 'How many orgasms do you usually have a week?',
    need: 'What is your priority need?',
  },

  tune: {
    head: (i: number, total: number) => `Tuner ${i}/${total}`,
    progress: 'Tuners done',
    seeRoute: 'See my route',
    nowhere: 'Nowhere',
    next: 'Next',
    skip: 'Skip',
    answerLater: 'Answer later',
    tapAll: 'Tap all that apply.',
    minutes: (m: number) => durationEn(m),
    heartbeats: 'Hand on your chest: count heartbeats for 10 s',
    perMinute: (n: number) => `${n} a minute`,
    caffeine: 'Coffees, teas or mate so far?',
    bodyNote: 'Each one can be skipped. Counts stay on this phone.',
    practices: 'Spiritual practices a year',
    fallAsleep: 'What would you fall asleep to?',
    screenHours: 'Screen hours a day',
    plants: 'How many plants live with you?',
    profileNote: 'Asked once, kept on this phone.',
    noiseAround: 'Noise around you',
    restHint: 'A short night: the Shore or the Cave may suit.',
    countdown: (s: number) => `${s} s…`,
    again: 'Again',
    startTimer: (s: number) => `Start ${s} s`,
    count: 'Count',
    less: (label: string) => `${label}: less`,
    more: (label: string) => `${label}: more`,
  },

  breath: {
    asIs: 'Breathe as you are now, without changing anything.',
    unsteady: 'Those taps were uneven. Keep tapping at each in-breath.',
    implausible: 'That does not look like breathing. Tap once per in-breath.',
    about: (bpm: number) => `About ${bpm} breaths a minute.`,
    padLabel: 'Tap as you breathe in',
    in: 'In',
    // Tap to mark (trip screen)
    youBreathe: (bpm: number) => `You breathe about ${bpm} times a minute`,
    guideStarts: (bpm: number) => `; the guide starts at ${bpm}`,
    startsAt: (bpm: number) => `Starts at ${bpm} a minute.`,
    tapAgain: 'Tap again',
    match: 'Match my breath',
    tapHint: (n: number, of: number) =>
      `Breathe as you are now. Tap each time you start to breathe in (${n} of ${of}).`,
    guide: 'Breathing guide',
  },

  summary: {
    title: (minutes: number, dest: string) => (minutes === 0 ? `Infinite trip to ${dest}` : `${durationEn(minutes)} to ${dest}`),
    line: (weather: string, knots: string, landscape: string) => `${weather} inside, ${knots} → ${landscape}`,
    now: (state: string) => `Now: ${state}`,
    variables: 'Variables',
    soundLab: 'Sound lab',
    eyesClosed: 'A lot of screen today: try this trip with your eyes closed.',
    again: 'Check in again',
    pickGoal: 'Where do you want to go?',
    goalTouch: 'Touch the map where you want to arrive. Drag to adjust.',
    pickWhich: 'Which point to place',
    to: (dest: string) => `To: ${dest}`,
  },

  place: {
    ask: 'Shape the sound with the weather where you are?',
    privacy: 'Approximate location only (about 10 km). Never stored.',
    use: 'Use my location',
    notNow: 'Not now',
    locating: 'Finding where you are…',
    fetching: (where: string) => `Reading the weather near ${where}…`,
    near: (where: string) => `Near ${where}`,
    offline: 'No weather reading right now. Daylight is real; rain and wind are imagined.',
    staysImagined: 'The weather stays imagined.',
    browserSaid: (detail: string) => `Browser said: ${detail}`,
    useWeather: 'Use the weather where you are',
    card: 'Weather where you are',
    attribution: 'Data from MET Norway',
    failure: {
      insecure: 'Location only works on a secure page (https or localhost). Open the app at localhost, then try again.',
      denied: 'Location is blocked for this page. Allow it in the browser’s site settings (the icon left of the address), then try again.',
      unavailable: 'This device could not find a position. On a computer, check that the system’s location services are on.',
      timeout: 'Finding a position took too long.',
    },
    reading: {
      wind: (kmh: number) => `Wind ${kmh} km/h`,
      rain: (mm: string) => `rain ${mm} mm`,
      dry: 'dry',
      cloud: (pct: number) => `${pct} % cloud`,
    },
  },


  trip: {
    beat: 'Beat',
    carrier: (hz: number) => `carrier ${hz} Hz`,
    left: (time: string) => `${time} left`,
    planned: (minutes: number, dest: string) => (minutes === 0 ? `Infinite trip to ${dest}` : `${durationEn(minutes)} trip to ${dest}`),
    mute: 'Mute',
    unmute: 'Unmute',
    level: 'Level',
    planets: 'Planets',
    tunnel: 'Tunnel',
    garden: 'Garden',
    visualsAria: (now: string, next: string) => `Visuals: ${now}. Switch to ${next}`,
    showControls: 'Show controls',
    skipIntro: 'Tap to skip',
    hideControls: 'Hide controls',
    play: 'Play',
    pause: 'Pause',
    end: 'End',
  },

  recheck: {
    after: (minutes: number, dest: string) => (minutes === 0 ? `After your trip toward ${dest}` : `After ${durationEn(minutes)} toward ${dest}`),
    where: 'Where are you now?',
    legend: 'Ring: where you started. Teal: the goal. Lime: you now.',
    touch: 'Touch the map where you feel you are. Drag to adjust.',
    backToMenu: 'Back to menu',
    thisIsMe: 'This is me',
    efficiency: 'Efficiency',
    effAria: (pct: number, word: string) => `Session efficiency ${pct} percent. ${word}.`,
    along: 'along the route',
    moved: 'moved',
    leftToGoal: 'left to goal',
    word: {
      arrived: 'Arrived',
      most: 'Most of the way',
      part: 'Part of the way',
      steady: 'Held steady',
      elsewhere: 'Drifted elsewhere',
    },
  },

  history: {
    title: 'Lab',
    empty: 'Nothing yet. Each tune you take is kept here, with how you felt after the trip.',
    count: (checkIns: number, trips: number) =>
      `${plural(checkIns, 'check-in', 'check-ins')} · ${plural(trips, 'trip', 'trips')}`,
    privacy: 'Kept only on this device. Never sent anywhere.',
    confirmClear: (n: number) => `Delete all ${n} check-ins? This cannot be undone.`,
    deleteAll: 'Delete all',
    keep: 'Keep',
    deleteJourney: 'Delete your whole journey',
    heatmap: 'Heatmap',
    all: 'All',
    heat: { start: 'Start', goal: 'Goal', after: 'Result' },
    show: 'Show',
    trend: { efficiency: 'Efficiency', valence: 'Mood', arousal: 'Energy' },
    trendEmpty: 'Place yourself on the map after a trip to see how trips move you.',
    trendAria: (item: string) => `${item} before and after each trip`,
  },

  forest: {
    title: 'My forest',
    empty: 'Your first trip plants your first tree.',
    count: (n: number) => plural(n, 'plant', 'plants'),
    hint: 'Drag to walk around, pinch to come closer, tap a plant.',
    unavailable: 'This device cannot draw the forest in 3D.',
    close: 'Close',
    result: (pct: number) => `${pct}% of the way`,
    noResult: 'No re-check',
  },

  map: {
    charged: 'Charged',
    quiet: 'Quiet',
    unpleasant: 'Unpleasant',
    pleasant: 'Pleasant',
    valence: 'valence',
    arousal: 'arousal',
    goal: 'the goal',
    pickAria: 'Feeling map. Touch, or use the arrow keys, to place yourself. Left to right: unpleasant to pleasant. Bottom to top: quiet to charged.',
    at: (x: string, y: string) => `${x} across, ${y} up`,
    nowAt: (where: string) => ` Now at ${where}.`,
    heatAria: (where: string) =>
      `Feeling map heatmap. Valence runs left to right from unpleasant to pleasant, arousal bottom to top from quiet to charged. Shaded where ${where} most often.`,
    heatWhere: { start: 'you started', goal: 'you aimed', after: 'you landed' },
    routeAria: (dest: string) =>
      `Feeling map. Valence runs left to right from unpleasant to pleasant, arousal bottom to top from quiet to charged. Your start point and the route to ${dest}.`,
  },
}

export type Strings = typeof en
