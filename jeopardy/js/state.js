/**
 * Pure state schema, validation, scoring, final wager, and tiebreaker logic
 * for Schuljeopardy. Zero DOM dependencies so it can be unit-tested in Node.
 */

export const SCHEMA_VERSION = 1;
export const STORAGE_KEY = 'schuljeopardy.state.v1';

export const MIN_TEAMS = 2;
export const MAX_TEAMS = 8;
export const MIN_CATEGORIES = 3;
export const MAX_CATEGORIES = 6;
export const MIN_ROWS = 3;
export const MAX_ROWS = 5;

export const DEFAULT_ROW_POINTS = [100, 200, 300, 400, 500];

export const TEAM_PALETTE = [
  '#38bdf8', // Sky
  '#f59e0b', // Amber/Gold
  '#34d399', // Emerald
  '#a78bfa', // Violet
  '#fb7185', // Rose
  '#22d3ee', // Cyan
  '#fb923c', // Orange
  '#c084fc', // Purple
];

export const DEFAULT_SETTINGS = Object.freeze({
  wrongAnswerPenalty: 'deduct', // 'deduct' | 'zero'
  timerSeconds: 0, // 0 = off
  soundEnabled: true,
  finalEnabled: true,
  autoTiebreaker: true,
  finalFallbackMaxWager: 500,
});

