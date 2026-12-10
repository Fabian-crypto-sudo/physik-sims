import { MARKER_COUNT } from './aruco-dict.js';
import { ArucoDetector } from './aruco-detector.js';
import { ANSWERS, ScanDebouncer, SessionHistory } from './debouncer.js';
import {
  buildExportFilename,
  collectExportEntries,
  formatResultsCsv,
  formatResultsText,
} from './export-results.js';
import { populatePrintSheets, renderPrintCardHtml } from './print-sheet.js';
import { createClassroomDemoScene, grayToRgba, makePrng, runSelfTestSuite } from './demo-scene.js';

const detector = new ArucoDetector();
const debouncer = new ScanDebouncer({ stabilityFrames: 3, staleMs: 900 });
const sessionHistory = new SessionHistory();

// DOM references
const protocolBanner = document.getElementById('protocol-banner');
const questionBadge = document.getElementById('question-badge');
const offlineBadge = document.getElementById('offline-badge');
const openSessionBtn = document.getElementById('open-session-btn');
const soundToggleBtn = document.getElementById('sound-toggle-btn');
const openPrintBtn = document.getElementById('open-print-btn');
const openDemoBtn = document.getElementById('open-demo-btn');

const stageContainer = document.getElementById('stage-container');
const videoEl = document.getElementById('camera-video');
const demoCanvas = document.getElementById('demo-canvas');
const overlayCanvas = document.getElementById('overlay-canvas');
const overlayCtx = overlayCanvas.getContext('2d');
const cameraPrompt = document.getElementById('camera-prompt');
const startCameraBtn = document.getElementById('start-camera-btn');
const startDemoInlineBtn = document.getElementById('start-demo-inline-btn');
const cameraErrorMsg = document.getElementById('camera-error-msg');
const liveDot = document.getElementById('live-dot');
const scanCounterText = document.getElementById('scan-counter-text');

const cameraControlsBar = document.getElementById('camera-controls-bar');
const cameraStopBtn = document.getElementById('camera-stop-btn');
const demoControlsBar = document.getElementById('demo-controls-bar');
const demoRotateBtn = document.getElementById('demo-rotate-btn');
const demoShuffleBtn = document.getElementById('demo-shuffle-btn');
const demoStopBtn = document.getElementById('demo-stop-btn');

const cardGrid = document.getElementById('card-grid');
const deckCount = document.getElementById('deck-count');
const evalBtn = document.getElementById('eval-btn');
const nextQuestionBtn = document.getElementById('next-question-btn');
const sessionHistoryBox = document.getElementById('session-history-box');
const sessionList = document.getElementById('session-list');
const exportTxtBtn = document.getElementById('export-txt-btn');
const exportCsvBtn = document.getElementById('export-csv-btn');
const clearResultsBtn = document.getElementById('clear-results-btn');

const evalDialog = document.getElementById('eval-dialog');
const evalTitle = document.getElementById('eval-title');
const evalSubtitle = document.getElementById('eval-subtitle');
const hitRateBanner = document.getElementById('hit-rate-banner');
const chartContainer = document.getElementById('chart-container');
const evalDeleteBtn = document.getElementById('eval-delete-btn');
const evalExportBtn = document.getElementById('eval-export-btn');
const evalContinueBtn = document.getElementById('eval-continue-btn');
const evalNextBtn = document.getElementById('eval-next-btn');

const sessionDialog = document.getElementById('session-dialog');
const addQuestionBtn = document.getElementById('add-question-btn');
const fillFiveBtn = document.getElementById('fill-five-btn');
const sessionResetAllBtn = document.getElementById('session-reset-all-btn');
const sessionQuestionsList = document.getElementById('session-questions-list');
const sessionExportTxtBtn = document.getElementById('session-export-txt-btn');
const sessionExportCsvBtn = document.getElementById('session-export-csv-btn');

const printDialog = document.getElementById('print-dialog');
const printRangeSelect = document.getElementById('print-range-select');
const printSummary = document.getElementById('print-summary');
const printPreviewCard = document.getElementById('print-preview-card');
const triggerPrintBtn = document.getElementById('trigger-print-btn');
const printRoot = document.getElementById('print-root');

const demoDialog = document.getElementById('demo-dialog');
const launchDemoBtn = document.getElementById('launch-demo-btn');
const runSelftestBtn = document.getElementById('run-selftest-btn');
const selftestResults = document.getElementById('selftest-results');

// Offscreen processing canvas for video frames (pure RAM, never stored)
const procCanvas = document.createElement('canvas');
const procCtx = procCanvas.getContext('2d', { willReadFrequently: true });

// Runtime state
let mediaStream = null;
let scanningLoopId = null;
let mode = 'idle'; // 'idle' | 'camera' | 'demo'
let soundEnabled = true;
let audioCtx = null;
let lastDetections = [];
let lastSrcW = 1280;
let lastSrcH = 720;

