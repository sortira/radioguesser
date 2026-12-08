const PROFILE_KEY = "radioguesser.profile";
const SESSION_KEY = "radioguesser.session";

const nameInput = document.querySelector("#player-name");
const profileStatus = document.querySelector("#profile-status");
const startButton = document.querySelector("#start-session");
const resumeButton = document.querySelector("#resume-session");
const sessionPreview = document.querySelector("#session-preview");
const summaryLink = document.querySelector("#home-summary");

function readJSON(key) {
  const saved = localStorage.getItem(key);
  return saved ? JSON.parse(saved) : null;
}

function saveName() {
  const username = nameInput.value.trim().slice(0, 24);
  const profile = { username };
  localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));

  const session = readJSON(SESSION_KEY);
  if (session) {
    session.username = username;
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  }

  profileStatus.textContent = username ? `Saved on this device. Welcome, ${username}.` : "Name cleared. Your session is still saved on this device.";
  updateHome();
}

function updateHome() {
  const profile = readJSON(PROFILE_KEY) || { username: "" };
  const session = readJSON(SESSION_KEY);
  nameInput.value = profile.username || "";

  if (session) {
    sessionPreview.hidden = false;
    resumeButton.hidden = false;
    summaryLink.hidden = Number(session.rounds || 0) === 0;
    document.querySelector("#home-score").textContent = Number(session.score || 0).toLocaleString();
    document.querySelector("#home-rounds").textContent = Number(session.rounds || 0).toLocaleString();
    document.querySelector("#home-streak").textContent = Number(session.streak || 0).toLocaleString();
    document.querySelector("#home-greeting").textContent = profile.username
      ? `Good to have you back, ${profile.username}.`
      : "Your next signal is waiting.";
    document.querySelector("#resume-label").textContent = session.rounds ? "RESUME YOUR SESSION" : "CONTINUE YOUR SESSION";
    document.querySelector("#session-note").textContent = `Your session is saved on this device. Best close-guess streak: ${Number(session.bestStreak || 0)}.`;
  } else {
    sessionPreview.hidden = true;
    resumeButton.hidden = true;
    summaryLink.hidden = true;
    document.querySelector("#home-greeting").textContent = profile.username
      ? `Ready when you are, ${profile.username}.`
      : "Your next signal is waiting.";
    document.querySelector("#session-note").textContent = "Your score and close-guess streak are saved on this device. A streak counts consecutive guesses within 250 km.";
  }
}

function shareUrl(message) {
  return `https://twitter.com/intent/tweet?text=${encodeURIComponent(message)}`;
}

function setHomeShares() {
  const homeUrl = new URL("./", location.href).href;
  const message = `I found RadioGuesser, a small game about live radio from around the world. Give it a try: ${homeUrl}`;
  document.querySelector("#home-share-x").href = shareUrl(message);
  document.querySelector("#home-share-whatsapp").href = `https://wa.me/?text=${encodeURIComponent(message)}`;
}

document.querySelector("#save-name").addEventListener("click", saveName);
nameInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    saveName();
  }
});

startButton.addEventListener("click", () => {
  const existingSession = readJSON(SESSION_KEY);
  if (existingSession && (existingSession.rounds > 0 || existingSession.currentStation)
    && !window.confirm("Start a new session? Your current session will be replaced.")) return;

  const profile = readJSON(PROFILE_KEY) || { username: nameInput.value.trim().slice(0, 24) };
  const username = nameInput.value.trim().slice(0, 24);
  profile.username = username;
  localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  localStorage.setItem(SESSION_KEY, JSON.stringify({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    username,
    score: 0,
    rounds: 0,
    streak: 0,
    bestStreak: 0,
    currentStation: null,
    currentGuess: null,
    currentResult: null,
    startedAt: Date.now()
  }));
  location.href = "game.html";
});

resumeButton.addEventListener("click", () => {
  saveName();
  location.href = "game.html";
});

setHomeShares();
updateHome();
