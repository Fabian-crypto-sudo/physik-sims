import {
  DEFAULT_ROW_POINTS,
  MAX_CATEGORIES,
  MAX_ROWS,
  MAX_TEAMS,
  MIN_CATEGORIES,
  MIN_ROWS,
  MIN_TEAMS,
  TEAM_PALETTE,
  adjustTeamScore,
  applyFinalResults,
  awardQuestionToTeam,
  clampWager,
  cloneState,
  countRemainingQuestions,
  createDefaultTeam,
  createEmptyQuestion,
  getMaxWager,
  getRankedTeams,
  getTiedLeaders,
  isBoardComplete,
  loadFromStorage,
  needsTiebreaker,
  normalizeState,
  penalizeTeamOnQuestion,
  reopenQuestion,
  resetBoardProgress,
  resolveQuestionWithoutPoints,
  resolveTiebreaker,
  saveToStorage,
  setActiveTeam,
} from './state.js';
import { PRESET_LIST } from './presets.js';
import {
  decodeBoardFromHash,
  encodeBoardToHash,
  makeExportFilename,
  parseImportedBoard,
  serializeBoardForExport,
} from './share.js';
import { sound } from './audio.js';
import { renderQrSvg } from './qr.js';

const $ = (id) => document.getElementById(id);

// Core elements
const els = {
  boardTitle: $('board-title'),
  progressPill: $('progress-pill'),
  penaltyPill: $('penalty-pill'),
  openPresetsBtn: $('open-presets-btn'),
  openSetupBtn: $('open-setup-btn'),
  soundToggleBtn: $('sound-toggle-btn'),
  soundToggleLabel: $('sound-toggle-label'),
  resetBoardBtn: $('reset-board-btn'),
  finishRoundBtn: $('finish-round-btn'),
  finishRoundLabel: $('finish-round-label'),
  completeBanner: $('complete-banner'),
  completeBannerHint: $('complete-banner-hint'),
  bannerContinueBtn: $('banner-continue-btn'),
  board: $('jeopardy-board'),
  scoreboardList: $('scoreboard-list'),
  toastRegion: $('toast-region'),

  // Question dialog
  questionDialog: $('question-dialog'),
  qModalTitle: $('q-modal-title'),
  qPointsPill: $('q-points-pill'),
  qUsedBadge: $('q-used-badge'),
  qTimerBox: $('q-timer-box'),
  qTimerDisplay: $('q-timer-display'),
  qTimerToggleBtn: $('q-timer-toggle-btn'),
  qTimerResetBtn: $('q-timer-reset-btn'),
  qCloseBtn: $('q-close-btn'),
  qPromptText: $('q-prompt-text'),
  qHintText: $('q-hint-text'),
  qHintBtn: $('q-hint-btn'),
  qRevealBtn: $('q-reveal-btn'),
  qAnswerCard: $('q-answer-card'),
  qAnswerText: $('q-answer-text'),
  qScoringSection: $('q-scoring-section'),
  qPenaltyModeLabel: $('q-penalty-mode-label'),
  qResolveNoneBtn: $('q-resolve-none-btn'),
  qTeamActions: $('q-team-actions'),
  qReopenBar: $('q-reopen-bar'),
  qAwardedInfo: $('q-awarded-info'),
  qReopenBtn: $('q-reopen-btn'),

  // Setup dialog
  setupDialog: $('setup-dialog'),
  setupDirtyMsg: $('setup-dirty-msg'),
  setupCancelBtn: $('setup-cancel-btn'),
  setupSaveBtn: $('setup-save-btn'),
  setupBoardTitle: $('setup-board-title'),
  setupAddTeamBtn: $('setup-add-team-btn'),
  setupTeamsList: $('setup-teams-list'),
  setupCatCount: $('setup-cat-count'),
  setupRowCount: $('setup-row-count'),
  scale100Btn: $('scale-100-btn'),
  scale200Btn: $('scale-200-btn'),
  editorMiniGrid: $('editor-mini-grid'),
  editorCellHeading: $('editor-cell-heading'),
  editorNextCellBtn: $('editor-next-cell-btn'),
  editorQPoints: $('editor-q-points'),
  editorQPrompt: $('editor-q-prompt'),
  editorQAnswer: $('editor-q-answer'),
  editorQHint: $('editor-q-hint'),
  setupPenaltySelect: $('setup-penalty-select'),
  setupTimerSelect: $('setup-timer-select'),
  setupTiebreakerToggle: $('setup-tiebreaker-toggle'),
  setupFinalToggle: $('setup-final-toggle'),
  setupFinalFloor: $('setup-final-floor'),
  setupFinalPrompt: $('setup-final-prompt'),
  setupFinalAnswer: $('setup-final-answer'),
  setupTiePrompt: $('setup-tie-prompt'),
  setupTieAnswer: $('setup-tie-answer'),
  exportJsonBtn: $('export-json-btn'),
  importJsonInput: $('import-json-input'),
  importErrorMsg: $('import-error-msg'),
  copyShareLinkBtn: $('copy-share-link-btn'),
  shareLinkInfo: $('share-link-info'),

  // Presets dialog
  presetsDialog: $('presets-dialog'),
  presetsList: $('presets-list'),

  // Final dialog
  finalDialog: $('final-dialog'),
  finalStepPill: $('final-step-pill'),
  finalCloseBtn: $('final-close-btn'),
  finalStepWagers: $('final-step-wagers'),
  finalWagersList: $('final-wagers-list'),
  finalToQuestionBtn: $('final-to-question-btn'),
  finalStepQuestion: $('final-step-question'),
  finalPromptDisplay: $('final-prompt-display'),
  finalRevealBtn: $('final-reveal-btn'),
  finalAnswerCard: $('final-answer-card'),
  finalAnswerDisplay: $('final-answer-display'),
  finalEvalSection: $('final-eval-section'),
  finalEvalList: $('final-eval-list'),
  finalApplyBtn: $('final-apply-btn'),

  // Tiebreaker dialog
  tiebreakerDialog: $('tiebreaker-dialog'),
  tiebreakerSkipBtn: $('tiebreaker-skip-btn'),
  tieLeadersIntro: $('tie-leaders-intro'),
  tiePromptDisplay: $('tie-prompt-display'),
  tieRevealBar: $('tie-reveal-bar'),
  tieRevealBtn: $('tie-reveal-btn'),
  tieAnswerCard: $('tie-answer-card'),
  tieAnswerDisplay: $('tie-answer-display'),
  tieWinnerButtons: $('tie-winner-buttons'),

  // Podium dialog
  podiumDialog: $('podium-dialog'),
  podiumWinnerHero: $('podium-winner-hero'),
  podiumRankingList: $('podium-ranking-list'),
  podiumReplayBtn: $('podium-replay-btn'),
  podiumPresetsBtn: $('podium-presets-btn'),

  // Buzzer QR dialog
  openBuzzerQrBtn: $('open-buzzer-qr-btn'),
  buzzerQrDialog: $('buzzer-qr-dialog'),
  buzzerModeBuzzinBtn: $('buzzer-mode-buzzin-btn'),
  buzzerModeLocalBtn: $('buzzer-mode-local-btn'),
  buzzerModeDesc: $('buzzer-mode-desc'),
  buzzinUrlBox: $('buzzin-url-box'),
  buzzinCustomUrl: $('buzzin-custom-url'),
  buzzerQrTeamPills: $('buzzer-qr-team-pills'),
  buzzerTeamNamesBox: $('buzzer-team-names-box'),
  buzzerTeamNamesHint: $('buzzer-team-names-hint'),
  buzzerQrSvg: $('buzzer-qr-svg'),
  buzzerQrUrl: $('buzzer-qr-url'),
  copyBuzzerUrlBtn: $('copy-buzzer-url-btn'),
  openBuzzerTabLink: $('open-buzzer-tab-link'),
};