// Demo state
let demoState = null;
let demoSeed = 42;
let lastDemoProcessMs = 0;

// Evaluation modal state
let evalCorrectAnswer = null;
let evalViewedHistoryEntry = null;

// 2-tap safety confirm timers
const confirmTimers = new WeakMap();

function escapeHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatQuestionLabel(q) {
  return q.title ? `F${q.number}: ${q.title}` : `Frage ${q.number}`;
}

function updateQuestionBadge() {
  const q = sessionHistory.getCurrentQuestion();
  questionBadge.textContent = formatQuestionLabel(q);
}

function disarmTwoTap(btn, defaultLabel) {
  const prev = confirmTimers.get(btn);
  if (prev) {
    clearTimeout(prev);
    confirmTimers.delete(btn);
  }
  btn.classList.remove('is-confirming');
  btn.textContent = defaultLabel;
}

function handleTwoTap(btn, defaultLabel, confirmLabel, onConfirm) {
  if (btn.classList.contains('is-confirming')) {
    disarmTwoTap(btn, defaultLabel);
    onConfirm();
    return;
  }
  btn.classList.add('is-confirming');
  btn.textContent = confirmLabel;
  const tid = setTimeout(() => {
    disarmTwoTap(btn, defaultLabel);
  }, 4000);
  confirmTimers.set(btn, tid);
}

// --- Protocol & Offline SW Setup ---
function checkProtocolSafety() {
  const isLocalHost = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  const blocked = location.protocol === 'file:' || (!window.isSecureContext && !isLocalHost);
  protocolBanner.hidden = !blocked;
}

function registerOfflineWorker() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  navigator.serviceWorker
    .register('./sw.js', { scope: './' })
    .then(() => navigator.serviceWorker.ready)
    .then(() => {
      offlineBadge.textContent = 'Offline bereit';
      offlineBadge.classList.remove('pill-muted');
      offlineBadge.classList.add('pill-offline');
    })
    .catch(() => {
      // Keep neutral badge if registration is unavailable
    });
}

