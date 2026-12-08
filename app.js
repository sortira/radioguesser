const API_URL = "https://de1.api.radio-browser.info/json/stations/search";
const ROUND_POOL_SIZE = 1000;
const MAX_STATIONS = 20;
const PROFILE_KEY = "radioguesser.profile";
const SESSION_KEY = "radioguesser.session";
const CELEBRATION_SCORE_THRESHOLD = 2500;
const CONTINENT_COUNTRIES = {
  Africa: "DZ AO BJ BW BF BI CV CM CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU MA MZ NA NE NG RW ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW EH",
  Asia: "AF AM AZ BH BD BT BN KH CN CY GE IN ID IR IQ IL JP JO KZ KW KG LA LB MY MV MN MM NP KP KR OM PK PS PH QA SA SG LK SY TW TJ TH TL TR TM AE UZ VN YE",
  Europe: "AD AL AT BY BE BA BA BG HR CZ DK EE FI FR DE GR HU IS IE IT XK LV LI LT LU MT MD MC ME NL MK NO PL PT RO RU SM RS SK SI ES SE CH UA GB VA",
  "North America": "AG BS BB BZ BM CA CR CU DM DO SV GD GT HT HN JM MX NI PA KN LC VC TT US GL PR",
  "South America": "AR BO BR CL CO EC GY PY PE SR UY VE FK",
  Oceania: "AU NZ FJ PG SB VU WS TO KI TV NR FM MH PW NC PF GU MP AS"
};
const CONTINENT_BY_COUNTRY = new Map(
  Object.entries(CONTINENT_COUNTRIES).flatMap(([continent, codes]) => codes.split(" ").map((code) => [code, continent]))
);
const STATION_PHRASES = [
  "Unlabelled station",
  "A distant voice",
  "Beyond the horizon",
  "Faraway frequency",
  "Untold station",
  "Worldwide sound",
  "World frequency",
  "Unheard place",
  "Wandering song",
  "Distant voice",
  "Airwave corner",
  "Someone's favourite station",
  "Small signal",
  "Faraway voice",
  "Unfamiliar melody",
  "Somewhere else",
  "Find by ear",
  "Airwaves calling",
  "Faraway window",
  "Tonight's station",
  "Distant rhythm",
  "Signal mystery",
  "Somewhere, live",
  "Travelling voice",
  "Find this station",
  "Faraway hello",
  "Trust your ears",
  "Radio, somewhere",
  "Shortwave sound",
  "Static stories",
  "Faraway broadcast",
  "Wandering tune",
  "Signal unknown",
  "Another station",
  "Open frequency",
  "Radio curiosity",
  "Next place",
  "Somewhere calls",
  "Beyond the dial",
  "World of sound"
];

const elements = {
  audio: document.querySelector("#radio-audio"),
  play: document.querySelector("#play-button"),
  skip: document.querySelector("#skip-button"),
  guess: document.querySelector("#guess-button"),
  next: document.querySelector("#next-button"),
  mapHint: document.querySelector("#map-hint"),
  round: document.querySelector("#round-number"),
  score: document.querySelector("#total-score"),
  stationName: document.querySelector("#station-name"),
  stationMeta: document.querySelector("#station-meta"),
  stationOverline: document.querySelector("#station-overline"),
  playerTitle: document.querySelector("#player-title"),
  playerSubtitle: document.querySelector("#player-subtitle"),
  status: document.querySelector("#status-label"),
  error: document.querySelector("#audio-error"),
  result: document.querySelector("#result-card"),
  resultTitle: document.querySelector("#result-title"),
  resultDistance: document.querySelector("#result-distance"),
  resultPoints: document.querySelector("#result-points"),
  resultLocation: document.querySelector("#result-location"),
  streak: document.querySelector("#streak-count"),
  greeting: document.querySelector("#player-greeting"),
  shareX: document.querySelector("#game-share-x"),
  shareWhatsapp: document.querySelector("#game-share-whatsapp"),
  openSummary: document.querySelector("#open-summary"),
  summaryHint: document.querySelector("#summary-hint"),
  summaryDialog: document.querySelector("#session-summary"),
  closeSummary: document.querySelector("#close-summary"),
  summaryScore: document.querySelector("#summary-score"),
  summaryRounds: document.querySelector("#summary-rounds"),
  summaryBestStreak: document.querySelector("#summary-best-streak"),
  summaryMost: document.querySelector("#summary-most"),
  summaryLeast: document.querySelector("#summary-least"),
  summaryEmpty: document.querySelector("#summary-empty"),
  continentBreakdown: document.querySelector("#continent-breakdown")
};