// Runtime UI state
let state = PRESET_LIST[0].build();
let activeQuestionCoords = null; // { catIdx, qIdx }
let timerIntervalId = null;
let timerRemaining = 0;
let timerRunning = false;

// Setup draft state
let draftState = null;
let setupDirty = false;
let confirmDiscardArmed = false;
let editorSelectedCell = { catIdx: 0, qIdx: 0 };
let lastFocusedEditorInput = null;

// Final round transient state
let finalWagersDraft = {};
let finalResultsDraft = {};

function showToast(message) {
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.textContent = message;
  els.toastRegion.appendChild(toast);
  window.setTimeout(() => {
    toast.remove();
  }, 3200);
}

function commitState(nextState, { persist = true } = {}) {
  state = normalizeState(nextState);
  sound.setEnabled(state.settings.soundEnabled);
  if (persist) {
    saveToStorage(state);
  }
  renderMain();
}

function formatTime(sec) {
  const s = Math.max(0, Math.trunc(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function stopQuestionTimer() {
  if (timerIntervalId !== null) {
    window.clearInterval(timerIntervalId);
    timerIntervalId = null;
  }
  timerRunning = false;
}

function updateTimerDisplay() {
  els.qTimerDisplay.textContent = formatTime(timerRemaining);
  els.qTimerDisplay.classList.toggle('is-expired', timerRemaining <= 0);
  els.qTimerToggleBtn.textContent = timerRunning ? 'Pause' : 'Start';
}

function resetQuestionTimer() {
  stopQuestionTimer();
  timerRemaining = state.settings.timerSeconds;
  updateTimerDisplay();
}

function toggleQuestionTimer() {
  if (timerRunning) {
    stopQuestionTimer();
    updateTimerDisplay();
    return;
  }
  if (timerRemaining <= 0) {
    timerRemaining = state.settings.timerSeconds;
  }
  timerRunning = true;
  updateTimerDisplay();
  timerIntervalId = window.setInterval(() => {
    timerRemaining = Math.max(0, timerRemaining - 1);
    updateTimerDisplay();
    if (timerRemaining === 0) {
      stopQuestionTimer();
      updateTimerDisplay();
      sound.playTimerEnd();
    }
  }, 1000);
}

// ---------------------------------------------------------------------------
// Main Board & Scoreboard Rendering
// ---------------------------------------------------------------------------

function renderMain() {
  const { total, remaining } = countRemainingQuestions(state);
  const cols = state.categories.length;
  const rows = state.categories[0]?.questions.length || 5;

  els.boardTitle.textContent = state.title;
  els.progressPill.textContent = `${remaining} / ${total} Fragen offen`;
  els.penaltyPill.textContent =
    state.settings.wrongAnswerPenalty === 'deduct' ? 'Falsch: −Punkte' : 'Falsch: 0 Pkt.';

  els.soundToggleBtn.setAttribute('aria-pressed', String(state.settings.soundEnabled));
  els.soundToggleLabel.textContent = state.settings.soundEnabled ? 'Ton: An' : 'Ton: Aus';

  const canPlayFinal = state.settings.finalEnabled && !state.finalQuestion.used;
  els.finishRoundLabel.textContent = canPlayFinal ? 'Finale / Sieger' : 'Siegerehrung';

  const boardDone = isBoardComplete(state);
  els.completeBanner.hidden = !boardDone;
  if (boardDone) {
    if (canPlayFinal) {
      els.completeBannerHint.textContent = 'Jetzt wartet noch die bockschwere Finale-Frage mit Einsatz!';
      els.bannerContinueBtn.textContent = 'Zur Finale-Frage →';
    } else if (needsTiebreaker(state)) {
      els.completeBannerHint.textContent = 'Gleichstand auf Platz 1 — bereit für das Stechen!';
      els.bannerContinueBtn.textContent = 'Zum Tiebreaker →';
    } else {
      els.completeBannerHint.textContent = 'Alle Felder gespielt — Siegergruppe jetzt küren!';
      els.bannerContinueBtn.textContent = 'Zur Siegerehrung →';
    }
  }

  // Render Board Grid
  els.board.style.setProperty('--cols', String(cols));
  els.board.style.setProperty('--rows', String(rows));
  els.board.replaceChildren();

  // Category Headers (Row 1)
  for (let c = 0; c < cols; c++) {
    const header = document.createElement('div');
    header.className = 'cat-header';
    header.setAttribute('role', 'columnheader');
    header.textContent = state.categories[c].title;
    els.board.appendChild(header);
  }

  // Question Tiles (Row by Row for keyboard/visual alignment)
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cat = state.categories[c];
      const q = cat.questions[r];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'board-tile';
      if (q.used) btn.classList.add('is-used');
      if (!q.prompt.trim()) btn.classList.add('is-empty');

      btn.setAttribute(
        'aria-label',
        `${cat.title}, ${q.points} Punkte${q.used ? ' (bereits gespielt)' : ''}`
      );

      const ptsSpan = document.createElement('span');
      ptsSpan.className = 'board-tile-points';
      ptsSpan.textContent = String(q.points);
      btn.appendChild(ptsSpan);

      if (q.used) {
        const winner = state.teams.find((t) => t.id === q.awardedTeamId);
        const badge = document.createElement('span');
        badge.className = 'board-tile-winner';
        if (winner) {
          badge.style.setProperty('--team-color', winner.color);
          const dot = document.createElement('span');
          dot.className = 'team-dot';
          dot.setAttribute('aria-hidden', 'true');
          const txt = document.createElement('span');
          txt.textContent = winner.name;
          badge.append(dot, txt);
        } else {
          badge.textContent = 'Aufgelöst';
        }
        btn.appendChild(badge);
      }

      btn.addEventListener('click', () => openQuestionModal(c, r));
      els.board.appendChild(btn);
    }
  }

  // Render Scoreboard Dock
  els.scoreboardList.replaceChildren();
  for (const team of state.teams) {
    const isActive = team.id === state.activeTeamId;
    const card = document.createElement('div');
    card.className = `team-card${isActive ? ' is-active' : ''}`;
    card.style.setProperty('--team-color', team.color);
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    card.setAttribute('aria-pressed', String(isActive));
    card.setAttribute('aria-label', `${team.name}: ${team.score} Punkte. Zum Aktivieren antippen.`);

    card.addEventListener('click', (e) => {
      if (e.target.closest('.nudge-btn')) return;
      commitState(setActiveTeam(state, team.id));
    });
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        if (e.target.closest('.nudge-btn')) return;
        e.preventDefault();
        commitState(setActiveTeam(state, team.id));
      }
    });

    const top = document.createElement('div');
    top.className = 'team-card-top';
    const nameEl = document.createElement('span');
    nameEl.className = 'team-name';
    nameEl.textContent = team.name;
    top.appendChild(nameEl);

    if (isActive) {
      const turn = document.createElement('span');
      turn.className = 'team-turn-badge';
      turn.textContent = 'Am Zug';
      top.appendChild(turn);
    }

    const bottom = document.createElement('div');
    bottom.className = 'team-card-bottom';
    const scoreEl = document.createElement('span');
    scoreEl.className = `team-score${team.score < 0 ? ' is-negative' : ''}`;
    scoreEl.textContent = String(team.score);

    const nudges = document.createElement('div');
    nudges.className = 'score-nudges';
    const minusBtn = document.createElement('button');
    minusBtn.type = 'button';
    minusBtn.className = 'nudge-btn';
    minusBtn.textContent = '−';
    minusBtn.title = `${team.name}: 100 Punkte abziehen`;
    minusBtn.setAttribute('aria-label', `${team.name}: 100 Punkte abziehen`);
    minusBtn.addEventListener('click', () => commitState(adjustTeamScore(state, team.id, -100)));

    const plusBtn = document.createElement('button');
    plusBtn.type = 'button';
    plusBtn.className = 'nudge-btn';
    plusBtn.textContent = '+';
    plusBtn.title = `${team.name}: 100 Punkte hinzufügen`;
    plusBtn.setAttribute('aria-label', `${team.name}: 100 Punkte hinzufügen`);
    plusBtn.addEventListener('click', () => commitState(adjustTeamScore(state, team.id, 100)));

    nudges.append(minusBtn, plusBtn);
    bottom.append(scoreEl, nudges);
    card.append(top, bottom);
    els.scoreboardList.appendChild(card);
  }
}