// --- Synthesized Web Audio Blip (zero external audio files) ---
function unlockAudio() {
  if (!soundEnabled) return;
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return;
  if (!audioCtx) {
    audioCtx = new Ctor();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
}

function playScanTone(isUpdate = false) {
  if (!soundEnabled || !audioCtx || audioCtx.state !== 'running') return;
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(isUpdate ? 660 : 880, now);
  osc.frequency.exponentialRampToValueAtTime(isUpdate ? 880 : 1175, now + 0.065);

  gain.gain.setValueAtTime(0.001, now);
  gain.gain.exponentialRampToValueAtTime(0.08, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);

  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start(now);
  osc.stop(now + 0.095);
}

// --- Card Grid UI ---
const tileElements = [];

function initCardGrid() {
  const frag = document.createDocumentFragment();
  for (let id = 1; id <= MARKER_COUNT; id++) {
    const el = document.createElement('div');
    el.className = 'card-tile';
    el.textContent = String(id);
    el.setAttribute('aria-label', `Karte ${id}: nicht erfasst`);
    tileElements.push(el);
    frag.appendChild(el);
  }
  cardGrid.appendChild(frag);
}

function refreshScanUi(events = []) {
  const stats = debouncer.getStats();
  const flashIds = new Set(events.map((e) => e.id));
  const now = Date.now();

  scanCounterText.innerHTML = `Erkannt: <strong>${stats.total}</strong> Karten`;
  deckCount.textContent = `${stats.total} / ${MARKER_COUNT}`;
  startCameraBtn.textContent =
    stats.total > 0 ? `Weiter scannen (${stats.total} erfasst)` : 'Kamera starten';

  for (let id = 1; id <= MARKER_COUNT; id++) {
    const el = tileElements[id - 1];
    const st = debouncer.getCardState(id);
    const isScanned = st.confirmed !== null;
    const isPending = !isScanned && st.streak > 0 && now - st.lastSeenMs <= debouncer.staleMs;

    el.classList.toggle('is-scanned', isScanned);
    el.classList.toggle('is-pending', isPending);
    el.classList.toggle('is-flash', flashIds.has(id));
    el.setAttribute(
      'aria-label',
      isScanned ? `Karte ${id}: erfasst` : `Karte ${id}: nicht erfasst`
    );
  }

  updateExportButtonsState();
}

// --- Retina Overlay Drawing (exact object-fit: cover projection) ---
function drawOverlay(detections, srcW, srcH) {
  const rect = stageContainer.getBoundingClientRect();
  const viewW = rect.width;
  const viewH = rect.height;
  if (viewW <= 0 || viewH <= 0) return;

  const dpr = window.devicePixelRatio || 1;
  const targetW = Math.round(viewW * dpr);
  const targetH = Math.round(viewH * dpr);
  if (overlayCanvas.width !== targetW || overlayCanvas.height !== targetH) {
    overlayCanvas.width = targetW;
    overlayCanvas.height = targetH;
  }

  overlayCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  overlayCtx.clearRect(0, 0, viewW, viewH);

  if (!detections || detections.length === 0 || srcW <= 0 || srcH <= 0) return;

  const scale = Math.max(viewW / srcW, viewH / srcH);
  const offsetX = (viewW - srcW * scale) * 0.5;
  const offsetY = (viewH - srcH * scale) * 0.5;

  const mapPt = (p) => ({
    x: p.x * scale + offsetX,
    y: p.y * scale + offsetY,
  });

  overlayCtx.lineJoin = 'round';
  overlayCtx.font = '700 14px -apple-system, BlinkMacSystemFont, sans-serif';
  overlayCtx.textAlign = 'center';
  overlayCtx.textBaseline = 'middle';

  for (let i = 0; i < detections.length; i++) {
    const det = detections[i];
    const st = debouncer.getCardState(det.id);
    const confirmedAns = st ? st.confirmed : null;
    const isStable = confirmedAns !== null && (!det.answer || confirmedAns === det.answer);

    const pts = det.corners.map(mapPt);
    overlayCtx.save();
    overlayCtx.beginPath();
    overlayCtx.moveTo(pts[0].x, pts[0].y);
    for (let k = 1; k < 4; k++) {
      overlayCtx.lineTo(pts[k].x, pts[k].y);
    }
    overlayCtx.closePath();

    if (isStable) {
      overlayCtx.strokeStyle = '#22c55e';
      overlayCtx.lineWidth = 3;
      overlayCtx.fillStyle = 'rgba(34, 197, 94, 0.14)';
      overlayCtx.fill();
      overlayCtx.stroke();
    } else {
      overlayCtx.setLineDash([6, 4]);
      overlayCtx.strokeStyle = '#f59e0b';
      overlayCtx.lineWidth = 2.5;
      overlayCtx.stroke();
    }
    overlayCtx.restore();

    const center = mapPt(det.center);
    const label = isStable
      ? `#${det.id}: ${confirmedAns}`
      : det.answer
        ? `#${det.id}: ${det.answer}?`
        : `#${det.id}: …`;

    const padX = 10;
    const textW = overlayCtx.measureText(label).width;
    const boxW = textW + padX * 2;
    const boxH = 26;
    const bx = center.x - boxW * 0.5;
    const by = center.y - boxH * 0.5;

    overlayCtx.fillStyle = isStable ? 'rgba(5, 46, 22, 0.9)' : 'rgba(69, 26, 3, 0.88)';
    overlayCtx.strokeStyle = isStable ? '#22c55e' : '#f59e0b';
    overlayCtx.lineWidth = 1.5;

    overlayCtx.beginPath();
    overlayCtx.roundRect(bx, by, boxW, boxH, 7);
    overlayCtx.fill();
    overlayCtx.stroke();

    overlayCtx.fillStyle = isStable ? '#dcfce7' : '#fef3c7';
    overlayCtx.fillText(label, center.x, center.y + 0.5);
  }
}

// --- Camera & Demo Scanning Loops ---
function stopActiveSource() {
  if (scanningLoopId !== null) {
    cancelAnimationFrame(scanningLoopId);
    scanningLoopId = null;
  }
  if (mediaStream) {
    for (const track of mediaStream.getTracks()) {
      track.stop();
    }
    mediaStream = null;
  }
  videoEl.srcObject = null;
  demoCanvas.hidden = true;
  cameraControlsBar.hidden = true;
  demoControlsBar.hidden = true;
  liveDot.classList.remove('active');
  lastDetections = [];
  drawOverlay([], 1, 1);
  mode = 'idle';
}

async function startCamera() {
  unlockAudio();
  cameraErrorMsg.hidden = true;

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    cameraErrorMsg.textContent =
      'Kamera-API nicht verfügbar. Öffnen Sie diese App über HTTPS (z. B. GitHub Pages) in Safari.';
    cameraErrorMsg.hidden = false;
    return;
  }

  stopActiveSource();

  try {
    mediaStream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1920, min: 1280 },
        height: { ideal: 1080, min: 720 },
      },
    });
    videoEl.srcObject = mediaStream;
    await videoEl.play();
    cameraPrompt.hidden = true;
    cameraControlsBar.hidden = false;
    liveDot.classList.add('active');
    mode = 'camera';
    scanningLoopId = requestAnimationFrame(cameraTick);
  } catch (err) {
    const msg = err && err.message ? err.message : 'Zugriff verweigert';
    cameraErrorMsg.textContent = `Kamera konnte nicht gestartet werden (${msg}). Prüfen Sie die Kamera-Berechtigung in Safari.`;
    cameraErrorMsg.hidden = false;
    cameraPrompt.hidden = false;
  }
}

