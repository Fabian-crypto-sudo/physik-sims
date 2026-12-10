import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  MARKER_CODES,
  MARKER_COUNT,
  decodeBits,
  getMarkerMatrix,
  rotateCode90CW,
  rotateCodeCW,
} from '../js/aruco-dict.js';
import { ArucoDetector } from '../js/aruco-detector.js';
import { ANSWERS, ScanDebouncer, SessionHistory } from '../js/debouncer.js';
import { resolvePrintIds, renderPrintCardHtml } from '../js/print-sheet.js';
import {
  buildExportFilename,
  collectExportEntries,
  formatResultsCsv,
  formatResultsText,
} from '../js/export-results.js';
import { createClassroomDemoScene, makePrng } from '../js/demo-scene.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PLICKERS_DIR = path.resolve(__dirname, '..');

function popcount16(x) {
  let c = 0;
  let v = x & 0xffff;
  while (v) {
    c += v & 1;
    v >>= 1;
  }
  return c;
}

// 1. Dictionary & LUT verification
{
  assert.equal(MARKER_COUNT, 32, 'Expected exactly 32 markers');

  const states = [];
  for (let i = 0; i < MARKER_COUNT; i++) {
    const code = MARKER_CODES[i];
    const ones = popcount16(code);
    assert.ok(ones >= 5 && ones <= 11, `Marker ${i + 1} white cell count ${ones} out of [5..11]`);

    let rotCode = code;
    for (let r = 0; r < 4; r++) {
      states.push({ id: i + 1, rot: r, code: rotCode });
      rotCode = rotateCode90CW(rotCode);
    }
    assert.equal(rotCode, code, '4 rotations must return to identity');
  }

  let minHamming = 16;
  for (let i = 0; i < states.length; i++) {
    for (let j = i + 1; j < states.length; j++) {
      const d = popcount16(states[i].code ^ states[j].code);
      if (d < minHamming) minHamming = d;
    }
  }
  assert.ok(minHamming >= 5, `Global min Hamming distance ${minHamming} must be >= 5`);

  // Verify Hamming-0 and Hamming-1 decoding across all 128 states without collisions
  for (const s of states) {
    const exact = decodeBits(s.code);
    assert.deepEqual(exact, { id: s.id, rot: s.rot, hamming: 0 });
    for (let bit = 0; bit < 16; bit++) {
      const noisy = decodeBits(s.code ^ (1 << bit));
      assert.deepEqual(noisy, { id: s.id, rot: s.rot, hamming: 1 });
    }
  }

  // Verify 6x6 matrix border
  for (let id = 1; id <= MARKER_COUNT; id++) {
    const g = getMarkerMatrix(id);
    assert.equal(g.length, 6);
    for (let i = 0; i < 6; i++) {
      assert.equal(g[0][i], 0);
      assert.equal(g[5][i], 0);
      assert.equal(g[i][0], 0);
      assert.equal(g[i][5], 0);
    }
  }
  console.log('✓ 1. Dictionary & O(1) LUT verified (min Hamming distance = ' + minHamming + ')');
}

// 2. 128/128 detection accuracy (all 32 IDs x 4 orientations with rotation & perspective)
const detector = new ArucoDetector();
{
  let passed = 0;
  for (let id = 1; id <= MARKER_COUNT; id++) {
    for (let aIdx = 0; aIdx < 4; aIdx++) {
      const answer = ANSWERS[aIdx];
      const rollDeg = ((id + aIdx) % 2 === 0 ? 1 : -1) * (5 + ((id * 3 + aIdx) % 8)); // +/-5..12 deg
      const perspX = ((id % 3) - 1) * 0.11;
      const perspY = ((aIdx % 3) - 1) * 0.09;
      const { gray, width, height } = createClassroomDemoScene(320, 320, {
        noiseAmp: 6,
        lightingGradient: true,
        cards: [{ id, answer, cx: 160, cy: 160, size: 88, rollDeg, perspX, perspY }],
      });
      const dets = detector.detectFromGray(gray, width, height);
      assert.equal(dets.length, 1, `Expected 1 detection for ID #${id} (${answer}), got ${dets.length}`);
      assert.equal(dets[0].id, id, `ID mismatch for #${id}`);
      assert.equal(dets[0].answer, answer, `Orientation mismatch for #${id} (${answer})`);
      passed++;
    }
  }
  assert.equal(passed, 128);
  console.log('✓ 2. 128/128 detections passed (all 32 IDs × 4 orientations with roll & perspective)');
}

