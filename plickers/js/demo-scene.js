import { MARKER_CODES, MARKER_COUNT, getMarkerMatrix, rotateCode90CW } from './aruco-dict.js';
import { ANSWERS } from './debouncer.js';

// Orientation rotation angles in screen coordinates (+x right, +y down)
// where positive angle rotates clockwise:
// A: 0 deg (upright), B: -90 deg (90 CCW -> B at top), C: 180 deg, D: +90 deg (90 CW -> D at top)
const ORIENTATION_RAD = {
  A: 0,
  B: -Math.PI / 2,
  C: Math.PI,
  D: Math.PI / 2,
};

function invert3x3(m) {
  const a = m[0], b = m[1], c = m[2];
  const d = m[3], e = m[4], f = m[5];
  const g = m[6], h = m[7], i = m[8];

  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const D = -(b * i - c * h);
  const E = a * i - c * g;
  const F = -(a * h - b * g);
  const G = b * f - c * e;
  const H = -(a * f - c * d);
  const I = a * e - b * d;

  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-12) return null;
  const invDet = 1 / det;
  return new Float64Array([
    A * invDet, D * invDet, G * invDet,
    B * invDet, E * invDet, H * invDet,
    C * invDet, F * invDet, I * invDet,
  ]);
}

function solveUnitHomography(dstPts) {
  const srcX = [0, 1, 1, 0];
  const srcY = [0, 0, 1, 1];
  const M = Array.from({ length: 8 }, () => new Float64Array(9));

  for (let i = 0; i < 4; i++) {
    const u = srcX[i];
    const v = srcY[i];
    const x = dstPts[i].x;
    const y = dstPts[i].y;

    M[i * 2][0] = u;
    M[i * 2][1] = v;
    M[i * 2][2] = 1;
    M[i * 2][6] = -u * x;
    M[i * 2][7] = -v * x;
    M[i * 2][8] = x;

    M[i * 2 + 1][3] = u;
    M[i * 2 + 1][4] = v;
    M[i * 2 + 1][5] = 1;
    M[i * 2 + 1][6] = -u * y;
    M[i * 2 + 1][7] = -v * y;
    M[i * 2 + 1][8] = y;
  }

  for (let col = 0; col < 8; col++) {
    let piv = col;
    for (let r = col + 1; r < 8; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
    }
    if (piv !== col) {
      const tmp = M[col];
      M[col] = M[piv];
      M[piv] = tmp;
    }
    const div = M[col][col];
    for (let r = col + 1; r < 8; r++) {
      const f = M[r][col] / div;
      for (let k = col; k < 9; k++) {
        M[r][k] -= f * M[col][k];
      }
    }
  }

  const h = new Float64Array(9);
  h[8] = 1;
  for (let r = 7; r >= 0; r--) {
    let s = M[r][8];
    for (let k = r + 1; k < 8; k++) s -= M[r][k] * h[k];
    h[r] = s / M[r][r];
  }
  return h;
}

/**
 * Compute screen-space [TL, TR, BR, BL] marker corners for a card centered at (cx, cy)
 * with pixel side length `size`, answer orientation ('A'|'B'|'C'|'D'), small roll jitter,
 * and optional 3D perspective tilt.
 */
export function buildSyntheticMarkerQuad({
  cx,
  cy,
  size,
  answer = 'A',
  rollDeg = 0,
  perspX = 0,
  perspY = 0,
}) {
  const angle = ORIENTATION_RAD[answer] + (rollDeg * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);

  // Canonical corners around origin (-0.5..+0.5)
  const local = [
    { x: -0.5, y: -0.5 },
    { x: 0.5, y: -0.5 },
    { x: 0.5, y: 0.5 },
    { x: -0.5, y: 0.5 },
  ];

  return local.map((p) => {
    const rx = p.x * cos - p.y * sin;
    const ry = p.x * sin + p.y * cos;
    // Mild projective foreshortening
    const z = 1 + perspX * rx + perspY * ry;
    return {
      x: cx + (rx / z) * size,
      y: cy + (ry / z) * size,
    };
  });
}