function cameraTick() {
  if (mode !== 'camera') return;

  if (videoEl.readyState >= 2 && videoEl.videoWidth > 0 && videoEl.videoHeight > 0) {
    const vw = videoEl.videoWidth;
    const vh = videoEl.videoHeight;
    const scale = vw > 1280 ? 1280 / vw : 1;
    const pw = Math.round(vw * scale);
    const ph = Math.round(vh * scale);

    if (procCanvas.width !== pw || procCanvas.height !== ph) {
      procCanvas.width = pw;
      procCanvas.height = ph;
    }

    procCtx.drawImage(videoEl, 0, 0, pw, ph);
    const imgData = procCtx.getImageData(0, 0, pw, ph);
    const dets = detector.detectFromImageData(imgData);
    const events = debouncer.update(dets, Date.now());

    if (events.length > 0) {
      const hasNew = events.some((e) => e.type === 'new');
      playScanTone(!hasNew);
    }

    lastDetections = dets;
    lastSrcW = pw;
    lastSrcH = ph;
    refreshScanUi(events);
    drawOverlay(dets, pw, ph);
  }

  scanningLoopId = requestAnimationFrame(cameraTick);
}

// --- Live Synthetic Classroom Demo ---
function buildDemoCards(seed) {
  const rng = makePrng(seed);
  const ids = [2, 6, 11, 14, 18, 23, 27, 31];
  const slots = [
    { cx: 195, cy: 175, size: 34 },
    { cx: 455, cy: 165, size: 30 },
    { cx: 745, cy: 175, size: 32 },
    { cx: 1035, cy: 180, size: 36 },
    { cx: 235, cy: 475, size: 70 },
    { cx: 545, cy: 495, size: 80 },
    { cx: 865, cy: 470, size: 66 },
    { cx: 1110, cy: 505, size: 84 },
  ];

  return slots.map((s, idx) => ({
    id: ids[idx],
    answer: ANSWERS[Math.floor(rng() * 4)],
    cx: s.cx + Math.round((rng() - 0.5) * 28),
    cy: s.cy + Math.round((rng() - 0.5) * 20),
    size: s.size,
    rollDeg: Math.round((rng() - 0.5) * 20),
    perspX: (rng() - 0.5) * 0.18,
    perspY: (rng() - 0.5) * 0.16,
  }));
}

function renderDemoFrame() {
  const scene = createClassroomDemoScene(1280, 720, {
    seed: demoSeed,
    noiseAmp: 7,
    lightingGradient: true,
    cards: demoState.cards,
  });
  if (demoCanvas.width !== scene.width || demoCanvas.height !== scene.height) {
    demoCanvas.width = scene.width;
    demoCanvas.height = scene.height;
  }
  const ctx = demoCanvas.getContext('2d');
  const imgData = ctx.createImageData(scene.width, scene.height);
  imgData.data.set(grayToRgba(scene.gray, scene.width, scene.height));
  ctx.putImageData(imgData, 0, 0);
  demoState.gray = scene.gray;
}

function startDemoMode({ resetExisting = true } = {}) {
  unlockAudio();
  stopActiveSource();
  if (resetExisting) {
    debouncer.reset();
    refreshScanUi();
  }

  demoSeed += 7;
  demoState = { cards: buildDemoCards(demoSeed), gray: null };
  renderDemoFrame();

  cameraPrompt.hidden = true;
  demoCanvas.hidden = false;
  demoControlsBar.hidden = false;
  liveDot.classList.add('active');
  mode = 'demo';
  lastDemoProcessMs = 0;
  scanningLoopId = requestAnimationFrame(demoTick);
}

function demoTick(ts) {
  if (mode !== 'demo') return;

  // Throttle to ~10 Hz so 3-frame stabilization is clearly observable
  if (ts - lastDemoProcessMs >= 95) {
    lastDemoProcessMs = ts;
    const dets = detector.detectFromGray(demoState.gray, 1280, 720);
    const events = debouncer.update(dets, Date.now());
    if (events.length > 0) {
      const hasNew = events.some((e) => e.type === 'new');
      playScanTone(!hasNew);
    }
    lastDetections = dets;
    lastSrcW = 1280;
    lastSrcH = 720;
    refreshScanUi(events);
    drawOverlay(dets, 1280, 720);
  }

  scanningLoopId = requestAnimationFrame(demoTick);
}

