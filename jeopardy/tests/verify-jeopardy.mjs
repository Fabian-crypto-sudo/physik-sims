import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  MAX_CATEGORIES,
  MAX_ROWS,
  MAX_TEAMS,
  MIN_CATEGORIES,
  MIN_ROWS,
  MIN_TEAMS,
  adjustTeamScore,
  applyFinalResults,
  awardQuestionToTeam,
  clampWager,
  countRemainingQuestions,
  createEmptyBoard,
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
} from '../js/state.js';
import { PRESET_LIST } from '../js/presets.js';
import {
  decodeBoardFromHash,
  encodeBoardToHash,
  makeExportFilename,
  parseImportedBoard,
  serializeBoardForExport,
} from '../js/share.js';
import { renderQrSvg } from '../js/qr.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const JEOPARDY_DIR = path.resolve(__dirname, '..');

// 1. Normalization & bounds
{
  const empty = createEmptyBoard({ categoryCount: 10, rowCount: 1, teamCount: 1 });
  assert.equal(empty.categories.length, MAX_CATEGORIES, 'Categories clamped to MAX_CATEGORIES');
  assert.equal(empty.categories[0].questions.length, MIN_ROWS, 'Rows clamped to MIN_ROWS');
  assert.equal(empty.teams.length, MIN_TEAMS, 'Teams clamped to MIN_TEAMS');

  const wide = createEmptyBoard({ categoryCount: 1, rowCount: 9, teamCount: 12 });
  assert.equal(wide.categories.length, MIN_CATEGORIES);
  assert.equal(wide.categories[0].questions.length, MAX_ROWS);
  assert.equal(wide.teams.length, MAX_TEAMS);

  const normalized = normalizeState({ title: '  ', teams: [{ name: 'A', score: 'NaN' }] });
  assert.equal(normalized.title, 'Schuljeopardy');
  assert.equal(normalized.teams[0].score, 0);
}

// 2. Classic minus-point scoring, steal flow, and exact revert on reopen
{
  let s = createEmptyBoard({ categoryCount: 3, rowCount: 3, teamCount: 3 });
  const [t1, t2, t3] = s.teams;

  // Team 1 answers wrong (-100)
  s = penalizeTeamOnQuestion(s, 0, 0, t1.id);
  assert.equal(s.teams[0].score, -100, 'Team 1 gets -100 on wrong answer');
  assert.equal(s.categories[0].questions[0].used, false, 'Tile stays open for steal');

  // Repeated wrong click for same team on same question must not double-penalize
  s = penalizeTeamOnQuestion(s, 0, 0, t1.id);
  assert.equal(s.teams[0].score, -100, 'Team 1 cannot be penalized twice for same question');

  // Team 2 steals (+100)
  s = awardQuestionToTeam(s, 0, 0, t2.id);
  assert.equal(s.teams[1].score, 100, 'Team 2 steals +100');
  assert.equal(s.categories[0].questions[0].used, true);
  assert.equal(s.categories[0].questions[0].awardedTeamId, t2.id);
  assert.equal(s.activeTeamId, t3.id, 'Turn advances after win');

  // Reopen reverts both -100 and +100 cleanly
  s = reopenQuestion(s, 0, 0, { revertPoints: true });
  assert.equal(s.teams[0].score, 0, 'Reopen reverts Team 1 penalty');
  assert.equal(s.teams[1].score, 0, 'Reopen reverts Team 2 award');
  assert.equal(s.categories[0].questions[0].used, false);
  assert.deepEqual(s.categories[0].questions[0].missedTeamIds, []);

  // School mode (zero penalty)
  s.settings.wrongAnswerPenalty = 'zero';
  s = penalizeTeamOnQuestion(s, 0, 1, t1.id);
  assert.equal(s.teams[0].score, 0, 'Zero-penalty mode subtracts 0');

  // Resolve without points
  s = resolveQuestionWithoutPoints(s, 0, 1);
  assert.equal(s.categories[0].questions[1].used, true);
  assert.equal(s.categories[0].questions[1].awardedTeamId, null);
}

// 3. Board completion & Final Question wager rules (including <= 0 floor)
{
  let s = createEmptyBoard({ categoryCount: 3, rowCount: 3, teamCount: 3 });
  assert.equal(isBoardComplete(s), false);
  assert.equal(countRemainingQuestions(s).remaining, 9);

  for (let c = 0; c < 3; c++) {
    for (let r = 0; r < 3; r++) {
      s = resolveQuestionWithoutPoints(s, c, r);
    }
  }
  assert.equal(isBoardComplete(s), true);

  s = adjustTeamScore(s, s.teams[0].id, 1200);
  s = adjustTeamScore(s, s.teams[1].id, -300);
  s = adjustTeamScore(s, s.teams[2].id, 0);

  assert.equal(getMaxWager(1200, 500), 1200);
  assert.equal(getMaxWager(-300, 500), 500, 'Negative score team can wager up to floor');
  assert.equal(clampWager(9999, -300, 500), 500);
  assert.equal(clampWager(-50, 1200, 500), 0);

  s = applyFinalResults(
    s,
    { [s.teams[0].id]: 400, [s.teams[1].id]: 500, [s.teams[2].id]: 200 },
    { [s.teams[0].id]: 'wrong', [s.teams[1].id]: 'correct', [s.teams[2].id]: 'correct' }
  );
  assert.equal(s.teams[0].score, 800);
  assert.equal(s.teams[1].score, 200);
  assert.equal(s.teams[2].score, 200);
  assert.equal(s.finalQuestion.used, true);
}