// ---------------------------------------------------------------------------
// Question Modal
// ---------------------------------------------------------------------------

function openQuestionModal(catIdx, qIdx) {
  activeQuestionCoords = { catIdx, qIdx };
  sound.playOpen();
  renderQuestionModalContent({ resetReveal: true });

  if (state.settings.timerSeconds > 0 && !state.categories[catIdx].questions[qIdx].used) {
    els.qTimerBox.hidden = false;
    resetQuestionTimer();
  } else {
    stopQuestionTimer();
    els.qTimerBox.hidden = true;
  }

  if (!els.questionDialog.open) {
    els.questionDialog.showModal();
  }
}

function renderQuestionModalContent({ resetReveal = false } = {}) {
  if (!activeQuestionCoords) return;
  const { catIdx, qIdx } = activeQuestionCoords;
  const cat = state.categories[catIdx];
  const q = cat?.questions?.[qIdx];
  if (!q) return;

  els.qModalTitle.textContent = cat.title;
  els.qPointsPill.textContent = `${q.points} Punkte`;
  els.qUsedBadge.hidden = !q.used;

  els.qPromptText.textContent = q.prompt.trim()
    ? q.prompt
    : '(Noch kein Fragetext hinterlegt — über „Setup & Fragen“ ausfüllen.)';
  els.qAnswerText.textContent = q.answer.trim() ? q.answer : '(Keine Lösung hinterlegt)';

  if (q.hint && q.hint.trim()) {
    els.qHintText.textContent = `Tipp: ${q.hint}`;
    els.qHintBtn.hidden = false;
  } else {
    els.qHintText.textContent = '';
    els.qHintBtn.hidden = true;
  }

  if (resetReveal) {
    els.qHintText.hidden = true;
    els.qAnswerCard.hidden = !q.used;
    els.qRevealBtn.hidden = q.used;
  }

  els.qPenaltyModeLabel.textContent =
    state.settings.wrongAnswerPenalty === 'deduct' ? `−${q.points} Pkt.` : '0 Pkt.';

  els.qScoringSection.hidden = q.used;
  els.qReopenBar.hidden = !q.used;

  if (q.used) {
    const winner = state.teams.find((t) => t.id === q.awardedTeamId);
    els.qAwardedInfo.textContent = winner
      ? `Gelöst von: ${winner.name} (+${q.points})`
      : 'Ohne Punkte aufgelöst';
  } else {
    els.qTeamActions.replaceChildren();
    for (const team of state.teams) {
      const hasMissed = q.missedTeamIds.includes(team.id);
      const isTurn = team.id === state.activeTeamId;

      const box = document.createElement('div');
      box.className = `q-team-box${isTurn ? ' is-turn' : ''}`;
      box.style.setProperty('--team-color', team.color);

      const head = document.createElement('div');
      head.className = 'q-team-box-head';
      const nameSpan = document.createElement('span');
      nameSpan.textContent = team.name;
      const statusSpan = document.createElement('span');
      statusSpan.className = 'meta-label';
      statusSpan.textContent = hasMissed ? 'Bereits falsch' : isTurn ? 'Am Zug' : `${team.score} Pkt.`;
      head.append(nameSpan, statusSpan);

      const btns = document.createElement('div');
      btns.className = 'q-team-btns';

      const okBtn = document.createElement('button');
      okBtn.type = 'button';
      okBtn.className = 'btn btn-small btn-success';
      okBtn.textContent = `✓ +${q.points}`;
      okBtn.disabled = hasMissed;
      okBtn.addEventListener('click', () => {
        sound.playCorrect();
        stopQuestionTimer();
        commitState(awardQuestionToTeam(state, catIdx, qIdx, team.id));
        els.questionDialog.close();
        if (isBoardComplete(state)) {
          showToast('Brett komplett! Bereit für Finale / Siegerehrung.');
        }
      });

      const badBtn = document.createElement('button');
      badBtn.type = 'button';
      badBtn.className = 'btn btn-small btn-danger';
      badBtn.textContent =
        state.settings.wrongAnswerPenalty === 'deduct' ? `✗ −${q.points}` : '✗ Falsch';
      badBtn.disabled = hasMissed;
      badBtn.addEventListener('click', () => {
        sound.playWrong();
        commitState(penalizeTeamOnQuestion(state, catIdx, qIdx, team.id));
        renderQuestionModalContent({ resetReveal: false });
      });

      btns.append(okBtn, badBtn);
      box.append(head, btns);
      els.qTeamActions.appendChild(box);
    }
  }
}

function revealCurrentAnswer() {
  if (!els.questionDialog.open) return;
  if (!els.qAnswerCard.hidden) return;
  els.qAnswerCard.hidden = false;
  els.qRevealBtn.hidden = true;
  sound.playReveal();
}

// ---------------------------------------------------------------------------
// Final Question Flow (Wagers -> Question -> Evaluation)
// ---------------------------------------------------------------------------

function startEndgameFlow() {
  if (state.settings.finalEnabled && !state.finalQuestion.used) {
    openFinalDialog();
  } else if (needsTiebreaker(state)) {
    openTiebreakerDialog();
  } else {
    openPodiumDialog();
  }
}

function openFinalDialog() {
  finalWagersDraft = {};
  finalResultsDraft = {};
  for (const team of state.teams) {
    finalWagersDraft[team.id] = Math.min(200, getMaxWager(team.score, state.settings.finalFallbackMaxWager));
    finalResultsDraft[team.id] = 'correct';
  }

  els.finalStepPill.textContent = 'Schritt 1 von 3: Einsätze';
  els.finalStepWagers.hidden = false;
  els.finalStepQuestion.hidden = true;
  els.finalAnswerCard.hidden = true;
  els.finalEvalSection.hidden = true;
  els.finalRevealBtn.hidden = false;

  renderFinalWagers();
  if (!els.finalDialog.open) {
    els.finalDialog.showModal();
  }
}