const profile = JSON.parse(localStorage.getItem(PROFILE_KEY) || "null") || { username: "" };
let session = JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
if (!session) {
  session = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    username: profile.username,
    score: 0,
    rounds: 0,
    streak: 0,
    bestStreak: 0,
    currentStation: null,
    currentGuess: null,
    currentResult: null,
    history: [],
    startedAt: Date.now()
  };
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}
if (!Array.isArray(session.history)) {
  session.history = [];
  if (session.currentResult && session.currentStation) {
    session.history.push({
      continent: continentForStation(session.currentStation),
      distance: Number(session.currentResult.distance),
      score: Number(session.currentResult.score)
    });
  }
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

const map = L.map("map", {
  center: [22, 8],
  zoom: 2,
  minZoom: 2,
  maxZoom: 7,
  worldCopyJump: true,
  zoomControl: false,
  attributionControl: true
});

L.tileLayer("https://tile.openstreetmap.de/{z}/{x}/{y}.png", {
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> · <a href="https://www.openstreetmap.de/">OpenStreetMap Deutschland</a>',
  maxZoom: 19
}).addTo(map);
L.control.zoom({ position: "topright" }).addTo(map);

const stationLayer = L.layerGroup().addTo(map);
let stations = [];
let currentStation = null;
let guessPosition = null;
let guessMarker = null;
let points = Number(session.score) || 0;
let round = 0;
let hasGuessed = Boolean(session.currentResult);
let busy = false;
let phraseTimer = null;
let previousStationPhrase = "";
let resultAudioContext = null;

function saveSession() {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

function updateSessionHud() {
  elements.score.textContent = points.toLocaleString();
  elements.streak.textContent = Number(session.streak || 0).toLocaleString();
  const completedRounds = Number(session.rounds || 0);
  elements.openSummary.disabled = completedRounds === 0;
  elements.summaryHint.hidden = completedRounds > 0;
  if (completedRounds > 0) {
    elements.openSummary.removeAttribute("aria-describedby");
  } else {
    elements.openSummary.setAttribute("aria-describedby", "summary-hint");
  }
  elements.greeting.textContent = session.username
    ? `Welcome back, ${session.username}. A voice, a song, a place somewhere out there.`
    : "A voice, a song, a place somewhere out there.";
  updateGameShare();
}

function updateGameShare() {
  const gameUrl = new URL("game.html", location.href).href;
  const rounds = Number(session.rounds || 0);
  const signalCount = `${rounds.toLocaleString()} ${rounds === 1 ? "signal" : "signals"}`;
  const message = `I scored ${points.toLocaleString()} points in ${signalCount} on RadioGuesser. Think you can beat me? ${gameUrl}`;
  elements.shareX.href = `https://twitter.com/intent/tweet?text=${encodeURIComponent(message)}`;
  elements.shareWhatsapp.href = `https://wa.me/?text=${encodeURIComponent(message)}`;
}

function continentForStation(station) {
  const countryCode = String(station.countrycode || "").toUpperCase();
  if (CONTINENT_BY_COUNTRY.has(countryCode)) return CONTINENT_BY_COUNTRY.get(countryCode);

  const latitude = Number(station.geo_lat);
  const longitude = Number(station.geo_long);
  if (latitude < -10 && longitude > 110) return "Oceania";
  if (longitude >= -83 && longitude <= -34 && latitude >= -56 && latitude <= 13) return "South America";
  if (longitude < -50 && latitude >= 7) return "North America";
  if (longitude >= -20 && longitude <= 52 && latitude >= -35 && latitude < 37) return "Africa";
  if (longitude >= -25 && longitude <= 60 && latitude >= 35 && latitude <= 72) return "Europe";
  if (longitude > 25 && latitude > -10 && latitude < 82) return "Asia";
  return "Other";
}

function openSessionSummary() {
  const history = session.history.length ? session.history : [];
  const groups = new Map();
  for (const result of history) {
    if (!result.continent || result.continent === "Other") continue;
    const group = groups.get(result.continent) || { distance: 0, rounds: 0 };
    group.distance += Number(result.distance);
    group.rounds += 1;
    groups.set(result.continent, group);
  }
  const rankings = [...groups.entries()]
    .map(([continent, group]) => ({ continent, rounds: group.rounds, average: group.distance / group.rounds }))
    .sort((first, second) => first.average - second.average);

  elements.summaryScore.textContent = points.toLocaleString();
  elements.summaryRounds.textContent = Number(session.rounds || 0).toLocaleString();
  elements.summaryBestStreak.textContent = Number(session.bestStreak || 0).toLocaleString();
  elements.summaryMost.textContent = rankings[0]
    ? `${rankings[0].continent} · ${Math.round(rankings[0].average).toLocaleString()} km avg.`
    : "Not enough signals yet";
  elements.summaryLeast.textContent = rankings.length
    ? rankings.length > 1
      ? `${rankings[rankings.length - 1].continent} · ${Math.round(rankings[rankings.length - 1].average).toLocaleString()} km avg.`
      : "Need another continent to compare"
    : "Not enough signals yet";
  elements.summaryEmpty.hidden = rankings.length > 1;
  elements.summaryEmpty.textContent = rankings.length === 1
    ? "Play a signal on another continent to compare accuracy."
    : "Find signals in more places to compare continent accuracy.";
  elements.continentBreakdown.replaceChildren();

  for (const item of rankings) {
    const row = document.createElement("li");
    const name = document.createElement("span");
    const distance = document.createElement("strong");
    const count = document.createElement("span");
    name.textContent = item.continent;
    distance.textContent = `${Math.round(item.average).toLocaleString()} km`;
    count.textContent = `${item.rounds} ${item.rounds === 1 ? "signal" : "signals"}`;
    row.append(name, distance, count);
    elements.continentBreakdown.append(row);
  }

  elements.summaryDialog.showModal();
}

function stopStationPhraseCycle() {
  if (phraseTimer) clearInterval(phraseTimer);
  phraseTimer = null;
}

function startStationPhraseCycle() {
  stopStationPhraseCycle();
  const setPhrase = () => {
    let phrase;
    do {
      phrase = STATION_PHRASES[Math.floor(Math.random() * STATION_PHRASES.length)];
    } while (phrase === previousStationPhrase);
    previousStationPhrase = phrase;
    elements.stationName.textContent = phrase;
  };
  setPhrase();
  phraseTimer = setInterval(setPhrase, 3200);
}

function validStation(station) {
  const lat = Number(station.geo_lat);
  const lng = Number(station.geo_long);
  const codec = String(station.codec || "").toLowerCase();
  const mimeType = codec === "mp3" ? "audio/mpeg" : codec.startsWith("aac") ? "audio/aac" : "";
  return station.name && station.url_resolved && station.url_resolved.startsWith("https://")
    && mimeType && elements.audio.canPlayType(mimeType)
    && !station.hls
    && Number.isFinite(lat) && Number.isFinite(lng)
    && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
    && (lat !== 0 || lng !== 0);
}

async function loadStations() {
  if (session.currentStation && validStation(session.currentStation)) {
    restoreSession();
    return;
  }
  session.currentStation = null;
  session.currentGuess = null;
  session.currentResult = null;
  saveSession();

  elements.status.textContent = "TUNING IN";
  elements.stationName.textContent = "Searching the airwaves";
  elements.stationMeta.textContent = "Finding a live signal from somewhere in the world.";
  elements.playerTitle.textContent = "Connecting to the airwaves";
  elements.playerSubtitle.textContent = "One moment, please";

  const query = new URLSearchParams({
    has_geo_info: "true",
    hidebroken: "true",
    hls: "false",
    lastcheckok: "true",
    limit: String(ROUND_POOL_SIZE),
    order: "random"
  });
  const response = await fetch(`${API_URL}?${query}`);
  if (!response.ok) throw new Error(`Radio directory returned ${response.status}.`);
  const data = await response.json();
  const eligible = data.filter(validStation);
  stations = createBalancedStationPool(eligible);
  if (stations.length === 0) throw new Error("No playable, geolocated stations were returned. Please try again.");
  await startNextSignal();
}

function shuffle(items) {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled;
}

function createBalancedStationPool(stationList) {
  const continents = new Map();
  for (const station of stationList) {
    const continent = continentForStation(station);
    if (continent === "Other") continue;
    const country = station.countrycode || station.country || station.stationuuid || station.name;
    if (!continents.has(continent)) continents.set(continent, new Map());
    const countries = continents.get(continent);
    if (!countries.has(country)) countries.set(country, []);
    countries.get(country).push(station);
  }

  const countryQueues = shuffle([...continents.values()]).map((countries) =>
    shuffle([...countries.values()]).map((countryStations) =>
      countryStations[Math.floor(Math.random() * countryStations.length)]
    )
  );
  const selected = [];
  while (selected.length < MAX_STATIONS && countryQueues.some((queue) => queue.length > 0)) {
    for (const queue of countryQueues) {
      if (selected.length === MAX_STATIONS) break;
      const station = queue.pop();
      if (station) selected.push(station);
    }
  }
  return shuffle(selected);
}

function setBusy(isBusy) {
  busy = isBusy;
  elements.skip.disabled = isBusy;
  elements.next.disabled = isBusy;
  if (!isBusy && currentStation) elements.play.disabled = false;
  if (isBusy) elements.play.disabled = true;
}

function stationLocation(station) {
  return [station.state, station.country].filter(Boolean).join(", ");
}

async function startNextSignal() {
  if (busy) return;
  stopStationPhraseCycle();
  setBusy(true);
  try {
    if (stations.length === 0) stations = shuffle(await fetchMoreStations());

    elements.audio.pause();
    elements.audio.removeAttribute("src");
    elements.audio.load();
    elements.play.classList.remove("is-playing");
    elements.play.setAttribute("aria-label", "Play live radio");
    elements.error.hidden = true;
    elements.result.hidden = true;
    elements.guess.hidden = false;
    elements.guess.disabled = true;
    elements.mapHint.textContent = "CLICK THE MAP TO PLACE YOUR GUESS";
    elements.status.textContent = "NEW SIGNAL";
    elements.status.parentElement.classList.remove("is-offline");
    elements.stationOverline.textContent = "LIVE FROM SOMEWHERE";
    elements.playerTitle.textContent = "Press play when you’re ready";
    elements.playerSubtitle.textContent = "The radio stays with you while you guess";
    elements.skip.textContent = "SKIP STATION →";
    stationLayer.clearLayers();
    guessPosition = null;
    hasGuessed = false;
    currentStation = stations.pop();
    session.currentStation = {
      name: currentStation.name,
      url_resolved: currentStation.url_resolved,
      geo_lat: currentStation.geo_lat,
      geo_long: currentStation.geo_long,
      country: currentStation.country,
      countrycode: currentStation.countrycode,
      state: currentStation.state,
      language: currentStation.language,
      tags: currentStation.tags,
      codec: currentStation.codec,
      hls: currentStation.hls
    };
    session.currentGuess = null;
    session.currentResult = null;
    saveSession();
    round = Number(session.rounds || 0) + 1;
    elements.round.textContent = `SIGNAL ${String(round).padStart(2, "0")}`;
    elements.stationMeta.textContent = "Listen for a moment, then trust your instincts.";
    startStationPhraseCycle();
    elements.audio.src = currentStation.url_resolved;
    elements.audio.load();
    map.setView([22, 8], 2);
  } catch (error) {
    currentStation = null;
    elements.status.textContent = "DIRECTORY UNAVAILABLE";
    elements.status.parentElement.classList.add("is-offline");
    elements.stationName.textContent = "Couldn’t find a signal";
    elements.stationMeta.textContent = error.message;
    elements.playerTitle.textContent = "The radio directory is unreachable";
    elements.playerSubtitle.textContent = "Check your connection and try again";
    elements.play.disabled = true;
    elements.skip.textContent = "TRY AGAIN →";
    console.error("Could not load a new radio station:", error);
  } finally {
    setBusy(false);
    if (!currentStation) elements.play.disabled = true;
  }
}

async function fetchMoreStations() {
  const query = new URLSearchParams({
    has_geo_info: "true",
    hidebroken: "true",
    hls: "false",
    lastcheckok: "true",
    limit: String(ROUND_POOL_SIZE),
    order: "random"
  });
  const response = await fetch(`${API_URL}?${query}`);
  if (!response.ok) throw new Error(`Radio directory returned ${response.status}.`);
  const data = (await response.json()).filter(validStation);
  const balanced = createBalancedStationPool(data);
  if (balanced.length === 0) throw new Error("No new stations are available right now.");
  return balanced;
}

function placeGuess(event) {
  if (!currentStation || hasGuessed || busy) return;
  guessPosition = event.latlng;
  addGuessMarker();
  session.currentGuess = { lat: guessPosition.lat, lng: guessPosition.lng };
  saveSession();
  elements.guess.disabled = false;
  elements.mapHint.textContent = `${guessPosition.lat.toFixed(2)}°, ${guessPosition.lng.toFixed(2)}° · YOUR GUESS`;
}

function distanceInKm(first, second) {
  const radians = (degrees) => degrees * Math.PI / 180;
  const latDelta = radians(second.lat - first.lat);
  const lngDelta = radians(second.lng - first.lng);
  const a = Math.sin(latDelta / 2) ** 2
    + Math.cos(radians(first.lat)) * Math.cos(radians(second.lat)) * Math.sin(lngDelta / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function scoreFor(distance) {
  return distance <= 25 ? 5000 : Math.round(5000 * Math.exp(-(distance - 25) / 2000));
}

function playResultCue(score) {
  const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextConstructor) return;

  try {
    if (!resultAudioContext) resultAudioContext = new AudioContextConstructor();
    const context = resultAudioContext;
    const triumphant = score >= CELEBRATION_SCORE_THRESHOLD;
    const notes = triumphant
      ? [523.25, 659.25, 783.99, 1046.5]
      : [392, 329.63];
    const duration = triumphant ? 0.28 : 0.38;
    const playNotes = () => {
      const start = context.currentTime + 0.025;
      notes.forEach((frequency, index) => {
        const oscillator = context.createOscillator();
        const envelope = context.createGain();
        const noteStart = start + index * (triumphant ? 0.11 : 0.17);
        oscillator.type = triumphant ? "sine" : "triangle";
        oscillator.frequency.setValueAtTime(frequency, noteStart);
        envelope.gain.setValueAtTime(0.0001, noteStart);
        envelope.gain.exponentialRampToValueAtTime(triumphant ? 0.12 : 0.065, noteStart + 0.025);
        envelope.gain.exponentialRampToValueAtTime(0.0001, noteStart + duration);
        oscillator.connect(envelope);
        envelope.connect(context.destination);
        oscillator.start(noteStart);
        oscillator.stop(noteStart + duration);
      });
    };

    if (context.state === "suspended") {
      context.resume().then(playNotes).catch((error) => console.error("Could not resume result sound:", error));
    } else {
      playNotes();
    }
  } catch (error) {
    console.error("Could not play result sound:", error);
  }
}

function submitGuess() {
  if (!currentStation || !guessPosition || hasGuessed || busy) return;
  hasGuessed = true;
  const answer = { lat: Number(currentStation.geo_lat), lng: Number(currentStation.geo_long) };
  const distance = distanceInKm(guessPosition, answer);
  const score = scoreFor(distance);
  elements.audio.pause();
  playResultCue(score);
  points += score;
  session.score = points;
  session.rounds = Number(session.rounds || 0) + 1;
  session.streak = distance <= 250 ? Number(session.streak || 0) + 1 : 0;
  session.bestStreak = Math.max(Number(session.bestStreak || 0), session.streak);
  session.history.push({ continent: continentForStation(currentStation), distance, score });
  session.currentResult = { distance, score };
  saveSession();
  updateSessionHud();
  showResult(distance, score);
}

function showResult(distance, score, shouldFocus = true) {
  stopStationPhraseCycle();
  const answer = { lat: Number(currentStation.geo_lat), lng: Number(currentStation.geo_long) };
  elements.guess.hidden = true;
  elements.mapHint.textContent = "THE SIGNAL CAME FROM HERE";
  elements.status.textContent = "SIGNAL FOUND";
  elements.stationOverline.textContent = "YOU FOUND THE SOURCE";
  elements.resultTitle.textContent = distance < 25 ? "Right on the signal!" : distance < 250 ? "A lovely close guess." : "A good little adventure.";
  elements.resultDistance.textContent = `${Math.round(distance).toLocaleString()} km away`;
  elements.resultPoints.textContent = `+${score.toLocaleString()}`;
  elements.resultLocation.textContent = `${currentStation.name}${stationLocation(currentStation) ? ` · ${stationLocation(currentStation)}` : ""}`;
  elements.stationName.textContent = currentStation.name;
  elements.stationMeta.textContent = [stationLocation(currentStation), currentStation.language, currentStation.tags]
    .filter(Boolean)
    .map((item) => Array.isArray(item) ? item.slice(0, 2).join(" · ") : item)
    .join(" · ") || "A live station, somewhere on Earth";
  elements.result.hidden = false;

  L.marker(answer, {
    icon: L.divIcon({ className: "", html: '<svg class="map-pin-svg answer-pin" viewBox="0 0 32 40" aria-hidden="true"><path d="M16 1.5C8.5 1.5 2.5 7.5 2.5 15c0 10 13.5 23 13.5 23S29.5 25 29.5 15c0-7.5-6-13.5-13.5-13.5Z"/><circle cx="16" cy="15" r="4.3"/></svg>', iconSize: [32, 40], iconAnchor: [16, 38] })
  }).addTo(stationLayer);
  L.polyline([guessPosition, answer], { color: "#e78755", weight: 2, dashArray: "5 6", opacity: .8 }).addTo(stationLayer);
  const bounds = L.latLngBounds([guessPosition, answer]);
  map.fitBounds(bounds, { padding: [75, 75], maxZoom: 5, animate: true });
  if (shouldFocus) elements.next.focus({ preventScroll: true });
}

function restoreSession() {
  currentStation = session.currentStation;
  round = Number(session.rounds || 0) + (session.currentResult ? 0 : 1);
  hasGuessed = Boolean(session.currentResult);
  elements.round.textContent = `SIGNAL ${String(round || 1).padStart(2, "0")}`;
  elements.status.textContent = session.currentResult ? "SIGNAL FOUND" : "RESUMED SIGNAL";
  elements.stationOverline.textContent = session.currentResult ? "YOU FOUND THE SOURCE" : "LIVE FROM SOMEWHERE";
  elements.stationMeta.textContent = "Listen for a moment, then trust your instincts.";
  elements.playerTitle.textContent = "Press play when you’re ready";
  elements.playerSubtitle.textContent = "Your session was saved on this device";
  elements.audio.src = currentStation.url_resolved;
  elements.audio.load();
  elements.play.disabled = false;
  elements.skip.disabled = false;
  elements.result.hidden = true;
  elements.guess.hidden = false;
  map.setView([22, 8], 2);

  if (session.currentGuess) {
    guessPosition = L.latLng(session.currentGuess.lat, session.currentGuess.lng);
    addGuessMarker();
    elements.guess.disabled = false;
    elements.mapHint.textContent = `${guessPosition.lat.toFixed(2)}°, ${guessPosition.lng.toFixed(2)}° · YOUR GUESS`;
  }

  if (session.currentResult) {
    showResult(session.currentResult.distance, session.currentResult.score, false);
  } else {
    startStationPhraseCycle();
  }
}

function addGuessMarker() {
  if (guessMarker) stationLayer.removeLayer(guessMarker);
  guessMarker = L.marker(guessPosition, {
    icon: L.divIcon({ className: "", html: '<svg class="map-pin-svg guess-pin" viewBox="0 0 32 40" aria-hidden="true"><path d="M16 1.5C8.5 1.5 2.5 7.5 2.5 15c0 10 13.5 23 13.5 23S29.5 25 29.5 15c0-7.5-6-13.5-13.5-13.5Z"/><circle cx="16" cy="15" r="4.3"/></svg>', iconSize: [32, 40], iconAnchor: [16, 38] })
  }).addTo(stationLayer);
}

async function playOrPause() {
  if (!currentStation || busy) return;
  if (!elements.audio.paused) {
    elements.audio.pause();
    return;
  }
  try {
    await elements.audio.play();
    elements.error.hidden = true;
  } catch (error) {
    elements.error.textContent = "This station couldn’t be played in your browser. Try a new signal.";
    elements.error.hidden = false;
    console.error("Radio playback failed:", error);
  }
}

function onAudioError() {
  if (!elements.audio.src || !currentStation) return;
  elements.error.textContent = "This station couldn’t be played in your browser. Try a new signal.";
  elements.error.hidden = false;
  elements.status.textContent = "SIGNAL UNAVAILABLE";
  elements.status.parentElement.classList.add("is-offline");
}

elements.play.addEventListener("click", playOrPause);
elements.skip.addEventListener("click", startNextSignal);
elements.next.addEventListener("click", startNextSignal);
elements.guess.addEventListener("click", submitGuess);
elements.openSummary.addEventListener("click", openSessionSummary);
elements.closeSummary.addEventListener("click", () => elements.summaryDialog.close());
map.on("click", placeGuess);
elements.audio.addEventListener("playing", () => {
  elements.play.classList.add("is-playing");
  elements.play.setAttribute("aria-label", "Pause live radio");
  elements.playerTitle.textContent = "You’re listening live";
  elements.playerSubtitle.textContent = "Take your time. The world can wait.";
  elements.status.textContent = "ON AIR";
});
elements.audio.addEventListener("pause", () => {
  elements.play.classList.remove("is-playing");
  elements.play.setAttribute("aria-label", "Play live radio");
});
elements.audio.addEventListener("error", onAudioError);

updateSessionHud();
loadStations().catch((error) => {
  currentStation = null;
  elements.status.textContent = "DIRECTORY UNAVAILABLE";
  elements.status.parentElement.classList.add("is-offline");
  elements.stationName.textContent = "Couldn’t find a signal";
  elements.stationMeta.textContent = error.message;
  elements.playerTitle.textContent = "The radio directory is unreachable";
  elements.playerSubtitle.textContent = "Check your connection and try again";
  elements.play.disabled = true;
  elements.skip.textContent = "TRY AGAIN →";
  elements.skip.disabled = false;
  console.error("Could not load radio stations:", error);
});
if (location.hash === "#summary" && Number(session.rounds || 0) > 0) openSessionSummary();