// --- Evaluation Chart & Session History ---
function renderEvalChart() {
  const currentQ = sessionHistory.getCurrentQuestion();
  const source = evalViewedHistoryEntry || {
    number: currentQ.number,
    title: currentQ.title,
    ...debouncer.getStats(),
  };

  evalTitle.textContent = `Auswertung — ${formatQuestionLabel(source)}`;
  evalSubtitle.textContent = `${source.total} ${source.total === 1 ? 'Antwort' : 'Antworten'} erfasst`;

  const activeCorrect = evalViewedHistoryEntry
    ? evalViewedHistoryEntry.correctAnswer
    : evalCorrectAnswer;

  if (activeCorrect && source.total > 0) {
    const hits = source.counts[activeCorrect] || 0;
    const pct = Math.round((hits / source.total) * 100);
    hitRateBanner.textContent = `Trefferquote (${activeCorrect}): ${pct} % — ${hits} von ${source.total} richtig`;
    hitRateBanner.hidden = false;
  } else {
    hitRateBanner.hidden = true;
  }

  chartContainer.innerHTML = ANSWERS.map((letter) => {
    const count = source.counts[letter] || 0;
    const pct = source.total > 0 ? Math.round((count / source.total) * 100) : 0;
    const isCorrect = activeCorrect === letter;
    return `
      <div class="chart-row ${isCorrect ? 'is-correct' : ''}" data-answer="${letter}" role="button" tabindex="0">
        <span class="chart-letter">${letter}</span>
        <div class="chart-track" aria-hidden="true">
          <div class="chart-fill" style="width: ${pct}%"></div>
        </div>
        <span class="chart-stat">${count} · ${pct} %</span>
      </div>
    `;
  }).join('');

  for (const btn of document.querySelectorAll('.pick-btn')) {
    const ans = btn.getAttribute('data-answer') || null;
    btn.classList.toggle('is-active', ans === activeCorrect);
  }

  evalNextBtn.hidden = Boolean(evalViewedHistoryEntry);
  evalDeleteBtn.hidden = !evalViewedHistoryEntry && source.total === 0;
  disarmTwoTap(evalDeleteBtn, 'Ergebnis löschen');
  updateExportButtonsState();
}

function setEvalCorrectAnswer(ans) {
  const next = ans || null;
  if (evalViewedHistoryEntry) {
    const nextVal = evalViewedHistoryEntry.correctAnswer === next ? null : next;
    sessionHistory.updateQuestion(evalViewedHistoryEntry.questionIndex, {
      correctAnswer: nextVal,
    });
    const updated = sessionHistory.getQuestions()[evalViewedHistoryEntry.questionIndex];
    evalViewedHistoryEntry = updated && updated.result
      ? { ...updated.result, questionIndex: evalViewedHistoryEntry.questionIndex }
      : null;
    renderSessionHistory();
  } else {
    evalCorrectAnswer = evalCorrectAnswer === next ? null : next;
    sessionHistory.updateQuestion(sessionHistory.getCurrentIndex(), {
      correctAnswer: evalCorrectAnswer,
    });
  }
  if (sessionDialog.open) {
    renderSessionQuestions();
  }
  renderEvalChart();
}

function renderSessionHistory() {
  const items = sessionHistory.getAll();
  sessionHistoryBox.hidden = items.length === 0;
  if (items.length === 0) {
    disarmTwoTap(clearResultsBtn, 'Löschen');
  }
  sessionList.innerHTML = items
    .map((item) => {
      const quote = item.hitPercent !== null ? ` · ${item.hitPercent}%` : '';
      const shortTitle = item.title ? ` ${escapeHtml(item.title.slice(0, 14))}` : '';
      return `<button type="button" class="session-chip" data-history-index="${item.questionIndex}">F${item.number}${shortTitle}: ${item.total}×${quote}</button>`;
    })
    .join('');
  updateExportButtonsState();
}

function renderSessionQuestions() {
  const questions = sessionHistory.getQuestions();
  const currentIdx = sessionHistory.getCurrentIndex();

  sessionQuestionsList.innerHTML = questions
    .map((q, idx) => {
      const isCurrent = idx === currentIdx;
      const statusBadge = isCurrent
        ? '<span class="pill pill-accent question-num-pill">Aktiv</span>'
        : q.result
          ? `<span class="pill pill-offline question-num-pill">✓ ${q.result.total}×</span>`
          : `<span class="pill pill-muted question-num-pill">#${q.number}</span>`;

      const ansButtons = ['', ...ANSWERS]
        .map((ans) => {
          const active = (q.correctAnswer || '') === ans;
          const label = ans || '–';
          return `<button type="button" class="q-ans-btn ${active ? 'is-active' : ''}" data-q-index="${idx}" data-q-ans="${ans}" title="Richtige Antwort: ${ans || 'Keine'}">${label}</button>`;
        })
        .join('');

      const onlyEmptyDefault =
        questions.length === 1 && !q.title && !q.correctAnswer && !q.result;

      return `
        <div class="question-row ${isCurrent ? 'is-active' : ''}">
          ${statusBadge}
          <input
            type="text"
            class="question-title-input"
            data-q-index="${idx}"
            value="${escapeHtml(q.title)}"
            maxlength="60"
            placeholder="Frage ${q.number}: Titel (optional)"
            aria-label="Titel für Frage ${q.number}"
          />
          <div class="question-answer-group" role="group" aria-label="Richtige Antwort für Frage ${q.number}">
            ${ansButtons}
          </div>
          <button type="button" class="btn btn-small ${isCurrent ? 'btn-primary' : 'btn-secondary'}" data-q-select="${idx}" ${isCurrent ? 'disabled' : ''}>
            ${isCurrent ? 'Läuft' : 'Wählen'}
          </button>
          <button type="button" class="btn btn-small btn-ghost" data-q-remove="${idx}" aria-label="Frage ${q.number} entfernen" ${onlyEmptyDefault ? 'disabled' : ''}>✕</button>
        </div>
      `;
    })
    .join('');
  updateExportButtonsState();
}