function renderFinalWagers() {
  els.finalWagersList.replaceChildren();
  const floor = state.settings.finalFallbackMaxWager;

  for (const team of state.teams) {
    const maxW = getMaxWager(team.score, floor);
    const currentVal = clampWager(finalWagersDraft[team.id] ?? 0, team.score, floor);
    finalWagersDraft[team.id] = currentVal;

    const card = document.createElement('div');
    card.className = 'wager-card';
    card.style.setProperty('--team-color', team.color);

    const head = document.createElement('div');
    head.className = 'wager-head';
    const nameEl = document.createElement('span');
    nameEl.textContent = team.name;
    const scoreMeta = document.createElement('span');
    scoreMeta.className = 'meta-label';
    scoreMeta.textContent = `Stand: ${team.score} · Max: ${maxW}`;
    head.append(nameEl, scoreMeta);

    const controls = document.createElement('div');
    controls.className = 'wager-controls';

    const input = document.createElement('input');
    input.type = 'number';
    input.className = 'wager-input';
    input.min = '0';
    input.max = String(maxW);
    input.step = '50';
    input.value = String(currentVal);
    input.setAttribute('aria-label', `Einsatz für ${team.name}`);
    input.addEventListener('input', () => {
      finalWagersDraft[team.id] = clampWager(input.value, team.score, floor);
    });
    input.addEventListener('blur', () => {
      input.value = String(finalWagersDraft[team.id]);
    });

    const halfBtn = document.createElement('button');
    halfBtn.type = 'button';
    halfBtn.className = 'btn btn-small btn-ghost';
    halfBtn.textContent = '50 %';
    halfBtn.addEventListener('click', () => {
      const val = Math.round(maxW / 2);
      finalWagersDraft[team.id] = val;
      input.value = String(val);
    });

    const allInBtn = document.createElement('button');
    allInBtn.type = 'button';
    allInBtn.className = 'btn btn-small btn-gold';
    allInBtn.textContent = 'All-In';
    allInBtn.addEventListener('click', () => {
      finalWagersDraft[team.id] = maxW;
      input.value = String(maxW);
    });

    controls.append(input, halfBtn, allInBtn);
    card.append(head, controls);
    els.finalWagersList.appendChild(card);
  }
}

function proceedToFinalQuestion() {
  els.finalStepPill.textContent = 'Schritt 2 von 3: Finalfrage';
  els.finalStepWagers.hidden = true;
  els.finalStepQuestion.hidden = false;
  els.finalPromptDisplay.textContent = state.finalQuestion.prompt.trim()
    ? state.finalQuestion.prompt
    : '(Keine Finalfrage eingetragen — Lehrkraft stellt eine Frage mündlich oder im Setup ergänzen.)';
  els.finalAnswerDisplay.textContent = state.finalQuestion.answer.trim()
    ? state.finalQuestion.answer
    : '(Keine Musterlösung eingetragen)';
  sound.playOpen();
}

function revealFinalAnswerAndEval() {
  els.finalStepPill.textContent = 'Schritt 3 von 3: Auswertung';
  els.finalAnswerCard.hidden = false;
  els.finalRevealBtn.hidden = true;
  els.finalEvalSection.hidden = false;
  sound.playReveal();
  renderFinalEvaluation();
}

function renderFinalEvaluation() {
  els.finalEvalList.replaceChildren();
  for (const team of state.teams) {
    const wager = finalWagersDraft[team.id] ?? 0;
    const res = finalResultsDraft[team.id] === 'wrong' ? 'wrong' : 'correct';

    const card = document.createElement('div');
    card.className = 'eval-card';
    card.style.setProperty('--team-color', team.color);

    const head = document.createElement('div');
    head.className = 'wager-head';
    const nameEl = document.createElement('span');
    nameEl.textContent = team.name;
    const wagerSpan = document.createElement('span');
    wagerSpan.className = 'meta-label';
    wagerSpan.textContent = `Einsatz: ${wager} Pkt.`;
    head.append(nameEl, wagerSpan);

    const btns = document.createElement('div');
    btns.className = 'q-team-btns';

    const okBtn = document.createElement('button');
    okBtn.type = 'button';
    okBtn.className = `btn btn-small ${res === 'correct' ? 'btn-success' : 'btn-ghost'}`;
    okBtn.textContent = `✓ Richtig (+${wager})`;
    okBtn.setAttribute('aria-pressed', String(res === 'correct'));

    const badBtn = document.createElement('button');
    badBtn.type = 'button';
    badBtn.className = `btn btn-small ${res === 'wrong' ? 'btn-danger' : 'btn-ghost'}`;
    badBtn.textContent = `✗ Falsch (−${wager})`;
    badBtn.setAttribute('aria-pressed', String(res === 'wrong'));

    okBtn.addEventListener('click', () => {
      finalResultsDraft[team.id] = 'correct';
      renderFinalEvaluation();
    });
    badBtn.addEventListener('click', () => {
      finalResultsDraft[team.id] = 'wrong';
      renderFinalEvaluation();
    });

    btns.append(okBtn, badBtn);
    card.append(head, btns);
    els.finalEvalList.appendChild(card);
  }
}

// ---------------------------------------------------------------------------
// Tiebreaker & Podium
// ---------------------------------------------------------------------------

function openTiebreakerDialog() {
  const leaders = getTiedLeaders(state);
  const names = leaders.map((t) => `${t.name} (${t.score} Pkt.)`).join(' · ');
  els.tieLeadersIntro.textContent = `Aktueller Gleichstand auf Platz 1 zwischen: ${names}.`;

  const hasPrompt = Boolean(state.tiebreaker.prompt.trim());
  els.tiePromptDisplay.textContent = hasPrompt
    ? state.tiebreaker.prompt
    : 'Spontanes Stechen: Die Lehrkraft stellt den gleichauf liegenden Gruppen eine schnelle Schätz- oder Buzzer-Frage!';

  els.tieAnswerCard.hidden = true;
  if (state.tiebreaker.answer.trim()) {
    els.tieRevealBar.hidden = false;
    els.tieAnswerDisplay.textContent = state.tiebreaker.answer;
  } else {
    els.tieRevealBar.hidden = true;
  }

  els.tieWinnerButtons.replaceChildren();
  for (const team of leaders) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-gold btn-lg';
    btn.textContent = `🏆 ${team.name} gewinnt das Stechen`;
    btn.addEventListener('click', () => {
      commitState(resolveTiebreaker(state, team.id));
      els.tiebreakerDialog.close();
      openPodiumDialog();
    });
    els.tieWinnerButtons.appendChild(btn);
  }

  if (!els.tiebreakerDialog.open) {
    els.tiebreakerDialog.showModal();
  }
}