// 4. Tie detection & Tiebreaker resolution
{
  let s = createEmptyBoard({ categoryCount: 3, rowCount: 3, teamCount: 3 });
  s = adjustTeamScore(s, s.teams[0].id, 500);
  s = adjustTeamScore(s, s.teams[1].id, 500);
  s = adjustTeamScore(s, s.teams[2].id, 200);

  assert.equal(needsTiebreaker(s), true);
  assert.equal(getTiedLeaders(s).length, 2);

  s = resolveTiebreaker(s, s.teams[1].id);
  assert.equal(needsTiebreaker(s), false);
  const ranked = getRankedTeams(s);
  assert.equal(ranked[0].id, s.teams[1].id);
  assert.equal(ranked[0].rank, 1);
  assert.equal(ranked[0].wonTiebreaker, true);
  assert.equal(ranked[1].rank, 2);
  assert.equal(ranked[2].rank, 3);

  const reset = resetBoardProgress(s, { resetScores: true });
  assert.equal(reset.teams[0].score, 0);
  assert.equal(reset.tiebreaker.used, false);
  assert.equal(reset.finalQuestion.used, false);
}

// 5. Storage round-trip (mocked localStorage)
{
  const map = new Map();
  const mockStorage = {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => map.set(k, v),
  };
  let s = PRESET_LIST[0].build();
  s = adjustTeamScore(s, s.teams[0].id, 300);
  assert.equal(saveToStorage(s, mockStorage), true);
  const loaded = loadFromStorage(mockStorage);
  assert.equal(loaded.title, s.title);
  assert.equal(loaded.teams[0].score, 300);
}

// 6. JSON export/import & URL hash compression round-trip (with Umlaute & math/physics symbols)
{
  let s = PRESET_LIST[0].build();
  s.categories[0].questions[0].prompt = 'Berechne ΔE für m = 2 kg und v = 3 m/s (² √ Ω °C →)';
  s = adjustTeamScore(s, s.teams[0].id, 900);

  const exported = serializeBoardForExport(s, { includeProgress: false });
  const imported = parseImportedBoard(exported);
  assert.equal(imported.teams[0].score, 0, 'Clean export resets score');
  assert.equal(imported.categories[0].questions[0].prompt, s.categories[0].questions[0].prompt);

  assert.throws(() => parseImportedBoard('{bad json'), /Ungültiges JSON-Format/);
  assert.equal(makeExportFilename('Physik Kl. 8 — Wärme & Größe'), 'physik-kl-8-waerme-groesse.jeopardy.json');

  const { hash, length } = await encodeBoardToHash(s);
  assert.ok(hash.startsWith('#b='), 'Hash starts with #b=');
  assert.ok(length > 20, 'Hash is non-empty');
  const decoded = await decodeBoardFromHash(hash);
  assert.equal(decoded.title, s.title);
  assert.equal(decoded.categories[0].questions[0].prompt, s.categories[0].questions[0].prompt);
}

// 7. Presets completeness & HTML/JS ID consistency
{
  assert.ok(PRESET_LIST.length >= 4, 'At least 4 presets included');
  for (const preset of PRESET_LIST) {
    const built = preset.build();
    assert.ok(built.categories.length >= 3 && built.categories.length <= 6);
    assert.ok(built.teams.length >= 2 && built.teams.length <= 8);
    if (preset.id !== 'leer') {
      for (const cat of built.categories) {
        for (const q of cat.questions) {
          assert.ok(q.prompt.trim().length > 0, `${preset.id}: prompt missing`);
          assert.ok(q.answer.trim().length > 0, `${preset.id}: answer missing`);
        }
      }
      assert.ok(built.finalQuestion.prompt.trim().length > 0, `${preset.id}: final prompt missing`);
      assert.ok(built.finalQuestion.answer.trim().length > 0, `${preset.id}: final answer missing`);
    }
  }

  const html = fs.readFileSync(path.join(JEOPARDY_DIR, 'index.html'), 'utf8');
  const appJs = fs.readFileSync(path.join(JEOPARDY_DIR, 'js/app.js'), 'utf8');
  const htmlIds = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
  const referencedIds = [...appJs.matchAll(/\$\('([^']+)'\)/g)].map((m) => m[1]);
  assert.ok(referencedIds.length > 30, 'Expected app.js to reference DOM IDs via $()');
  for (const id of referencedIds) {
    assert.ok(htmlIds.has(id), `DOM id "${id}" referenced in app.js is missing from index.html`);
  }

  // Verify buzzer.html + buzzer.js DOM IDs
  const buzzerHtml = fs.readFileSync(path.join(JEOPARDY_DIR, 'buzzer.html'), 'utf8');
  const buzzerJs = fs.readFileSync(path.join(JEOPARDY_DIR, 'js/buzzer.js'), 'utf8');
  const buzzerHtmlIds = new Set([...buzzerHtml.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
  const buzzerRefIds = [...buzzerJs.matchAll(/\$\('([^']+)'\)/g)].map((m) => m[1]);
  assert.ok(buzzerRefIds.length >= 10, 'Expected buzzer.js to reference DOM IDs via $()');
  for (const id of buzzerRefIds) {
    assert.ok(buzzerHtmlIds.has(id), `DOM id "${id}" referenced in buzzer.js is missing from buzzer.html`);
  }

  // Verify pure-JS QR generator outputs valid SVG for typical buzzer URL
  const svg = renderQrSvg('https://fabian-crypto-sudo.github.io/physik-sims/jeopardy/buzzer.html?team=1', { sizePx: 200 });
  assert.ok(svg.startsWith('<svg ') && svg.includes('<path d="M'), 'QR SVG output should be valid');
}

console.log('All Schuljeopardy verification checks passed!');