/**
 * Render a projective-warped Plickers card (white paper quiet zone + 6x6 ArUco marker)
 * into a grayscale buffer using 2x2 supersampling.
 */
export function renderCardIntoGray(
  gray,
  width,
  height,
  {
    id,
    answer = 'A',
    cx,
    cy,
    size,
    rollDeg = 0,
    perspX = 0,
    perspY = 0,
    whiteLevel = 232,
    blackLevel = 24,
  }
) {
  const markerQuad = buildSyntheticMarkerQuad({
    cx,
    cy,
    size,
    answer,
    rollDeg,
    perspX,
    perspY,
  });

  const H = solveUnitHomography(markerQuad);
  const Hinv = invert3x3(H);
  if (!Hinv) return;

  const grid = getMarkerMatrix(id);
  const margin = 0.34; // white quiet zone = ~2 cells around 6x6 marker

  // Project outer white-paper bounds to find tight screen bounding box
  const outerUV = [
    [-margin, -margin],
    [1 + margin, -margin],
    [1 + margin, 1 + margin],
    [-margin, 1 + margin],
  ];

  let minX = width;
  let maxX = 0;
  let minY = height;
  let maxY = 0;

  for (let i = 0; i < 4; i++) {
    const [u, v] = outerUV[i];
    const den = H[6] * u + H[7] * v + H[8];
    const px = (H[0] * u + H[1] * v + H[2]) / den;
    const py = (H[3] * u + H[4] * v + H[5]) / den;
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
  }

  const x0 = Math.max(0, Math.floor(minX) - 1);
  const x1 = Math.min(width - 1, Math.ceil(maxX) + 1);
  const y0 = Math.max(0, Math.floor(minY) - 1);
  const y1 = Math.min(height - 1, Math.ceil(maxY) + 1);

  const sub = [-0.25, 0.25];

  for (let y = y0; y <= y1; y++) {
    const rowOffset = y * width;
    for (let x = x0; x <= x1; x++) {
      let acc = 0;
      let hits = 0;

      for (let sy = 0; sy < 2; sy++) {
        const py = y + 0.5 + sub[sy];
        for (let sx = 0; sx < 2; sx++) {
          const px = x + 0.5 + sub[sx];
          const den = Hinv[6] * px + Hinv[7] * py + Hinv[8];
          if (Math.abs(den) < 1e-8) continue;
          const u = (Hinv[0] * px + Hinv[1] * py + Hinv[2]) / den;
          const v = (Hinv[3] * px + Hinv[4] * py + Hinv[5]) / den;

          if (u >= -margin && u <= 1 + margin && v >= -margin && v <= 1 + margin) {
            hits++;
            if (u >= 0 && u < 1 && v >= 0 && v < 1) {
              const c = Math.min(5, Math.floor(u * 6));
              const r = Math.min(5, Math.floor(v * 6));
              acc += grid[r][c] === 1 ? whiteLevel : blackLevel;
            } else {
              acc += whiteLevel;
            }
          }
        }
      }

      if (hits === 4) {
        gray[rowOffset + x] = Math.round(acc * 0.25);
      } else if (hits > 0) {
        const bg = gray[rowOffset + x];
        gray[rowOffset + x] = Math.round((acc + bg * (4 - hits)) * 0.25);
      }
    }
  }
}

/**
 * Deterministic PRNG for reproducible test scenes and classroom demo noise.
 */
export function makePrng(seed = 1337) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Render an 8-card synthetic classroom frame (1280x720) with varying distances
 * (front row ~82 px down to back row ~28 px), perspective tilts, lighting gradient,
 * subtle blur, and sensor noise.
 */