function openPodiumDialog() {
  const ranked = getRankedTeams(state);
  const topRank = ranked.filter((t) => t.rank === 1);

  els.podiumWinnerHero.replaceChildren();
  els.podiumWinnerHero.classList.remove('is-celebrating');
  void els.podiumWinnerHero.offsetWidth;
  els.podiumWinnerHero.classList.add('is-celebrating');

  const trophy = document.createElement('div');
  trophy.className = 'podium-trophy';
  trophy.setAttribute('aria-hidden', 'true');
  trophy.textContent = '🏆';

  const heroTitle = document.createElement('h2');
  heroTitle.className = 'podium-winner-name';
  heroTitle.textContent =
    topRank.length > 1
      ? `Geteilter Sieg: ${topRank.map((t) => t.name).join(' & ')}`
      : `Sieger: ${topRank[0]?.name || '—'}`;

  const heroSub = document.createElement('p');
  heroSub.className = 'podium-winner-sub';
  const tieNote = topRank[0]?.wonTiebreaker ? ' (Entscheidung im Stechen!)' : '';
  heroSub.textContent = `${topRank[0]?.score ?? 0} Punkte${tieNote}`;

  els.podiumWinnerHero.append(trophy, heroTitle, heroSub);

  els.podiumRankingList.replaceChildren();
  const medals = ['🥇', '🥈', '🥉'];
  for (const entry of ranked) {
    const li = document.createElement('li');
    li.className = 'podium-rank-row';
    li.style.setProperty('--team-color', entry.color);

    const left = document.createElement('div');
    left.className = 'podium-rank-left';
    const num = document.createElement('span');
    num.className = 'podium-rank-num';
    num.textContent = medals[entry.rank - 1] || `${entry.rank}.`;
    const name = document.createElement('span');
    name.textContent = entry.name + (entry.wonTiebreaker ? ' (Stechen)' : '');
    left.append(num, name);

    const score = document.createElement('span');
    score.className = 'podium-rank-score';
    score.textContent = `${entry.score} Pkt.`;

    li.append(left, score);
    els.podiumRankingList.appendChild(li);
  }

  sound.playFanfare();
  if (!els.podiumDialog.open) {
    els.podiumDialog.showModal();
  }
}

// ---------------------------------------------------------------------------
// Setup & Editor Modal
// ---------------------------------------------------------------------------

function markSetupDirty() {
  setupDirty = true;
  confirmDiscardArmed = false;
  els.setupDirtyMsg.classList.remove('is-visible');
  els.setupCancelBtn.removeAttribute('aria-describedby');
}

function openSetupDialog(initialTab = 'teams') {
  draftState = cloneState(state);
  setupDirty = false;
  confirmDiscardArmed = false;
  els.setupDirtyMsg.classList.remove('is-visible');
  els.setupCancelBtn.removeAttribute('aria-describedby');
  els.importErrorMsg.hidden = true;
  els.shareLinkInfo.textContent = '';
  editorSelectedCell = { catIdx: 0, qIdx: 0 };

  switchSetupTab(initialTab);
  renderSetupAll();

  if (!els.setupDialog.open) {
    els.setupDialog.showModal();
  }
}

function switchSetupTab(tabName) {
  for (const btn of els.setupDialog.querySelectorAll('.tab-btn')) {
    const active = btn.dataset.tab === tabName;
    btn.setAttribute('aria-selected', String(active));
  }
  for (const panel of els.setupDialog.querySelectorAll('.tab-panel')) {
    const active = panel.id === `tab-panel-${tabName}`;
    panel.hidden = !active;
  }
}

function renderSetupAll() {
  if (!draftState) return;
  els.setupBoardTitle.value = draftState.title;
  renderSetupTeams();
  renderSetupBoardMatrix();
  renderSetupCellDetail();
  renderSetupRules();
}

function renderSetupTeams() {
  els.setupTeamsList.replaceChildren();
  els.setupAddTeamBtn.disabled = draftState.teams.length >= MAX_TEAMS;

  draftState.teams.forEach((team, idx) => {
    const row = document.createElement('div');
    row.className = 'setup-team-row';

    const colorInput = document.createElement('input');
    colorInput.type = 'color';
    colorInput.value = team.color;
    colorInput.setAttribute('aria-label', `Farbe für ${team.name}`);
    colorInput.addEventListener('input', () => {
      team.color = colorInput.value;
      markSetupDirty();
    });

    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.value = team.name;
    nameInput.maxLength = 40;
    nameInput.setAttribute('aria-label', `Name für Gruppe ${idx + 1}`);
    nameInput.addEventListener('input', () => {
      team.name = nameInput.value;
      markSetupDirty();
    });

    const scoreInput = document.createElement('input');
    scoreInput.type = 'number';
    scoreInput.className = 'setup-team-score';
    scoreInput.step = '50';
    scoreInput.value = String(team.score);
    scoreInput.setAttribute('aria-label', `Punktestand für ${team.name}`);
    scoreInput.addEventListener('input', () => {
      const n = Number(scoreInput.value);
      if (Number.isFinite(n)) {
        team.score = Math.trunc(n);
        markSetupDirty();
      }
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-small btn-danger';
    delBtn.textContent = '✕';
    delBtn.title = 'Gruppe entfernen';
    delBtn.setAttribute('aria-label', `${team.name} entfernen`);
    delBtn.disabled = draftState.teams.length <= MIN_TEAMS;
    delBtn.addEventListener('click', () => {
      draftState.teams.splice(idx, 1);
      markSetupDirty();
      renderSetupTeams();
    });

    row.append(colorInput, nameInput, scoreInput, delBtn);
    els.setupTeamsList.appendChild(row);
  });
}

function resizeDraftTeams(targetCount) {
  const count = Math.min(MAX_TEAMS, Math.max(MIN_TEAMS, targetCount));
  while (draftState.teams.length < count) {
    draftState.teams.push(createDefaultTeam(draftState.teams.length, {
      id: `team-${Date.now().toString(36)}-${draftState.teams.length}`,
      color: TEAM_PALETTE[draftState.teams.length % TEAM_PALETTE.length],
    }));
  }
  if (draftState.teams.length > count) {
    draftState.teams.length = count;
  }
  markSetupDirty();
  renderSetupTeams();
}

function resizeDraftGrid(newCols, newRows) {
  const cols = Math.min(MAX_CATEGORIES, Math.max(MIN_CATEGORIES, newCols));
  const rows = Math.min(MAX_ROWS, Math.max(MIN_ROWS, newRows));

  while (draftState.categories.length < cols) {
    const idx = draftState.categories.length;
    draftState.categories.push({
      id: `cat-${Date.now().toString(36)}-${idx}`,
      title: `Kategorie ${idx + 1}`,
      questions: Array.from({ length: rows }, (__, r) =>
        createEmptyQuestion(DEFAULT_ROW_POINTS[r] ?? (r + 1) * 100)
      ),
    });
  }
  if (draftState.categories.length > cols) {
    draftState.categories.length = cols;
  }

  for (const cat of draftState.categories) {
    while (cat.questions.length < rows) {
      const r = cat.questions.length;
      cat.questions.push(createEmptyQuestion(DEFAULT_ROW_POINTS[r] ?? (r + 1) * 100));
    }
    if (cat.questions.length > rows) {
      cat.questions.length = rows;
    }
  }

  editorSelectedCell.catIdx = Math.min(editorSelectedCell.catIdx, cols - 1);
  editorSelectedCell.qIdx = Math.min(editorSelectedCell.qIdx, rows - 1);
  markSetupDirty();
  renderSetupBoardMatrix();
  renderSetupCellDetail();
}

function renderSetupBoardMatrix() {
  const cols = draftState.categories.length;
  const rows = draftState.categories[0]?.questions.length || 5;
  els.setupCatCount.value = String(cols);
  els.setupRowCount.value = String(rows);

  els.editorMiniGrid.style.setProperty('--cols', String(cols));
  els.editorMiniGrid.replaceChildren();

  for (let c = 0; c < cols; c++) {
    const cat = draftState.categories[c];
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'editor-cat-input';
    input.value = cat.title;
    input.maxLength = 40;
    input.setAttribute('aria-label', `Kategorie ${c + 1}`);
    input.addEventListener('input', () => {
      cat.title = input.value;
      markSetupDirty();
      if (editorSelectedCell.catIdx === c) {
        updateEditorCellHeading();
      }
    });
    els.editorMiniGrid.appendChild(input);
  }

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const q = draftState.categories[c].questions[r];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'editor-cell-btn';
      if (editorSelectedCell.catIdx === c && editorSelectedCell.qIdx === r) {
        btn.classList.add('is-selected');
      }
      if (q.prompt.trim() && q.answer.trim()) {
        btn.classList.add('has-content');
      }
      btn.textContent = String(q.points);
      btn.addEventListener('click', () => {
        editorSelectedCell = { catIdx: c, qIdx: r };
        renderSetupBoardMatrix();
        renderSetupCellDetail();
      });
      els.editorMiniGrid.appendChild(btn);
    }
  }
}