// 3. Simultaneous 8-card 1280x720 classroom distance test
{
  const scene = createClassroomDemoScene(1280, 720, { noiseAmp: 8, lightingGradient: true });
  const t0 = performance.now();
  const dets = detector.detectFromGray(scene.gray, scene.width, scene.height);
  const elapsedMs = (performance.now() - t0).toFixed(1);

  assert.equal(dets.length, 8, `Expected 8 simultaneous detections, got ${dets.length}`);
  const found = new Map(dets.map((d) => [d.id, d.answer]));
  for (const exp of scene.expectedCards) {
    assert.equal(found.get(exp.id), exp.answer, `Card #${exp.id} expected ${exp.answer}, got ${found.get(exp.id)}`);
  }
  console.log(`✓ 3. 8/8 simultaneous classroom cards detected in ${elapsedMs} ms (incl. 28 px distant cards)`);
}

// 4. Debouncer & SessionHistory state machine tests
{
  const deb = new ScanDebouncer({ stabilityFrames: 3, staleMs: 500 });
  // 1-frame glitch should NOT confirm
  let ev = deb.update([{ id: 7, answer: 'A' }], 100);
  assert.equal(ev.length, 0);
  assert.equal(deb.getStats().total, 0);

  // Another glitch with 'B' resets streak to 1
  ev = deb.update([{ id: 7, answer: 'B' }], 200);
  assert.equal(ev.length, 0);
  assert.equal(deb.getCardState(7).streak, 1);

  // 2 more 'B' frames -> confirms on 3rd
  deb.update([{ id: 7, answer: 'B' }], 300);
  ev = deb.update([{ id: 7, answer: 'B' }], 400);
  assert.deepEqual(ev, [{ type: 'new', id: 7, answer: 'B' }]);
  assert.equal(deb.getStats().counts.B, 1);

  // Ambiguous diagonal frame should preserve confirmed answer without advancing streak
  ev = deb.update([{ id: 7, answer: null }], 500);
  assert.equal(ev.length, 0);
  assert.equal(deb.getCardState(7).confirmed, 'B');

  // Rotating card to 'D' for 3 frames updates cleanly
  deb.update([{ id: 7, answer: 'D' }], 600);
  deb.update([{ id: 7, answer: 'D' }], 700);
  ev = deb.update([{ id: 7, answer: 'D' }], 800);
  assert.deepEqual(ev, [{ type: 'changed', id: 7, from: 'B', answer: 'D' }]);
  assert.deepEqual(deb.getStats().counts, { A: 0, B: 0, C: 0, D: 1 });

  // Stale candidate expiration
  deb.update([{ id: 3, answer: 'C' }], 900);
  deb.update([], 1500);
  assert.equal(deb.getCardState(3).streak, 0);

  // SessionHistory (planning 1-5, titles, preset answers, clearResult, clearAllResults, resetSession)
  const hist = new SessionHistory();
  const entry = hist.record({ total: 20, counts: { A: 3, B: 15, C: 2, D: 0 }, correctAnswer: 'B' });
  assert.equal(entry.hitCount, 15);
  assert.equal(entry.hitPercent, 75);
  assert.equal(hist.getCurrentNumber(), 2);

  hist.resetSession();
  hist.ensureQuestionCount(5);
  assert.equal(hist.getQuestions().length, 5);
  hist.updateQuestion(0, { title: 'Metalle', correctAnswer: 'A' });
  hist.updateQuestion(1, { title: 'Pole', correctAnswer: 'C' });

  const r1 = hist.record({ total: 10, counts: { A: 8, B: 1, C: 1, D: 0 } });
  assert.equal(r1.title, 'Metalle');
  assert.equal(r1.correctAnswer, 'A');
  assert.equal(r1.hitPercent, 80);
  assert.equal(hist.getCurrentIndex(), 1);
  assert.equal(hist.getCurrentQuestion().title, 'Pole');

  const r2 = hist.record({ total: 10, counts: { A: 2, B: 2, C: 6, D: 0 } });
  assert.equal(r2.hitPercent, 60);
  assert.equal(hist.getAll().length, 2);

  assert.equal(hist.clearResult(0), true);
  assert.equal(hist.getAll().length, 1);

  hist.clearAllResults();
  assert.equal(hist.getAll().length, 0);
  assert.equal(hist.getCurrentIndex(), 0);
  assert.equal(hist.getQuestions()[0].title, 'Metalle');
  assert.equal(hist.getQuestions()[1].correctAnswer, 'C');

  hist.removeQuestion(0);
  assert.equal(hist.getQuestions().length, 4);
  assert.equal(hist.getQuestions()[0].number, 1);
  assert.equal(hist.getQuestions()[0].title, 'Pole');

  hist.resetSession();
  assert.equal(hist.getQuestions().length, 1);
  assert.equal(hist.getQuestions()[0].title, '');
  assert.equal(hist.getQuestions()[0].correctAnswer, null);

  // Print helper checks
  assert.equal(resolvePrintIds('all').length, 32);
  assert.equal(resolvePrintIds('1-16').length, 16);
  assert.deepEqual(resolvePrintIds('single:14'), [14]);
  assert.ok(renderPrintCardHtml(14).includes('#14'));

  // Anonymous aggregate export checks (counts, percentages, titles; zero card IDs)
  const expHist = new SessionHistory();
  expHist.updateQuestion(0, { title: 'Stoffe & Magnet', correctAnswer: 'C' });
  expHist.record({ total: 20, counts: { A: 4, B: 2, C: 13, D: 1 } });
  expHist.updateQuestion(1, { title: '=Unsicher; "Test"' });
  const exportEntries = collectExportEntries(
    expHist,
    { total: 10, counts: { A: 2, B: 5, C: 2, D: 1 } },
    'A'
  );
  assert.equal(exportEntries.length, 2);
  assert.equal(exportEntries[0].number, 1);
  assert.equal(exportEntries[0].title, 'Stoffe & Magnet');
  assert.equal(exportEntries[0].percentages.C, 65);
  assert.equal(exportEntries[0].hitPercent, 65);
  assert.equal(exportEntries[1].number, 2);
  assert.equal(exportEntries[1].percentages.B, 50);
  assert.equal(exportEntries[1].hitPercent, 20);

  const sampleDate = new Date(2026, 11, 10, 17, 5);
  assert.equal(buildExportFilename('txt', sampleDate), 'plickers-ergebnisse-2026-12-10_17-05.txt');
  assert.equal(buildExportFilename('csv', sampleDate), 'plickers-ergebnisse-2026-12-10_17-05.csv');

  const txtOut = formatResultsText(exportEntries, sampleDate);
  assert.ok(txtOut.includes('Frage 1 — Stoffe & Magnet'));
  assert.ok(txtOut.includes('13× ( 65 %)'));
  assert.ok(txtOut.includes('Trefferquote: 65 %, 13 von 20'));

  const csvOut = formatResultsCsv(exportEntries, sampleDate);
  assert.ok(csvOut.startsWith('\uFEFFDatum;Frage;Titel;'));
  assert.ok(csvOut.includes(';Stoffe & Magnet;20;4;20;2;10;13;65;1;5;C;65\r\n'));
  assert.ok(csvOut.includes('"\'=Unsicher; ""Test"""'));

  console.log('✓ 4. Debouncer, SessionHistory, Export & Print sheet generators verified');
}