function makeId(prefix) {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

export function cloneState(state) {
  if (typeof structuredClone === 'function') {
    return structuredClone(state);
  }
  return JSON.parse(JSON.stringify(state));
}

export function createDefaultTeam(index, overrides = {}) {
  const color = overrides.color || TEAM_PALETTE[index % TEAM_PALETTE.length];
  return {
    id: typeof overrides.id === 'string' && overrides.id.trim() ? overrides.id.trim() : `team-${index + 1}`,
    name: typeof overrides.name === 'string' && overrides.name.trim()
      ? overrides.name.trim()
      : `Tischgruppe ${index + 1}`,
    color,
    score: Number.isFinite(Number(overrides.score)) ? Math.trunc(Number(overrides.score)) : 0,
  };
}

export function createEmptyQuestion(points = 100, overrides = {}) {
  const numericPoints = Number.isFinite(Number(overrides.points))
    ? Math.max(10, Math.trunc(Number(overrides.points)))
    : Math.max(10, Math.trunc(Number(points) || 100));

  const adjustments = {};
  if (overrides.adjustments && typeof overrides.adjustments === 'object') {
    for (const [tid, delta] of Object.entries(overrides.adjustments)) {
      if (Number.isFinite(Number(delta)) && Number(delta) !== 0) {
        adjustments[tid] = Math.trunc(Number(delta));
      }
    }
  }

  return {
    id: typeof overrides.id === 'string' && overrides.id.trim() ? overrides.id.trim() : makeId('q'),
    points: numericPoints,
    prompt: typeof overrides.prompt === 'string' ? overrides.prompt : '',
    answer: typeof overrides.answer === 'string' ? overrides.answer : '',
    hint: typeof overrides.hint === 'string' ? overrides.hint : '',
    used: Boolean(overrides.used),
    awardedTeamId: typeof overrides.awardedTeamId === 'string' && overrides.awardedTeamId ? overrides.awardedTeamId : null,
    missedTeamIds: Array.isArray(overrides.missedTeamIds)
      ? Array.from(new Set(overrides.missedTeamIds.filter((id) => typeof id === 'string' && id)))
      : [],
    adjustments,
  };
}

export function createEmptyBoard({
  title = 'Neues Schuljeopardy',
  categoryCount = 5,
  rowCount = 5,
  teamCount = 4,
  rowPoints = DEFAULT_ROW_POINTS,
} = {}) {
  const cols = Math.min(MAX_CATEGORIES, Math.max(MIN_CATEGORIES, Math.trunc(categoryCount)));
  const rows = Math.min(MAX_ROWS, Math.max(MIN_ROWS, Math.trunc(rowCount)));
  const teamsLen = Math.min(MAX_TEAMS, Math.max(MIN_TEAMS, Math.trunc(teamCount)));

  const teams = Array.from({ length: teamsLen }, (_, i) => createDefaultTeam(i));
  const categories = Array.from({ length: cols }, (_, cIdx) => ({
    id: `cat-${cIdx + 1}`,
    title: `Kategorie ${cIdx + 1}`,
    questions: Array.from({ length: rows }, (__, rIdx) =>
      createEmptyQuestion(rowPoints[rIdx] ?? (rIdx + 1) * 100)
    ),
  }));

  return normalizeState({
    schemaVersion: SCHEMA_VERSION,
    title,
    settings: { ...DEFAULT_SETTINGS },
    teams,
    categories,
    finalQuestion: {
      prompt: '',
      answer: '',
      wagers: {},
      results: {},
      used: false,
    },
    tiebreaker: {
      prompt: '',
      answer: '',
      winnerTeamId: null,
      used: false,
    },
    phase: 'board',
    activeTeamId: teams[0].id,
  });
}

export function normalizeState(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};

  // 1. Settings
  const rawSettings = src.settings && typeof src.settings === 'object' ? src.settings : {};
  const fallbackWager = Number.isFinite(Number(rawSettings.finalFallbackMaxWager))
    ? Math.max(100, Math.min(10000, Math.trunc(Number(rawSettings.finalFallbackMaxWager))))
    : DEFAULT_SETTINGS.finalFallbackMaxWager;

  const timerVal = Number.isFinite(Number(rawSettings.timerSeconds))
    ? Math.max(0, Math.min(300, Math.trunc(Number(rawSettings.timerSeconds))))
    : DEFAULT_SETTINGS.timerSeconds;

  const settings = {
    wrongAnswerPenalty: rawSettings.wrongAnswerPenalty === 'zero' ? 'zero' : 'deduct',
    timerSeconds: timerVal,
    soundEnabled: rawSettings.soundEnabled !== undefined ? Boolean(rawSettings.soundEnabled) : DEFAULT_SETTINGS.soundEnabled,
    finalEnabled: rawSettings.finalEnabled !== undefined ? Boolean(rawSettings.finalEnabled) : DEFAULT_SETTINGS.finalEnabled,
    autoTiebreaker: rawSettings.autoTiebreaker !== undefined ? Boolean(rawSettings.autoTiebreaker) : DEFAULT_SETTINGS.autoTiebreaker,
    finalFallbackMaxWager: fallbackWager,
  };

  // 2. Teams (2..8)
  const rawTeams = Array.isArray(src.teams) ? src.teams.slice(0, MAX_TEAMS) : [];
  const usedTeamIds = new Set();
  const teams = [];
  for (let i = 0; i < rawTeams.length; i++) {
    const t = createDefaultTeam(i, rawTeams[i] || {});
    while (usedTeamIds.has(t.id)) {
      t.id = makeId('team');
    }
    usedTeamIds.add(t.id);
    teams.push(t);
  }
  while (teams.length < MIN_TEAMS) {
    const t = createDefaultTeam(teams.length);
    while (usedTeamIds.has(t.id)) {
      t.id = makeId('team');
    }
    usedTeamIds.add(t.id);
    teams.push(t);
  }

  // 3. Categories (3..6) and uniform rows (3..5)
  const rawCats = Array.isArray(src.categories) ? src.categories.slice(0, MAX_CATEGORIES) : [];
  let rowCount = MIN_ROWS;
  if (rawCats.length > 0) {
    const maxLen = Math.max(...rawCats.map((c) => (Array.isArray(c?.questions) ? c.questions.length : 0)));
    rowCount = Math.min(MAX_ROWS, Math.max(MIN_ROWS, maxLen));
  } else {
    rowCount = 5;
  }

  const usedCatIds = new Set();
  const categories = [];
  const catCount = Math.min(MAX_CATEGORIES, Math.max(MIN_CATEGORIES, rawCats.length || 5));

  for (let c = 0; c < catCount; c++) {
    const rawCat = rawCats[c] && typeof rawCats[c] === 'object' ? rawCats[c] : {};
    let catId = typeof rawCat.id === 'string' && rawCat.id.trim() ? rawCat.id.trim() : `cat-${c + 1}`;
    while (usedCatIds.has(catId)) {
      catId = makeId('cat');
    }
    usedCatIds.add(catId);

    const rawQs = Array.isArray(rawCat.questions) ? rawCat.questions : [];
    const questions = [];
    for (let r = 0; r < rowCount; r++) {
      const defaultPts = DEFAULT_ROW_POINTS[r] ?? (r + 1) * 100;
      const q = createEmptyQuestion(defaultPts, rawQs[r] || {});
      // Ensure references point to valid teams
      if (q.awardedTeamId && !usedTeamIds.has(q.awardedTeamId)) {
        q.awardedTeamId = null;
      }
      q.missedTeamIds = q.missedTeamIds.filter((id) => usedTeamIds.has(id));
      questions.push(q);
    }

    categories.push({
      id: catId,
      title: typeof rawCat.title === 'string' && rawCat.title.trim() ? rawCat.title.trim() : `Kategorie ${c + 1}`,
      questions,
    });
  }

  // 4. Final Question
  const rawFinal = src.finalQuestion && typeof src.finalQuestion === 'object' ? src.finalQuestion : {};
  const finalWagers = {};
  const finalResults = {};
  if (rawFinal.wagers && typeof rawFinal.wagers === 'object') {
    for (const [tid, val] of Object.entries(rawFinal.wagers)) {
      if (usedTeamIds.has(tid) && Number.isFinite(Number(val))) {
        finalWagers[tid] = Math.max(0, Math.trunc(Number(val)));
      }
    }
  }
  if (rawFinal.results && typeof rawFinal.results === 'object') {
    for (const [tid, res] of Object.entries(rawFinal.results)) {
      if (usedTeamIds.has(tid) && (res === 'correct' || res === 'wrong')) {
        finalResults[tid] = res;
      }
    }
  }

  const finalQuestion = {
    prompt: typeof rawFinal.prompt === 'string' ? rawFinal.prompt : '',
    answer: typeof rawFinal.answer === 'string' ? rawFinal.answer : '',
    wagers: finalWagers,
    results: finalResults,
    used: Boolean(rawFinal.used),
  };

  // 5. Tiebreaker
  const rawTie = src.tiebreaker && typeof src.tiebreaker === 'object' ? src.tiebreaker : {};
  const tieWinner = typeof rawTie.winnerTeamId === 'string' && usedTeamIds.has(rawTie.winnerTeamId)
    ? rawTie.winnerTeamId
    : null;
  const tiebreaker = {
    prompt: typeof rawTie.prompt === 'string' ? rawTie.prompt : '',
    answer: typeof rawTie.answer === 'string' ? rawTie.answer : '',
    winnerTeamId: tieWinner,
    used: Boolean(rawTie.used) && Boolean(tieWinner),
  };

  // 6. Phase & Active Team
  const validPhases = new Set(['board', 'final', 'tiebreaker', 'podium']);
  const phase = validPhases.has(src.phase) ? src.phase : 'board';
  const activeTeamId = typeof src.activeTeamId === 'string' && usedTeamIds.has(src.activeTeamId)
    ? src.activeTeamId
    : teams[0].id;

  return {
    schemaVersion: SCHEMA_VERSION,
    title: typeof src.title === 'string' && src.title.trim() ? src.title.trim() : 'Schuljeopardy',
    settings,
    teams,
    categories,
    finalQuestion,
    tiebreaker,
    phase,
    activeTeamId,
  };
}