function updateEditorCellHeading() {
  const cat = draftState.categories[editorSelectedCell.catIdx];
  const q = cat?.questions?.[editorSelectedCell.qIdx];
  if (!cat || !q) return;
  els.editorCellHeading.textContent = `${cat.title || 'Kategorie'} · ${q.points} Punkte`;
}

function renderSetupCellDetail() {
  const { catIdx, qIdx } = editorSelectedCell;
  const q = draftState.categories[catIdx]?.questions?.[qIdx];
  if (!q) return;
  updateEditorCellHeading();
  els.editorQPoints.value = String(q.points);
  els.editorQPrompt.value = q.prompt;
  els.editorQAnswer.value = q.answer;
  els.editorQHint.value = q.hint || '';
}

function renderSetupRules() {
  els.setupPenaltySelect.value = draftState.settings.wrongAnswerPenalty;
  els.setupTimerSelect.value = String(draftState.settings.timerSeconds);
  els.setupTiebreakerToggle.checked = draftState.settings.autoTiebreaker;
  els.setupFinalToggle.checked = draftState.settings.finalEnabled;
  els.setupFinalFloor.value = String(draftState.settings.finalFallbackMaxWager);
  els.setupFinalPrompt.value = draftState.finalQuestion.prompt;
  els.setupFinalAnswer.value = draftState.finalQuestion.answer;
  els.setupTiePrompt.value = draftState.tiebreaker.prompt;
  els.setupTieAnswer.value = draftState.tiebreaker.answer;
}

function attemptCancelSetup() {
  if (!setupDirty || confirmDiscardArmed) {
    els.setupDialog.close();
    return;
  }
  confirmDiscardArmed = true;
  els.setupDirtyMsg.classList.add('is-visible');
  els.setupCancelBtn.setAttribute('aria-describedby', 'setup-dirty-msg');
}

// ---------------------------------------------------------------------------
// Presets Dialog
// ---------------------------------------------------------------------------

function openPresetsDialog() {
  els.presetsList.replaceChildren();
  for (const preset of PRESET_LIST) {
    const card = document.createElement('div');
    card.className = 'preset-card';

    const info = document.createElement('div');
    const title = document.createElement('h2');
    title.textContent = preset.label;
    const desc = document.createElement('p');
    desc.textContent = preset.description;
    info.append(title, desc);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-primary';
    btn.textContent = 'Laden';
    btn.addEventListener('click', () => {
      commitState(preset.build());
      els.presetsDialog.close();
      showToast(`Vorlage geladen: ${preset.badge}`);
    });

    card.append(info, btn);
    els.presetsList.appendChild(card);
  }
  if (!els.presetsDialog.open) {
    els.presetsDialog.showModal();
  }
}

// ---------------------------------------------------------------------------
// iPad Buzzer QR Dialog
// ---------------------------------------------------------------------------

let buzzerQrMode = 'buzzin'; // 'buzzin' | 'local'
let selectedBuzzerTeamIdx = null; // null = generic buzzer.html

function getBuzzerTargetUrl() {
  if (buzzerQrMode === 'buzzin') {
    const raw = els.buzzinCustomUrl.value.trim();
    if (raw) {
      try {
        const parsed = new URL(raw.startsWith('http') ? raw : `https://${raw}`);
        return parsed.href;
      } catch {
        return raw;
      }
    }
    return 'https://buzzin.live';
  }

  const base = new URL('./buzzer.html', window.location.href);
  if (selectedBuzzerTeamIdx !== null) {
    const team = state.teams[selectedBuzzerTeamIdx];
    base.searchParams.set('team', String(selectedBuzzerTeamIdx + 1));
    if (team?.name) {
      base.searchParams.set('name', team.name);
    }
  }
  return base.href;
}

function renderBuzzerQrModal() {
  const isBuzzin = buzzerQrMode === 'buzzin';

  els.buzzerModeBuzzinBtn.className = `btn btn-small ${isBuzzin ? 'btn-primary' : 'btn-ghost'}`;
  els.buzzerModeLocalBtn.className = `btn btn-small ${!isBuzzin ? 'btn-primary' : 'btn-ghost'}`;

  els.buzzinUrlBox.hidden = !isBuzzin;
  els.buzzerQrTeamPills.hidden = isBuzzin;
  els.buzzerTeamNamesBox.hidden = !isBuzzin;

  if (isBuzzin) {
    els.buzzerModeDesc.textContent =
      'SuS scannen den QR-Code mit der iPad-Kamera, geben deinen Spielcode von buzzin.live ein (oder du fügst den Raum-Link oben ein) und benennen sich exakt nach ihrer Tischgruppe. Das erste Buzzern sperrt automatisch alle anderen iPads.';
    els.openBuzzerTabLink.textContent = 'buzzin.live öffnen';

    els.buzzerTeamNamesHint.replaceChildren();
    for (const team of state.teams) {
      const li = document.createElement('li');
      li.className = 'buzzer-name-chip';
      li.style.setProperty('--team-color', team.color);
      const dot = document.createElement('span');
      dot.className = 'team-dot';
      dot.setAttribute('aria-hidden', 'true');
      const txt = document.createElement('span');
      txt.textContent = team.name;
      li.append(dot, txt);
      els.buzzerTeamNamesHint.appendChild(li);
    }
  } else {
    els.buzzerModeDesc.textContent =
      'Funktioniert 100 % offline ohne fremden Server (jedes iPad blitzt auf und spielt einen eigenen Gruppenton).';
    els.openBuzzerTabLink.textContent = 'Im neuen Tab testen';

    els.buzzerQrTeamPills.replaceChildren();
    const makePill = (label, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      const isActive = selectedBuzzerTeamIdx === idx;
      btn.className = `btn btn-small ${isActive ? 'btn-primary' : 'btn-ghost'}`;
      btn.textContent = label;
      btn.addEventListener('click', () => {
        selectedBuzzerTeamIdx = idx;
        renderBuzzerQrModal();
      });
      return btn;
    };
    els.buzzerQrTeamPills.appendChild(makePill('Freie Gruppenwahl', null));
    state.teams.forEach((team, idx) => {
      els.buzzerQrTeamPills.appendChild(makePill(team.name, idx));
    });
  }

  const url = getBuzzerTargetUrl();
  els.buzzerQrUrl.textContent = url;
  els.openBuzzerTabLink.href = url;
  try {
    els.buzzerQrSvg.innerHTML = renderQrSvg(url, { sizePx: 200, quiet: 3 });
  } catch {
    els.buzzerQrSvg.textContent = 'QR-Code für diese URL nicht verfügbar — bitte Link kopieren.';
  }
}