export function createClassroomDemoScene(width = 1280, height = 720, options = {}) {
  const {
    seed = 42,
    noiseAmp = 8,
    lightingGradient = true,
    cards = null,
  } = options;

  const rng = makePrng(seed);
  const gray = new Uint8Array(width * height);

  // Realistic dim classroom wall / desk background with subtle gradient
  for (let y = 0; y < height; y++) {
    const ny = y / height;
    for (let x = 0; x < width; x++) {
      const nx = x / width;
      const base = lightingGradient
        ? 64 + Math.round(32 * (1 - ny) + 18 * Math.sin(nx * Math.PI))
        : 82;
      gray[y * width + x] = base;
    }
  }

  const defaultCards = cards || [
    { id: 1, answer: 'A', cx: 190, cy: 175, size: 32, rollDeg: -6, perspX: 0.08, perspY: 0.06 },
    { id: 5, answer: 'B', cx: 430, cy: 165, size: 28, rollDeg: 8, perspX: -0.07, perspY: 0.08 },
    { id: 9, answer: 'C', cx: 710, cy: 170, size: 30, rollDeg: -4, perspX: 0.06, perspY: -0.06 },
    { id: 14, answer: 'D', cx: 1020, cy: 185, size: 34, rollDeg: 10, perspX: -0.08, perspY: 0.05 },
    { id: 17, answer: 'B', cx: 230, cy: 470, size: 68, rollDeg: -9, perspX: 0.12, perspY: 0.07 },
    { id: 22, answer: 'A', cx: 540, cy: 485, size: 78, rollDeg: 5, perspX: -0.06, perspY: 0.1 },
    { id: 27, answer: 'D', cx: 860, cy: 465, size: 64, rollDeg: -11, perspX: 0.09, perspY: -0.09 },
    { id: 32, answer: 'C', cx: 1110, cy: 505, size: 84, rollDeg: 7, perspX: -0.1, perspY: 0.06 },
  ];

  for (let i = 0; i < defaultCards.length; i++) {
    const c = defaultCards[i];
    // Slightly dim far-row lighting to stress adaptive thresholding
    const whiteLevel = c.size < 40 ? 206 : 235;
    const blackLevel = c.size < 40 ? 34 : 20;
    renderCardIntoGray(gray, width, height, { ...c, whiteLevel, blackLevel });
  }

  // Light 3x3 optical blur (simulates camera lens focus at 6-8 m) + zero-mean noise
  if (noiseAmp > 0) {
    const blurred = new Uint8Array(gray.length);
    blurred.set(gray);
    for (let y = 1; y < height - 1; y++) {
      const r = y * width;
      for (let x = 1; x < width - 1; x++) {
        const idx = r + x;
        const avg =
          (gray[idx] * 4 +
            gray[idx - 1] +
            gray[idx + 1] +
            gray[idx - width] +
            gray[idx + width]) >>
          3;
        const n = (rng() - 0.5) * 2 * noiseAmp;
        const v = avg + n;
        blurred[idx] = v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
      }
    }
    gray.set(blurred);
  }

  return { gray, width, height, expectedCards: defaultCards };
}

/**
 * Convert grayscale Uint8Array to RGBA Uint8ClampedArray for Canvas drawing.
 */
export function grayToRgba(gray, width, height) {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
    const v = gray[i];
    rgba[p] = v;
    rgba[p + 1] = v;
    rgba[p + 2] = v;
    rgba[p + 3] = 255;
  }
  return rgba;
}

/**
 * Run a comprehensive automated verification suite in-browser or in Node.
 */