// 5. False-positive rejection on blank, noisy, and non-marker square scenes
{
  const w = 640;
  const h = 480;
  const noise = new Uint8Array(w * h);
  const rng = makePrng(2026);
  for (let i = 0; i < noise.length; i++) {
    noise[i] = 128 + Math.round((rng() - 0.5) * 60);
  }
  // Solid black rectangle & hollow black square (missing valid ArUco inner code)
  for (let y = 80; y < 180; y++) {
    for (let x = 80; x < 180; x++) noise[y * w + x] = 15;
  }
  for (let y = 240; y < 340; y++) {
    for (let x = 280; x < 380; x++) {
      const inner = y >= 260 && y < 320 && x >= 300 && x < 360;
      noise[y * w + x] = inner ? 230 : 20;
    }
  }
  const fp = detector.detectFromGray(noise, w, h);
  assert.equal(fp.length, 0, `Expected 0 false positives, got ${fp.length}`);
  console.log('✓ 5. False-positive rejection verified (0 false detections)');
}

// 6. Static DSGVO & Offline PWA hygiene check
{
  const appFiles = [];
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'tests') continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else appFiles.push(full);
    }
  }
  walk(PLICKERS_DIR);

  const textExts = new Set(['.html', '.css', '.js', '.webmanifest', '.svg']);
  const forbiddenPatterns = [
    { name: 'localStorage', re: /\blocalStorage\b/ },
    { name: 'sessionStorage', re: /\bsessionStorage\b/ },
    { name: 'document.cookie', re: /\bdocument\.cookie\b/ },
    { name: 'external fetch/import/tag', re: /(?:fetch\s*\(|import\s+[^;]*|<(?:script|link|img|iframe)[^>]*)\bhttps?:\/\//i },
  ];

  for (const file of appFiles) {
    if (!textExts.has(path.extname(file))) continue;
    const raw = fs.readFileSync(file, 'utf8');
    // Remove SVG XML namespace literal before checking http://
    const content = raw.replaceAll('http://www.w3.org/2000/svg', '');
    for (const { name, re } of forbiddenPatterns) {
      assert.ok(!re.test(content), `Forbidden ${name} found in ${path.relative(PLICKERS_DIR, file)}`);
    }
    if (path.extname(file) !== '.svg') {
      assert.ok(!/https?:\/\//i.test(content), `Unexpected URL in ${path.relative(PLICKERS_DIR, file)}`);
    }
  }

  // Validate manifest.webmanifest JSON and icon existence
  const manifestPath = path.join(PLICKERS_DIR, 'manifest.webmanifest');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assert.equal(manifest.start_url, './');
  for (const icon of manifest.icons) {
    assert.ok(fs.existsSync(path.join(PLICKERS_DIR, icon.src)), `Missing manifest icon: ${icon.src}`);
  }

  // Validate every precache entry in sw.js exists on disk
  const swText = fs.readFileSync(path.join(PLICKERS_DIR, 'sw.js'), 'utf8');
  const precacheMatch = swText.match(/PRECACHE_URLS\s*=\s*\[([\s\S]*?)\]/);
  assert.ok(precacheMatch, 'PRECACHE_URLS array not found in sw.js');
  const entries = [...precacheMatch[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.ok(entries.length >= 10);
  for (const rel of entries) {
    const target = rel === './' ? path.join(PLICKERS_DIR, 'index.html') : path.join(PLICKERS_DIR, rel);
    assert.ok(fs.existsSync(target), `Missing sw.js precache file: ${rel}`);
  }

  console.log('✓ 6. Static DSGVO & Offline PWA checks verified (0 external URLs, 0 storage/cookies, valid manifest & sw.js)');
}

console.log('\nALL VERIFICATION CHECKS PASSED.');
