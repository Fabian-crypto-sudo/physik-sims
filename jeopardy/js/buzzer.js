import { TEAM_PALETTE } from './state.js';

const $ = (id) => document.getElementById(id);

const els = {
  shell: $('buzzer-shell'),
  wakelockPill: $('wakelock-pill'),
  testSoundBtn: $('test-sound-btn'),
  soundBtn: $('buzzer-sound-btn'),
  soundLabel: $('buzzer-sound-label'),
  lockBtn: $('lock-setup-btn'),
  lockLabel: $('lock-setup-label'),
  teamSelector: $('team-selector'),
  teamNameInput: $('team-name-input'),
  cooldownSelect: $('cooldown-select'),
  buzzerBtn: $('giant-buzzer-btn'),
  teamBadge: $('buzzer-team-badge'),
  mainLabel: $('buzzer-main-label'),
  subLabel: $('buzzer-sub-label'),
  timeLabel: $('buzzer-time-label'),
  cooldownTrack: $('cooldown-track'),
  cooldownFill: $('cooldown-fill'),
  manualResetBar: $('manual-reset-bar'),
  manualResetBtn: $('manual-reset-btn'),
};

// Distinct per-team Web Audio profiles so the room hears WHICH group buzzed
const BUZZER_PROFILES = [
  { freq1: 440, freq2: 587.33, wave: 'sawtooth' }, // Team 1: Brass Horn A4->D5
  { freq1: 659.25, freq2: 880, wave: 'triangle' }, // Team 2: Bright Bell E5->A5
  { freq1: 329.63, freq2: 493.88, wave: 'square' }, // Team 3: Deep Synth E4->B4
  { freq1: 523.25, freq2: 783.99, wave: 'triangle' }, // Team 4: High Chime C5->G5
  { freq1: 392.0, freq2: 523.25, wave: 'sawtooth' }, // Team 5: G4->C5
  { freq1: 587.33, freq2: 987.77, wave: 'sine' }, // Team 6: D5->B5
  { freq1: 293.66, freq2: 440.0, wave: 'square' }, // Team 7: D4->A4
  { freq1: 740.0, freq2: 1108.73, wave: 'triangle' }, // Team 8: F#5->C#6
];

let audioCtx = null;
let soundEnabled = true;
let selectedIndex = 0; // 0..7
let customNames = Array.from({ length: 8 }, (_, i) => `Tischgruppe ${i + 1}`);
let cooldownMs = 4000;
let lockedSetup = false;
let isBuzzed = false;
let cooldownTimerId = null;
let cooldownRafId = null;
let wakeLock = null;

function ensureAudio() {
  if (!soundEnabled) return null;
  const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTeamBuzzerSound(teamIdx) {
  const ctx = ensureAudio();
  if (!ctx) return;
  const profile = BUZZER_PROFILES[teamIdx % BUZZER_PROFILES.length];
  const now = ctx.currentTime;

  const playNote = (freq, start, dur) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = profile.wave;
    osc.frequency.setValueAtTime(freq, now + start);
    gain.gain.setValueAtTime(0.001, now + start);
    gain.gain.exponentialRampToValueAtTime(0.18, now + start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + start + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + start);
    osc.stop(now + start + dur + 0.02);
  };

  playNote(profile.freq1, 0, 0.14);
  playNote(profile.freq2, 0.1, 0.34);
}

async function requestWakeLock() {
  if (!('wakeLock' in navigator)) {
    els.wakelockPill.textContent = 'Auto-Sperre: iPad-Einstellung';
    return;
  }
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    els.wakelockPill.textContent = 'Bildschirm bleibt wach';
    els.wakelockPill.classList.remove('pill-muted');
    els.wakelockPill.classList.add('pill-active');
    wakeLock.addEventListener('release', () => {
      els.wakelockPill.textContent = 'Wach-Modus pausiert';
      els.wakelockPill.classList.remove('pill-active');
      els.wakelockPill.classList.add('pill-muted');
    });
  } catch {
    els.wakelockPill.textContent = 'Bildschirm: Normal';
  }
}

function formatTimestamp(date) {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  const ms = String(date.getMilliseconds()).padStart(3, '0');
  return `${hh}:${mm}:${ss}.${ms}`;
}

function applyTeamTheme() {
  const color = TEAM_PALETTE[selectedIndex % TEAM_PALETTE.length];
  const name = customNames[selectedIndex] || `Tischgruppe ${selectedIndex + 1}`;
  document.documentElement.style.setProperty('--team-color', color);
  els.teamBadge.textContent = name;
  els.teamNameInput.value = name;
  renderTeamSelector();
}