export function countRemainingQuestions(state) {
  let total = 0;
  let used = 0;
  for (const cat of state.categories) {
    for (const q of cat.questions) {
      total += 1;
      if (q.used) used += 1;
    }
  }
  return { total, used, remaining: total - used };
}

export function isBoardComplete(state) {
  return countRemainingQuestions(state).remaining === 0;
}

export function getNextTeamId(state, currentTeamId) {
  if (!state.teams.length) return null;
  const idx = state.teams.findIndex((t) => t.id === currentTeamId);
  if (idx === -1) return state.teams[0].id;
  return state.teams[(idx + 1) % state.teams.length].id;
}

export function setActiveTeam(state, teamId) {
  if (!state.teams.some((t) => t.id === teamId)) return state;
  const next = cloneState(state);
  next.activeTeamId = teamId;
  return next;
}

export function adjustTeamScore(state, teamId, delta) {
  if (!Number.isFinite(Number(delta)) || Number(delta) === 0) return state;
  const next = cloneState(state);
  const team = next.teams.find((t) => t.id === teamId);
  if (!team) return state;
  team.score += Math.trunc(Number(delta));
  return next;
}

export function awardQuestionToTeam(state, catIdx, qIdx, teamId) {
  const cat = state.categories[catIdx];
  const q = cat?.questions?.[qIdx];
  if (!q || q.used) return state;
  const teamExists = state.teams.some((t) => t.id === teamId);
  if (!teamExists) return state;

  const next = cloneState(state);
  const nextQ = next.categories[catIdx].questions[qIdx];
  const nextTeam = next.teams.find((t) => t.id === teamId);

  nextTeam.score += nextQ.points;
  nextQ.adjustments[teamId] = (nextQ.adjustments[teamId] || 0) + nextQ.points;
  nextQ.used = true;
  nextQ.awardedTeamId = teamId;
  next.activeTeamId = getNextTeamId(next, teamId);
  return next;
}