function getExportableEntries() {
  return collectExportEntries(sessionHistory, debouncer.getStats(), evalCorrectAnswer);
}

function updateExportButtonsState() {
  const hasAny = getExportableEntries().length > 0;
  if (evalExportBtn) {
    evalExportBtn.hidden = !hasAny;
  }
  if (sessionExportTxtBtn) {
    sessionExportTxtBtn.disabled = !hasAny;
  }
  if (sessionExportCsvBtn) {
    sessionExportCsvBtn.disabled = !hasAny;
  }
}

function triggerBlobDownload(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

async function exportSessionResults(format = 'txt') {
  const entries = getExportableEntries();
  if (entries.length === 0) return;

  const isCsv = format === 'csv';
  const now = new Date();
  const content = isCsv ? formatResultsCsv(entries, now) : formatResultsText(entries, now);
  const mimeType = isCsv ? 'text/csv;charset=utf-8' : 'text/plain;charset=utf-8';
  const filename = buildExportFilename(format, now);

  const isStandalone =
    window.navigator.standalone === true ||
    (typeof window.matchMedia === 'function' &&
      window.matchMedia('(display-mode: standalone)').matches);

  if (
    isStandalone &&
    typeof File === 'function' &&
    typeof navigator.canShare === 'function' &&
    typeof navigator.share === 'function'
  ) {
    try {
      const file = new File([content], filename, { type: mimeType });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: 'Offline-Plickers Ergebnisse',
        });
        return;
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }

  triggerBlobDownload(content, filename, mimeType);
}

function commitAndResetQuestion() {
  const stats = debouncer.getStats();
  if (stats.total > 0) {
    sessionHistory.record({
      total: stats.total,
      counts: stats.counts,
      correctAnswer: evalCorrectAnswer,
    });
  } else {
    sessionHistory.advanceWithoutSaving();
  }

  debouncer.reset();
  evalCorrectAnswer = sessionHistory.getCurrentQuestion().correctAnswer;
  evalViewedHistoryEntry = null;
  updateQuestionBadge();
  refreshScanUi();
  drawOverlay(lastDetections, lastSrcW, lastSrcH);
  renderSessionHistory();
  if (sessionDialog.open) {
    renderSessionQuestions();
  }
}

// --- Print Dialog ---
function initPrintRangeOptions() {
  const optGroup = document.createElement('optgroup');
  optGroup.label = 'Einzelne Karte nachdrucken';
  for (let id = 1; id <= MARKER_COUNT; id++) {
    const opt = document.createElement('option');
    opt.value = `single:${id}`;
    opt.textContent = `Nur Karte #${id} (1 Seite)`;
    optGroup.appendChild(opt);
  }
  printRangeSelect.appendChild(optGroup);
}

function updatePrintPreview() {
  const val = printRangeSelect.value;
  const info = populatePrintSheets(printRoot, val);
  printSummary.textContent = `${info.cardCount} ${info.cardCount === 1 ? 'Karte' : 'Karten'} auf ${info.pageCount} A4-${info.pageCount === 1 ? 'Seite' : 'Seiten'}`;

  let previewId = 1;
  if (val === '17-32') previewId = 17;
  else if (val.startsWith('single:')) previewId = Number.parseInt(val.slice(7), 10) || 1;
  printPreviewCard.innerHTML = renderPrintCardHtml(previewId);
}

// --- Event Wiring ---
soundToggleBtn.addEventListener('click', () => {
  soundEnabled = !soundEnabled;
  if (soundEnabled) unlockAudio();
  soundToggleBtn.setAttribute('aria-pressed', String(soundEnabled));
  soundToggleBtn.querySelector('.btn-icon').textContent = soundEnabled ? '🔊' : '🔇';
  soundToggleBtn.querySelector('.btn-label').textContent = soundEnabled ? 'Ton: An' : 'Ton: Aus';
});

startCameraBtn.addEventListener('click', startCamera);
startDemoInlineBtn.addEventListener('click', () => startDemoMode({ resetExisting: true }));