function renderTeamSelector() {
  els.teamSelector.replaceChildren();
  for (let i = 0; i < 8; i++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'team-pick-btn';
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', String(i === selectedIndex));
    btn.style.setProperty('--pick-color', TEAM_PALETTE[i]);

    const dot = document.createElement('span');
    dot.className = 'pick-dot';
    dot.setAttribute('aria-hidden', 'true');
    const txt = document.createElement('span');
    txt.textContent = String(i + 1);
    btn.append(dot, txt);

    btn.addEventListener('click', () => {
      selectedIndex = i;
      applyTeamTheme();
    });
    els.teamSelector.appendChild(btn);
  }
}

function resetBuzzer() {
  if (cooldownTimerId !== null) {
    window.clearTimeout(cooldownTimerId);
    cooldownTimerId = null;
  }
  if (cooldownRafId !== null) {
    window.cancelAnimationFrame(cooldownRafId);
    cooldownRafId = null;
  }
  isBuzzed = false;
  els.shell.classList.remove('is-flashing');
  els.buzzerBtn.classList.remove('is-buzzed');
  els.buzzerBtn.disabled = false;
  els.mainLabel.textContent = 'BUZZER';
  els.subLabel.textContent = 'Antippen zum Melden';
  els.timeLabel.hidden = true;
  els.cooldownTrack.hidden = true;
  els.manualResetBar.hidden = true;
}

function triggerBuzz() {
  if (isBuzzed) return;
  isBuzzed = true;

  requestWakeLock();
  playTeamBuzzerSound(selectedIndex);

  const now = new Date();
  els.shell.classList.add('is-flashing');
  window.setTimeout(() => els.shell.classList.remove('is-flashing'), 180);

  els.buzzerBtn.classList.add('is-buzzed');
  els.buzzerBtn.disabled = true;
  els.mainLabel.textContent = 'GEBUZZERT!';
  els.timeLabel.textContent = formatTimestamp(now);
  els.timeLabel.hidden = false;

  if (cooldownMs > 0) {
    els.subLabel.textContent = `Gesperrt für ${Math.round(cooldownMs / 1000)} Sekunden…`;
    els.cooldownTrack.hidden = false;
    els.manualResetBar.hidden = false;

    const start = performance.now();
    const tick = (t) => {
      if (!isBuzzed) return;
      const frac = Math.max(0, 1 - (t - start) / cooldownMs);
      els.cooldownFill.style.transform = `scaleX(${frac})`;
      if (frac > 0) {
        cooldownRafId = window.requestAnimationFrame(tick);
      }
    };
    cooldownRafId = window.requestAnimationFrame(tick);
    cooldownTimerId = window.setTimeout(resetBuzzer, cooldownMs);
  } else {
    els.subLabel.textContent = 'Warten auf Freigabe';
    els.cooldownTrack.hidden = true;
    els.manualResetBar.hidden = false;
  }
}

function initFromParams() {
  const params = new URLSearchParams(window.location.search);
  const teamParam = Number(params.get('team'));
  if (Number.isFinite(teamParam) && teamParam >= 1 && teamParam <= 8) {
    selectedIndex = Math.trunc(teamParam) - 1;
  }
  const nameParam = params.get('name');
  if (nameParam && nameParam.trim()) {
    customNames[selectedIndex] = nameParam.trim().slice(0, 28);
  }
}

function wireEvents() {
  // Trigger on pointerdown for zero-latency touch response
  els.buzzerBtn.addEventListener('pointerdown', (e) => {
    if (e.button && e.button !== 0) return;
    e.preventDefault();
    triggerBuzz();
  });

  // Also support Enter/Space for keyboard accessibility
  els.buzzerBtn.addEventListener('keydown', (e) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      triggerBuzz();
    }
  });

  els.manualResetBtn.addEventListener('click', resetBuzzer);

  els.testSoundBtn.addEventListener('click', () => {
    requestWakeLock();
    playTeamBuzzerSound(selectedIndex);
  });

  els.soundBtn.addEventListener('click', () => {
    soundEnabled = !soundEnabled;
    els.soundBtn.setAttribute('aria-pressed', String(soundEnabled));
    els.soundLabel.textContent = soundEnabled ? 'Ton: An' : 'Ton: Aus';
  });

  els.lockBtn.addEventListener('click', () => {
    lockedSetup = !lockedSetup;
    els.shell.classList.toggle('is-locked', lockedSetup);
    els.lockBtn.setAttribute('aria-pressed', String(lockedSetup));
    els.lockLabel.textContent = lockedSetup ? 'Setup entsperren' : 'Setup sperren';
    requestWakeLock();
  });

  els.teamNameInput.addEventListener('input', () => {
    const val = els.teamNameInput.value;
    customNames[selectedIndex] = val;
    els.teamBadge.textContent = val.trim() || `Tischgruppe ${selectedIndex + 1}`;
  });

  els.cooldownSelect.addEventListener('change', () => {
    cooldownMs = Math.max(0, Math.trunc(Number(els.cooldownSelect.value) || 0));
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && wakeLock !== null) {
      requestWakeLock();
    }
  });
}

initFromParams();
applyTeamTheme();
wireEvents();