export function penalizeTeamOnQuestion(state, catIdx, qIdx, teamId) {
  const cat = state.categories[catIdx];
  const q = cat?.questions?.[qIdx];
  if (!q || q.used) return state;
  if (q.missedTeamIds.includes(teamId)) return state;
  const teamExists = state.teams.some((t) => t.id === teamId);
  if (!teamExists) return state;

  const next = cloneState(state);
  const nextQ = next.categories[catIdx].questions[qIdx];
  const nextTeam = next.teams.find((t) => t.id === teamId);

  nextQ.missedTeamIds.push(teamId);
  if (next.settings.wrongAnswerPenalty === 'deduct') {
    nextTeam.score -= nextQ.points;
    nextQ.adjustments[teamId] = (nextQ.adjustments[teamId] || 0) - nextQ.points;
  }
  return next;
}

export function resolveQuestionWithoutPoints(state, catIdx, qIdx) {
  const q = state.categories[catIdx]?.questions?.[qIdx];
  if (!q || q.used) return state;

  const next = cloneState(state);
  const nextQ = next.categories[catIdx].questions[qIdx];
  nextQ.used = true;
  nextQ.awardedTeamId = null;
  next.activeTeamId = getNextTeamId(next, next.activeTeamId);
  return next;
}

export function reopenQuestion(state, catIdx, qIdx, { revertPoints = true } = {}) {
  const q = state.categories[catIdx]?.questions?.[qIdx];
  if (!q) return state;

  const next = cloneState(state);
  const nextQ = next.categories[catIdx].questions[qIdx];

  if (revertPoints && nextQ.adjustments) {
    for (const [tid, delta] of Object.entries(nextQ.adjustments)) {
      const team = next.teams.find((t) => t.id === tid);
      if (team && Number.isFinite(Number(delta))) {
        team.score -= Math.trunc(Number(delta));
      }
    }
  }

  nextQ.used = false;
  nextQ.awardedTeamId = null;
  nextQ.missedTeamIds = [];
  nextQ.adjustments = {};
  return next;
}

export function resetBoardProgress(state, { resetScores = true } = {}) {
  const next = cloneState(state);
  if (resetScores) {
    for (const team of next.teams) {
      team.score = 0;
    }
  }
  for (const cat of next.categories) {
    for (const q of cat.questions) {
      q.used = false;
      q.awardedTeamId = null;
      q.missedTeamIds = [];
      q.adjustments = {};
    }
  }
  next.finalQuestion.wagers = {};
  next.finalQuestion.results = {};
  next.finalQuestion.used = false;
  next.tiebreaker.winnerTeamId = null;
  next.tiebreaker.used = false;
  next.phase = 'board';
  next.activeTeamId = next.teams[0]?.id ?? null;
  return next;
}