cameraStopBtn.addEventListener('click', () => {
  stopActiveSource();
  refreshScanUi();
  cameraPrompt.hidden = false;
});

demoRotateBtn.addEventListener('click', () => {
  if (mode !== 'demo' || !demoState) return;
  for (let i = 0; i < 3; i++) {
    const idx = Math.floor(Math.random() * demoState.cards.length);
    const cur = demoState.cards[idx].answer;
    const next = ANSWERS[(ANSWERS.indexOf(cur) + 1) % 4];
    demoState.cards[idx].answer = next;
  }
  renderDemoFrame();
});

demoShuffleBtn.addEventListener('click', () => {
  if (mode !== 'demo') return;
  startDemoMode({ resetExisting: true });
});

demoStopBtn.addEventListener('click', () => {
  stopActiveSource();
  refreshScanUi();
  cameraPrompt.hidden = false;
});

evalBtn.addEventListener('click', () => {
  unlockAudio();
  evalViewedHistoryEntry = null;
  evalCorrectAnswer = sessionHistory.getCurrentQuestion().correctAnswer;
  renderEvalChart();
  evalDialog.showModal();
});

nextQuestionBtn.addEventListener('click', () => {
  unlockAudio();
  commitAndResetQuestion();
});

evalContinueBtn.addEventListener('click', () => evalDialog.close());
evalNextBtn.addEventListener('click', () => {
  commitAndResetQuestion();
  evalDialog.close();
});

evalDeleteBtn.addEventListener('click', () => {
  handleTwoTap(evalDeleteBtn, 'Ergebnis löschen', 'Wirklich löschen?', () => {
    if (evalViewedHistoryEntry) {
      sessionHistory.clearResult(evalViewedHistoryEntry.questionIndex);
      evalViewedHistoryEntry = null;
      renderSessionHistory();
      if (sessionDialog.open) renderSessionQuestions();
      evalDialog.close();
    } else {
      debouncer.reset();
      refreshScanUi();
      drawOverlay(lastDetections, lastSrcW, lastSrcH);
      evalDialog.close();
    }
  });
});

clearResultsBtn.addEventListener('click', () => {
  handleTwoTap(clearResultsBtn, 'Löschen', 'Wirklich löschen?', () => {
    sessionHistory.clearAllResults();
    debouncer.reset();
    evalCorrectAnswer = sessionHistory.getCurrentQuestion().correctAnswer;
    evalViewedHistoryEntry = null;
    updateQuestionBadge();
    refreshScanUi();
    drawOverlay(lastDetections, lastSrcW, lastSrcH);
    renderSessionHistory();
    if (sessionDialog.open) renderSessionQuestions();
  });
});

exportTxtBtn.addEventListener('click', () => exportSessionResults('txt'));
exportCsvBtn.addEventListener('click', () => exportSessionResults('csv'));
evalExportBtn.addEventListener('click', () => exportSessionResults('txt'));
sessionExportTxtBtn.addEventListener('click', () => exportSessionResults('txt'));
sessionExportCsvBtn.addEventListener('click', () => exportSessionResults('csv'));

function openSessionPlanner() {
  disarmTwoTap(sessionResetAllBtn, 'Alles zurücksetzen');
  renderSessionQuestions();
  updateExportButtonsState();
  sessionDialog.showModal();
}

openSessionBtn.addEventListener('click', openSessionPlanner);
questionBadge.addEventListener('click', openSessionPlanner);

addQuestionBtn.addEventListener('click', () => {
  sessionHistory.addQuestion();
  renderSessionQuestions();
});

fillFiveBtn.addEventListener('click', () => {
  sessionHistory.ensureQuestionCount(5);
  renderSessionQuestions();
});

sessionResetAllBtn.addEventListener('click', () => {
  handleTwoTap(sessionResetAllBtn, 'Alles zurücksetzen', 'Wirklich alles löschen?', () => {
    sessionHistory.resetSession();
    debouncer.reset();
    evalCorrectAnswer = null;
    evalViewedHistoryEntry = null;
    updateQuestionBadge();
    refreshScanUi();
    drawOverlay(lastDetections, lastSrcW, lastSrcH);
    renderSessionHistory();
    renderSessionQuestions();
  });
});

sessionQuestionsList.addEventListener('input', (e) => {
  const input = e.target.closest('.question-title-input');
  if (!input) return;
  const idx = Number.parseInt(input.getAttribute('data-q-index'), 10);
  sessionHistory.updateQuestion(idx, { title: input.value });
  updateQuestionBadge();
  renderSessionHistory();
});