function openBuzzerQrDialog() {
  selectedBuzzerTeamIdx = null;
  renderBuzzerQrModal();
  if (!els.buzzerQrDialog.open) {
    els.buzzerQrDialog.showModal();
  }
}

// ---------------------------------------------------------------------------
// Light-dismiss Safari fallback + Global Event Wiring
// ---------------------------------------------------------------------------

function setupDialogFallbacks() {
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const outside = (e, dialog) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
      let pressedOutside = false;
      dialog.addEventListener('pointerdown', (e) => {
        pressedOutside = outside(e, dialog);
      });
      dialog.addEventListener('pointerup', (e) => {
        if (pressedOutside && outside(e, dialog)) {
          dialog.close();
        }
      });
    }
  }

  for (const closeBtn of document.querySelectorAll('[data-close-dialog]')) {
    closeBtn.addEventListener('click', () => {
      const target = $(closeBtn.dataset.closeDialog);
      if (target?.open) target.close();
    });
  }
}

function wireEvents() {
  setupDialogFallbacks();

  // Topbar
  els.openBuzzerQrBtn.addEventListener('click', openBuzzerQrDialog);
  els.openPresetsBtn.addEventListener('click', openPresetsDialog);
  els.openSetupBtn.addEventListener('click', () => openSetupDialog('teams'));
  els.soundToggleBtn.addEventListener('click', () => {
    const next = cloneState(state);
    next.settings.soundEnabled = !next.settings.soundEnabled;
    commitState(next);
    showToast(next.settings.soundEnabled ? 'Ton aktiviert' : 'Ton stummgeschaltet');
  });
  els.resetBoardBtn.addEventListener('click', () => {
    commitState(resetBoardProgress(state, { resetScores: true }));
    showToast('Punktestände und Spielfelder wurden zurückgesetzt.');
  });
  els.finishRoundBtn.addEventListener('click', startEndgameFlow);
  els.bannerContinueBtn.addEventListener('click', startEndgameFlow);

  // Question Dialog
  els.qCloseBtn.addEventListener('click', () => {
    stopQuestionTimer();
    els.questionDialog.close();
  });
  els.questionDialog.addEventListener('close', () => {
    stopQuestionTimer();
    activeQuestionCoords = null;
  });
  els.qHintBtn.addEventListener('click', () => {
    els.qHintText.hidden = false;
    els.qHintBtn.hidden = true;
  });
  els.qRevealBtn.addEventListener('click', revealCurrentAnswer);
  els.qTimerToggleBtn.addEventListener('click', toggleQuestionTimer);
  els.qTimerResetBtn.addEventListener('click', resetQuestionTimer);
  els.qResolveNoneBtn.addEventListener('click', () => {
    if (!activeQuestionCoords) return;
    const { catIdx, qIdx } = activeQuestionCoords;
    stopQuestionTimer();
    commitState(resolveQuestionWithoutPoints(state, catIdx, qIdx));
    els.questionDialog.close();
  });
  els.qReopenBtn.addEventListener('click', () => {
    if (!activeQuestionCoords) return;
    const { catIdx, qIdx } = activeQuestionCoords;
    commitState(reopenQuestion(state, catIdx, qIdx, { revertPoints: true }));
    renderQuestionModalContent({ resetReveal: true });
    showToast('Feld wieder freigegeben und Punkte korrigiert.');
  });

  // Keyboard shortcut inside Question Dialog (Space / L reveals answer)
  document.addEventListener('keydown', (e) => {
    if (!els.questionDialog.open) return;
    if (e.target && ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(e.target.tagName)) {
      if (e.target.tagName === 'BUTTON' && e.code === 'Space') return;
    }
    if (e.code === 'Space' || e.key === 'l' || e.key === 'L') {
      if (els.qAnswerCard.hidden) {
        e.preventDefault();
        revealCurrentAnswer();
      }
    }
  });

  // Setup Dialog Tabs & Dirty Guard
  for (const tabBtn of els.setupDialog.querySelectorAll('.tab-btn')) {
    tabBtn.addEventListener('click', () => switchSetupTab(tabBtn.dataset.tab));
  }
  els.setupDialog.addEventListener('cancel', (e) => {
    if (setupDirty && !confirmDiscardArmed) {
      e.preventDefault();
      attemptCancelSetup();
    }
  });
  els.setupCancelBtn.addEventListener('click', attemptCancelSetup);
  els.setupSaveBtn.addEventListener('click', () => {
    commitState(draftState);
    setupDirty = false;
    els.setupDialog.close();
    showToast('Änderungen übernommen.');
  });

  // Setup Tab 1: Teams
  els.setupBoardTitle.addEventListener('input', () => {
    draftState.title = els.setupBoardTitle.value;
    markSetupDirty();
  });
  els.setupAddTeamBtn.addEventListener('click', () => resizeDraftTeams(draftState.teams.length + 1));
  for (const btn of els.setupDialog.querySelectorAll('[data-team-count]')) {
    btn.addEventListener('click', () => resizeDraftTeams(Number(btn.dataset.teamCount)));
  }

  // Setup Tab 2: Board Matrix & Detail
  els.setupCatCount.addEventListener('change', () => {
    resizeDraftGrid(Number(els.setupCatCount.value), draftState.categories[0].questions.length);
  });
  els.setupRowCount.addEventListener('change', () => {
    resizeDraftGrid(draftState.categories.length, Number(els.setupRowCount.value));
  });
  els.scale100Btn.addEventListener('click', () => {
    for (const cat of draftState.categories) {
      cat.questions.forEach((q, r) => {
        q.points = (r + 1) * 100;
      });
    }
    markSetupDirty();
    renderSetupBoardMatrix();
    renderSetupCellDetail();
  });
  els.scale200Btn.addEventListener('click', () => {
    for (const cat of draftState.categories) {
      cat.questions.forEach((q, r) => {
        q.points = (r + 1) * 200;
      });
    }
    markSetupDirty();
    renderSetupBoardMatrix();
    renderSetupCellDetail();
  });

  for (const inputEl of [els.editorQPrompt, els.editorQAnswer, els.editorQHint]) {
    inputEl.addEventListener('focus', () => {
      lastFocusedEditorInput = inputEl;
    });
  }

  for (const symBtn of els.setupDialog.querySelectorAll('.sym-btn')) {
    symBtn.addEventListener('click', () => {
      const target = lastFocusedEditorInput || els.editorQPrompt;
      const sym = symBtn.dataset.sym || '';
      const start = target.selectionStart ?? target.value.length;
      const end = target.selectionEnd ?? target.value.length;
      target.value = target.value.slice(0, start) + sym + target.value.slice(end);
      target.selectionStart = target.selectionEnd = start + sym.length;
      target.dispatchEvent(new Event('input', { bubbles: true }));
      target.focus();
    });
  }

  els.editorQPoints.addEventListener('input', () => {
    const { catIdx, qIdx } = editorSelectedCell;
    const q = draftState.categories[catIdx]?.questions?.[qIdx];
    const val = Number(els.editorQPoints.value);
    if (q && Number.isFinite(val) && val >= 10) {
      q.points = Math.trunc(val);
      markSetupDirty();
      renderSetupBoardMatrix();
      updateEditorCellHeading();
    }
  });
  els.editorQPrompt.addEventListener('input', () => {
    const { catIdx, qIdx } = editorSelectedCell;
    draftState.categories[catIdx].questions[qIdx].prompt = els.editorQPrompt.value;
    markSetupDirty();
    renderSetupBoardMatrix();
  });
  els.editorQAnswer.addEventListener('input', () => {
    const { catIdx, qIdx } = editorSelectedCell;
    draftState.categories[catIdx].questions[qIdx].answer = els.editorQAnswer.value;
    markSetupDirty();
    renderSetupBoardMatrix();
  });
  els.editorQHint.addEventListener('input', () => {
    const { catIdx, qIdx } = editorSelectedCell;
    draftState.categories[catIdx].questions[qIdx].hint = els.editorQHint.value;
    markSetupDirty();
  });

  els.editorNextCellBtn.addEventListener('click', () => {
    const cols = draftState.categories.length;
    const rows = draftState.categories[0].questions.length;
    let { catIdx, qIdx } = editorSelectedCell;
    qIdx += 1;
    if (qIdx >= rows) {
      qIdx = 0;
      catIdx = (catIdx + 1) % cols;
    }
    editorSelectedCell = { catIdx, qIdx };
    renderSetupBoardMatrix();
    renderSetupCellDetail();
    els.editorQPrompt.focus();
  });

  // Setup Tab 3: Rules, Finale & Tiebreaker
  els.setupPenaltySelect.addEventListener('change', () => {
    draftState.settings.wrongAnswerPenalty = els.setupPenaltySelect.value === 'zero' ? 'zero' : 'deduct';
    markSetupDirty();
  });
  els.setupTimerSelect.addEventListener('change', () => {
    draftState.settings.timerSeconds = Math.max(0, Math.trunc(Number(els.setupTimerSelect.value) || 0));
    markSetupDirty();
  });
  els.setupTiebreakerToggle.addEventListener('change', () => {
    draftState.settings.autoTiebreaker = els.setupTiebreakerToggle.checked;
    markSetupDirty();
  });
  els.setupFinalToggle.addEventListener('change', () => {
    draftState.settings.finalEnabled = els.setupFinalToggle.checked;
    markSetupDirty();
  });
  els.setupFinalFloor.addEventListener('input', () => {
    const val = Number(els.setupFinalFloor.value);
    if (Number.isFinite(val) && val >= 100) {
      draftState.settings.finalFallbackMaxWager = Math.trunc(val);
      markSetupDirty();
    }
  });
  els.setupFinalPrompt.addEventListener('input', () => {
    draftState.finalQuestion.prompt = els.setupFinalPrompt.value;
    markSetupDirty();
  });
  els.setupFinalAnswer.addEventListener('input', () => {
    draftState.finalQuestion.answer = els.setupFinalAnswer.value;
    markSetupDirty();
  });
  els.setupTiePrompt.addEventListener('input', () => {
    draftState.tiebreaker.prompt = els.setupTiePrompt.value;
    markSetupDirty();
  });
  els.setupTieAnswer.addEventListener('input', () => {
    draftState.tiebreaker.answer = els.setupTieAnswer.value;
    markSetupDirty();
  });

  // Setup Tab 4: JSON Export / Import & URL Share
  els.exportJsonBtn.addEventListener('click', () => {
    const json = serializeBoardForExport(draftState, { includeProgress: false });
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = makeExportFilename(draftState.title);
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('JSON-Board heruntergeladen.');
  });

  els.importJsonInput.addEventListener('change', async () => {
    els.importErrorMsg.hidden = true;
    const file = els.importJsonInput.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      draftState = parseImportedBoard(text);
      setupDirty = true;
      renderSetupAll();
      showToast('JSON-Board geladen — „Übernehmen“ zum Aktivieren.');
    } catch (err) {
      els.importErrorMsg.textContent = err instanceof Error ? err.message : 'Import fehlgeschlagen.';
      els.importErrorMsg.hidden = false;
    } finally {
      els.importJsonInput.value = '';
    }
  });

  els.copyShareLinkBtn.addEventListener('click', async () => {
    try {
      const { hash, length, isLong } = await encodeBoardToHash(draftState);
      const baseUrl = window.location.href.split('#')[0];
      const fullUrl = `${baseUrl}${hash}`;
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(fullUrl);
        showToast('Share-Link in die Zwischenablage kopiert!');
      } else {
        window.prompt('Share-Link kopieren:', fullUrl);
      }
      els.shareLinkInfo.textContent = isLong
        ? `Linklänge: ${length} Zeichen (sehr lang — für QR-Codes empfiehlt sich bei großen Boards der JSON-Export).`
        : `Linklänge: ${length} Zeichen — bereit zum Einfügen als Lesezeichen oder Link.`;
    } catch (err) {
      els.shareLinkInfo.textContent =
        err instanceof Error ? err.message : 'Link konnte nicht erzeugt werden.';
    }
  });

  // Final Dialog
  els.finalCloseBtn.addEventListener('click', () => els.finalDialog.close());
  els.finalToQuestionBtn.addEventListener('click', proceedToFinalQuestion);
  els.finalRevealBtn.addEventListener('click', revealFinalAnswerAndEval);
  els.finalApplyBtn.addEventListener('click', () => {
    commitState(applyFinalResults(state, finalWagersDraft, finalResultsDraft));
    els.finalDialog.close();
    if (needsTiebreaker(state)) {
      openTiebreakerDialog();
    } else {
      openPodiumDialog();
    }
  });

  // Tiebreaker Dialog
  els.tieRevealBtn.addEventListener('click', () => {
    els.tieAnswerCard.hidden = false;
    els.tieRevealBar.hidden = true;
    sound.playReveal();
  });
  els.tiebreakerSkipBtn.addEventListener('click', () => {
    els.tiebreakerDialog.close();
    openPodiumDialog();
  });

  // Podium Dialog
  els.podiumReplayBtn.addEventListener('click', () => {
    commitState(resetBoardProgress(state, { resetScores: true }));
    els.podiumDialog.close();
    showToast('Neues Spiel gestartet!');
  });
  els.podiumPresetsBtn.addEventListener('click', () => {
    els.podiumDialog.close();
    openPresetsDialog();
  });

  els.buzzerModeBuzzinBtn.addEventListener('click', () => {
    buzzerQrMode = 'buzzin';
    renderBuzzerQrModal();
  });
  els.buzzerModeLocalBtn.addEventListener('click', () => {
    buzzerQrMode = 'local';
    renderBuzzerQrModal();
  });
  els.buzzinCustomUrl.addEventListener('input', renderBuzzerQrModal);

  els.copyBuzzerUrlBtn.addEventListener('click', async () => {
    const url = getBuzzerTargetUrl();
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url);
      showToast('Buzzer-Link kopiert!');
    } else {
      window.prompt('Buzzer-Link kopieren:', url);
    }
  });
}

async function init() {
  wireEvents();

  // Priority 1: URL hash board (#b=...)
  if (window.location.hash && window.location.hash.startsWith('#b=')) {
    try {
      const shared = await decodeBoardFromHash(window.location.hash);
      if (shared) {
        commitState(shared);
        showToast(`Geteiltes Board geladen: ${shared.title}`);
        return;
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Share-Link konnte nicht geladen werden.');
    }
  }

  // Priority 2: localStorage
  const stored = loadFromStorage();
  if (stored) {
    commitState(stored, { persist: false });
    return;
  }

  // Priority 3: Built-in default preset
  commitState(PRESET_LIST[0].build(), { persist: true });
}

init();