export function getMaxWager(teamScore, fallbackMaxWager = DEFAULT_SETTINGS.finalFallbackMaxWager) {
  const score = Number.isFinite(Number(teamScore)) ? Math.trunc(Number(teamScore)) : 0;
  const floor = Number.isFinite(Number(fallbackMaxWager)) ? Math.max(0, Math.trunc(Number(fallbackMaxWager))) : 500;
  return Math.max(score, floor);
}

export function clampWager(wager, teamScore, fallbackMaxWager = DEFAULT_SETTINGS.finalFallbackMaxWager) {
  const maxAllowed = getMaxWager(teamScore, fallbackMaxWager);
  const raw = Number.isFinite(Number(wager)) ? Math.trunc(Number(wager)) : 0;
  return Math.min(maxAllowed, Math.max(0, raw));
}

export function applyFinalResults(state, wagers = {}, results = {}) {
  const next = cloneState(state);
  if (next.finalQuestion.used) return next;

  const fallback = next.settings.finalFallbackMaxWager;
  const savedWagers = {};
  const savedResults = {};

  for (const team of next.teams) {
    const wager = clampWager(wagers[team.id], team.score, fallback);
    const res = results[team.id] === 'correct' ? 'correct' : 'wrong';
    savedWagers[team.id] = wager;
    savedResults[team.id] = res;
    if (res === 'correct') {
      team.score += wager;
    } else {
      team.score -= wager;
    }
  }

  next.finalQuestion.wagers = savedWagers;
  next.finalQuestion.results = savedResults;
  next.finalQuestion.used = true;
  return next;
}

export function getRankedTeams(state) {
  const tieWinnerId = state.tiebreaker?.used ? state.tiebreaker.winnerTeamId : null;
  const indexed = state.teams.map((team, idx) => ({ team, idx }));

  indexed.sort((a, b) => {
    if (b.team.score !== a.team.score) {
      return b.team.score - a.team.score;
    }
    if (tieWinnerId) {
      if (a.team.id === tieWinnerId && b.team.id !== tieWinnerId) return -1;
      if (b.team.id === tieWinnerId && a.team.id !== tieWinnerId) return 1;
    }
    return a.idx - b.idx;
  });

  const ranked = [];
  let prevScore = null;
  let prevRank = 0;

  for (let i = 0; i < indexed.length; i++) {
    const { team } = indexed[i];
    const isTieWinner = Boolean(tieWinnerId && team.id === tieWinnerId);
    let rank;
    if (i === 0) {
      rank = 1;
    } else if (team.score === prevScore && !(tieWinnerId && indexed[i - 1].team.id === tieWinnerId)) {
      rank = prevRank;
    } else {
      rank = i + 1;
    }
    ranked.push({ ...team, rank, wonTiebreaker: isTieWinner });
    prevScore = team.score;
    prevRank = rank;
  }

  return ranked;
}

export function getTiedLeaders(state) {
  if (!state.teams.length) return [];
  const topScore = Math.max(...state.teams.map((t) => t.score));
  const leaders = state.teams.filter((t) => t.score === topScore);
  if (leaders.length <= 1) return leaders;

  if (state.tiebreaker?.used && state.tiebreaker.winnerTeamId) {
    const winner = leaders.find((t) => t.id === state.tiebreaker.winnerTeamId);
    if (winner) return [winner];
  }
  return leaders;
}

export function needsTiebreaker(state) {
  return Boolean(state.settings.autoTiebreaker) && getTiedLeaders(state).length > 1;
}

export function resolveTiebreaker(state, winnerTeamId) {
  const leaders = getTiedLeaders(state);
  if (!leaders.some((t) => t.id === winnerTeamId)) return state;
  const next = cloneState(state);
  next.tiebreaker.winnerTeamId = winnerTeamId;
  next.tiebreaker.used = true;
  next.phase = 'podium';
  return next;
}

export function saveToStorage(state, storage = globalThis.localStorage) {
  if (!storage) return false;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function loadFromStorage(storage = globalThis.localStorage) {
  if (!storage) return null;
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return normalizeState(parsed);
  } catch {
    return null;
  }
}