sessionQuestionsList.addEventListener('click', (e) => {
  const ansBtn = e.target.closest('.q-ans-btn');
  if (ansBtn) {
    const idx = Number.parseInt(ansBtn.getAttribute('data-q-index'), 10);
    const ans = ansBtn.getAttribute('data-q-ans') || null;
    sessionHistory.updateQuestion(idx, { correctAnswer: ans });
    if (idx === sessionHistory.getCurrentIndex()) {
      evalCorrectAnswer = ans;
    }
    renderSessionQuestions();
    renderSessionHistory();
    return;
  }

  const selBtn = e.target.closest('[data-q-select]');
  if (selBtn) {
    const targetIdx = Number.parseInt(selBtn.getAttribute('data-q-select'), 10);
    if (targetIdx !== sessionHistory.getCurrentIndex()) {
      const stats = debouncer.getStats();
      if (stats.total > 0) {
        sessionHistory.record({
          total: stats.total,
          counts: stats.counts,
          correctAnswer: evalCorrectAnswer,
        });
        debouncer.reset();
      }
      sessionHistory.selectQuestion(targetIdx);
      evalCorrectAnswer = sessionHistory.getCurrentQuestion().correctAnswer;
      evalViewedHistoryEntry = null;
      updateQuestionBadge();
      refreshScanUi();
      drawOverlay(lastDetections, lastSrcW, lastSrcH);
      renderSessionHistory();
      renderSessionQuestions();
    }
    return;
  }

  const remBtn = e.target.closest('[data-q-remove]');
  if (remBtn) {
    const idx = Number.parseInt(remBtn.getAttribute('data-q-remove'), 10);
    const wasCurrent = idx === sessionHistory.getCurrentIndex();
    sessionHistory.removeQuestion(idx);
    if (wasCurrent) {
      debouncer.reset();
      evalCorrectAnswer = sessionHistory.getCurrentQuestion().correctAnswer;
      refreshScanUi();
      drawOverlay(lastDetections, lastSrcW, lastSrcH);
    }
    updateQuestionBadge();
    renderSessionHistory();
    renderSessionQuestions();
  }
});

chartContainer.addEventListener('click', (e) => {
  const row = e.target.closest('.chart-row');
  if (row) setEvalCorrectAnswer(row.getAttribute('data-answer'));
});

chartContainer.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    const row = e.target.closest('.chart-row');
    if (row) {
      e.preventDefault();
      setEvalCorrectAnswer(row.getAttribute('data-answer'));
    }
  }
});

for (const btn of document.querySelectorAll('.pick-btn')) {
  btn.addEventListener('click', () => {
    setEvalCorrectAnswer(btn.getAttribute('data-answer'));
  });
}

sessionList.addEventListener('click', (e) => {
  const chip = e.target.closest('.session-chip');
  if (!chip) return;
  const qIdx = Number.parseInt(chip.getAttribute('data-history-index'), 10);
  const q = sessionHistory.getQuestions()[qIdx];
  if (q && q.result) {
    evalViewedHistoryEntry = { ...q.result, questionIndex: qIdx };
    renderEvalChart();
    evalDialog.showModal();
  }
});

openPrintBtn.addEventListener('click', () => {
  updatePrintPreview();
  printDialog.showModal();
});

printRangeSelect.addEventListener('change', updatePrintPreview);

triggerPrintBtn.addEventListener('click', () => {
  updatePrintPreview();
  printDialog.close();
  requestAnimationFrame(() => window.print());
});

openDemoBtn.addEventListener('click', () => {
  demoDialog.showModal();
});

launchDemoBtn.addEventListener('click', () => {
  demoDialog.close();
  startDemoMode({ resetExisting: true });
});

runSelftestBtn.addEventListener('click', () => {
  const report = runSelfTestSuite(detector);
  selftestResults.innerHTML =
    report.results
      .map(
        (r) => `
      <div class="test-row">
        <span class="${r.ok ? 'test-ok' : 'test-fail'}">${r.ok ? '✓' : '✕'} ${r.name}</span>
        <span>${r.detail}</span>
      </div>`
      )
      .join('') +
    `<p class="muted-note">Gesamtdauer: ${report.totalMs} ms · Status: ${
      report.allPassed ? 'Alle Prüfungen bestanden' : 'Fehler erkannt'
    }</p>`;
});

for (const closeBtn of document.querySelectorAll('[data-close-dialog]')) {
  closeBtn.addEventListener('click', () => {
    const id = closeBtn.getAttribute('data-close-dialog');
    const dlg = document.getElementById(id);
    if (dlg) dlg.close();
  });
}

for (const dlg of document.querySelectorAll('dialog.modal')) {
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg) dlg.close();
  });
}

window.addEventListener('resize', () => {
  if (mode !== 'idle') {
    drawOverlay(lastDetections, lastSrcW, lastSrcH);
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && mode === 'camera') {
    stopActiveSource();
    cameraPrompt.hidden = false;
  }
});

// Initialize
checkProtocolSafety();
registerOfflineWorker();
initCardGrid();
initPrintRangeOptions();
updateQuestionBadge();
refreshScanUi();