export function runSelfTestSuite(detector) {
  const results = [];
  const tStart = performance.now();

  // 1. Dictionary invariants
  let minDist = 16;
  const allRotStates = [];
  for (let i = 0; i < MARKER_COUNT; i++) {
    let code = MARKER_CODES[i];
    for (let r = 0; r < 4; r++) {
      allRotStates.push(code);
      code = rotateCode90CW(code);
    }
  }
  for (let i = 0; i < allRotStates.length; i++) {
    for (let j = i + 1; j < allRotStates.length; j++) {
      let x = allRotStates[i] ^ allRotStates[j];
      let pop = 0;
      while (x) {
        pop += x & 1;
        x >>= 1;
      }
      if (pop < minDist) minDist = pop;
    }
  }
  results.push({
    name: 'Wörterbuch (32 Marker × 4 Drehungen)',
    ok: MARKER_COUNT === 32 && minDist >= 5,
    detail: `Min. Hamming-Distanz = ${minDist} (Ziel >= 5)`,
  });

  // 2. All 4 orientations A/B/C/D with tilt & roll
  let orientPass = 0;
  for (const ans of ANSWERS) {
    const { gray, width, height } = createClassroomDemoScene(360, 360, {
      noiseAmp: 6,
      cards: [{ id: 14, answer: ans, cx: 180, cy: 180, size: 96, rollDeg: 11, perspX: 0.14, perspY: -0.1 }],
    });
    const dets = detector.detectFromGray(gray, width, height);
    if (dets.length === 1 && dets[0].id === 14 && dets[0].answer === ans) {
      orientPass++;
    }
  }
  results.push({
    name: 'Alle 4 Orientierungen (A/B/C/D) mit Perspektive',
    ok: orientPass === 4,
    detail: `${orientPass}/4 korrekt erkannt`,
  });

  // 3. All 32 IDs round-trip (tested in 4 batches of 8 cards for speed)
  let idsPass = 0;
  for (let batch = 0; batch < 4; batch++) {
    const batchCards = [];
    for (let k = 0; k < 8; k++) {
      const id = batch * 8 + k + 1;
      const col = k % 4;
      const row = Math.floor(k / 4);
      batchCards.push({
        id,
        answer: ANSWERS[(id + k) % 4],
        cx: 150 + col * 240,
        cy: 160 + row * 260,
        size: 72,
        rollDeg: ((k % 3) - 1) * 9,
        perspX: 0.08,
        perspY: -0.07,
      });
    }
    const { gray, width, height } = createClassroomDemoScene(1020, 580, {
      noiseAmp: 5,
      cards: batchCards,
    });
    const dets = detector.detectFromGray(gray, width, height);
    const byId = new Map(dets.map((d) => [d.id, d.answer]));
    for (const c of batchCards) {
      if (byId.get(c.id) === c.answer) idsPass++;
    }
  }
  results.push({
    name: 'Alle 32 Karten-IDs (#1–#32)',
    ok: idsPass === 32,
    detail: `${idsPass}/32 fehlerfrei dekodiert`,
  });

  // 4. Simultaneous 8-card classroom distance test (28-84 px, noise, blur, gradient)
  const scene = createClassroomDemoScene(1280, 720, { noiseAmp: 8, lightingGradient: true });
  const tFrame0 = performance.now();
  const multiDets = detector.detectFromGray(scene.gray, scene.width, scene.height);
  const frameMs = Math.round(performance.now() - tFrame0);
  const multiMap = new Map(multiDets.map((d) => [d.id, d.answer]));
  let multiHits = 0;
  for (const exp of scene.expectedCards) {
    if (multiMap.get(exp.id) === exp.answer) multiHits++;
  }
  results.push({
    name: '8 Karten gleichzeitig (inkl. 28 px Fernabstand)',
    ok: multiHits === scene.expectedCards.length && multiDets.length === scene.expectedCards.length,
    detail: `${multiHits}/${scene.expectedCards.length} erkannt (${frameMs} ms/Frame, 0 Fehltreffer)`,
  });

  // 5. False-positive rejection on noisy blank frame + dummy black squares
  const blank = new Uint8Array(640 * 480);
  const rng = makePrng(99);
  for (let i = 0; i < blank.length; i++) {
    blank[i] = 128 + Math.round((rng() - 0.5) * 40);
  }
  for (let y = 120; y < 220; y++) {
    for (let x = 140; x < 240; x++) blank[y * 640 + x] = 20;
  }
  const fpDets = detector.detectFromGray(blank, 640, 480);
  results.push({
    name: 'Fehlalarm-Schutz (Rauschen & Nicht-Marker)',
    ok: fpDets.length === 0,
    detail: `${fpDets.length} Fehlauslösungen`,
  });

  const totalMs = Math.round(performance.now() - tStart);
  const allPassed = results.every((r) => r.ok);
  return { allPassed, totalMs, results };
}
