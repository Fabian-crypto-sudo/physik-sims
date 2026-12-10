/**
 * Pure-JS QR Code SVG generator (ISO/IEC 18004, Model 2, Byte Mode, EC Level M, Versions 1..10).
 * Zero external dependencies — adapted from Simulationen/build.py.
 */

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);

(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGenerator(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const root = GF_EXP[i];
    const nxt = new Array(poly.length + 1).fill(0);
    for (let idx = 0; idx < poly.length; idx++) {
      nxt[idx] ^= poly[idx];
      nxt[idx + 1] ^= gfMul(poly[idx], root);
    }
    poly = nxt;
  }
  return poly;
}

function rsRemainder(data, ecLen) {
  const gen = rsGenerator(ecLen);
  const buf = [...data, ...new Array(ecLen).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const factor = buf[i];
    if (factor !== 0) {
      for (let j = 0; j < gen.length; j++) {
        buf[i + j] ^= gfMul(gen[j], factor);
      }
    }
  }
  return buf.slice(data.length);
}

// Version -> { ecPerBlock, blocks: [[count, dataCw], ...], align: [...] }
const QR_M_SPEC = {
  1: { ec: 10, blocks: [[1, 16]], align: [] },
  2: { ec: 16, blocks: [[1, 28]], align: [6, 18] },
  3: { ec: 26, blocks: [[1, 44]], align: [6, 22] },
  4: { ec: 18, blocks: [[2, 32]], align: [6, 26] },
  5: { ec: 24, blocks: [[2, 43]], align: [6, 30] },
  6: { ec: 16, blocks: [[4, 27]], align: [6, 34] },
  7: { ec: 18, blocks: [[4, 31]], align: [6, 22, 38] },
  8: { ec: 22, blocks: [[2, 38], [2, 39]], align: [6, 24, 42] },
  9: { ec: 22, blocks: [[3, 36], [2, 37]], align: [6, 26, 46] },
  10: { ec: 26, blocks: [[4, 43], [1, 44]], align: [6, 28, 50] },
};

const REM_BITS = { 1: 0, 2: 7, 3: 7, 4: 7, 5: 7, 6: 7, 7: 0, 8: 0, 9: 0, 10: 0 };

function selectVersion(byteLen) {
  for (let ver = 1; ver <= 10; ver++) {
    const dataCw = QR_M_SPEC[ver].blocks.reduce((sum, [cnt, dcw]) => sum + cnt * dcw, 0);
    const ccBits = ver <= 9 ? 8 : 16;
    if (4 + ccBits + byteLen * 8 <= dataCw * 8) return ver;
  }
  throw new Error(`URL zu lang für QR-Code (${byteLen} Bytes)`);
}

function encodeCodewords(payload, ver) {
  const { ec, blocks } = QR_M_SPEC[ver];
  const dataCw = blocks.reduce((sum, [cnt, dcw]) => sum + cnt * dcw, 0);
  const ccBits = ver <= 9 ? 8 : 16;
  const bits = [];

  const pushBits = (val, width) => {
    for (let i = width - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };

  pushBits(0b0100, 4);
  pushBits(payload.length, ccBits);
  for (const b of payload) pushBits(b, 8);

  const maxBits = dataCw * 8;
  const term = Math.min(4, maxBits - bits.length);
  for (let i = 0; i < term; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const codewords = [];
  for (let i = 0; i < bits.length; i += 8) {
    let cw = 0;
    for (let j = 0; j < 8; j++) cw = (cw << 1) | bits[i + j];
    codewords.push(cw);
  }
  const pad = [0xec, 0x11];
  let pi = 0;
  while (codewords.length < dataCw) {
    codewords.push(pad[pi % 2]);
    pi++;
  }

  const dataBlocks = [];
  const ecBlocks = [];
  let offset = 0;
  for (const [cnt, dcw] of blocks) {
    for (let i = 0; i < cnt; i++) {
      const blk = codewords.slice(offset, offset + dcw);
      offset += dcw;
      dataBlocks.push(blk);
      ecBlocks.push(rsRemainder(blk, ec));
    }
  }

  const interleaved = [];
  const maxDataLen = Math.max(...dataBlocks.map((b) => b.length));
  for (let i = 0; i < maxDataLen; i++) {
    for (const blk of dataBlocks) if (i < blk.length) interleaved.push(blk[i]);
  }
  for (let i = 0; i < ec; i++) {
    for (const blk of ecBlocks) interleaved.push(blk[i]);
  }

  const finalBits = [];
  for (const cw of interleaved) {
    for (let i = 7; i >= 0; i--) finalBits.push((cw >> i) & 1);
  }
  for (let i = 0; i < REM_BITS[ver]; i++) finalBits.push(0);
  return finalBits;
}

function buildMatrix(ver, bits) {
  const size = ver * 4 + 17;
  const mat = Array.from({ length: size }, () => new Array(size).fill(null));
  const reserved = Array.from({ length: size }, () => new Array(size).fill(false));

  const setFixed = (r, c, val) => {
    if (r >= 0 && r < size && c >= 0 && c < size) {
      mat[r][c] = val;
      reserved[r][c] = true;
    }
  };

  const placeFinder = (r0, c0) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const rr = r0 + r;
        const cc = c0 + c;
        if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
        const onOuter = r === 0 || r === 6 || c === 0 || c === 6;
        const onInner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        const inBox = r >= 0 && r <= 6 && c >= 0 && c <= 6;
        setFixed(rr, cc, inBox && (onOuter || onInner));
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  for (let i = 8; i < size - 8; i++) {
    setFixed(6, i, i % 2 === 0);
    setFixed(i, 6, i % 2 === 0);
  }

  const centers = QR_M_SPEC[ver].align;
  for (const r0 of centers) {
    for (const c0 of centers) {
      if (reserved[r0][c0]) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const val = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          setFixed(r0 + dr, c0 + dc, val);
        }
      }
    }
  }

  setFixed(size - 8, 8, true);

  for (let i = 0; i < 9; i++) {
    if (i !== 6) {
      reserved[8][i] = true;
      reserved[i][8] = true;
    }
  }
  for (let i = 0; i < 8; i++) {
    reserved[8][size - 1 - i] = true;
    if (i < 7) reserved[size - 1 - i][8] = true;
  }

  if (ver >= 7) {
    let vinfo = ver << 12;
    let rem = vinfo;
    for (let i = 17; i >= 12; i--) {
      if (rem & (1 << i)) rem ^= 0x1f25 << (i - 12);
    }
    vinfo |= rem;
    for (let i = 0; i < 18; i++) {
      const bit = Boolean((vinfo >> i) & 1);
      const r = Math.floor(i / 3);
      const c = size - 11 + (i % 3);
      setFixed(r, c, bit);
      setFixed(c, r, bit);
    }
  }

  let idx = 0;
  let col = size - 1;
  let dirUp = true;
  while (col > 0) {
    if (col === 6) col -= 1;
    const rows = dirUp
      ? Array.from({ length: size }, (_, k) => size - 1 - k)
      : Array.from({ length: size }, (_, k) => k);
    for (const r of rows) {
      for (const c of [col, col - 1]) {
        if (!reserved[r][c]) {
          mat[r][c] = idx < bits.length ? Boolean(bits[idx]) : false;
          idx++;
        }
      }
    }
    dirUp = !dirUp;
    col -= 2;
  }
  return { mat, reserved };
}

function applyMaskAndFormat(mat, reserved, maskId) {
  const size = mat.length;
  const masked = mat.map((row) => row.slice());
  const maskFn = [
    (r, c) => (r + c) % 2 === 0,
    (r) => r % 2 === 0,
    (r, c) => c % 3 === 0,
    (r, c) => (r + c) % 3 === 0,
    (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
    (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
    (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
    (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
  ][maskId];

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (!reserved[r][c] && maskFn(r, c)) masked[r][c] = !masked[r][c];
    }
  }

  const fmtData = (0b00 << 3) | maskId; // EC Level M = 00
  let rem = fmtData << 10;
  for (let i = 14; i >= 10; i--) {
    if (rem & (1 << i)) rem ^= 0x537 << (i - 10);
  }
  const fmt = ((fmtData << 10) | rem) ^ 0x5412;

  for (let i = 0; i < 6; i++) masked[8][i] = Boolean((fmt >> (14 - i)) & 1);
  masked[8][7] = Boolean((fmt >> 8) & 1);
  masked[8][8] = Boolean((fmt >> 7) & 1);
  masked[7][8] = Boolean((fmt >> 6) & 1);
  for (let i = 0; i < 6; i++) masked[5 - i][8] = Boolean((fmt >> (5 - i)) & 1);

  for (let i = 0; i < 7; i++) masked[size - 1 - i][8] = Boolean((fmt >> (14 - i)) & 1);
  for (let i = 0; i < 8; i++) masked[8][size - 8 + i] = Boolean((fmt >> (7 - i)) & 1);

  return masked;
}

function penaltyScore(grid) {
  const n = grid.length;
  let score = 0;

  for (let r = 0; r < n; r++) {
    let runLen = 1;
    for (let c = 1; c < n; c++) {
      if (grid[r][c] === grid[r][c - 1]) runLen++;
      else {
        if (runLen >= 5) score += 3 + (runLen - 5);
        runLen = 1;
      }
    }
    if (runLen >= 5) score += 3 + (runLen - 5);
  }

  for (let c = 0; c < n; c++) {
    let runLen = 1;
    for (let r = 1; r < n; r++) {
      if (grid[r][c] === grid[r - 1][c]) runLen++;
      else {
        if (runLen >= 5) score += 3 + (runLen - 5);
        runLen = 1;
      }
    }
    if (runLen >= 5) score += 3 + (runLen - 5);
  }

  for (let r = 0; r < n - 1; r++) {
    for (let c = 0; c < n - 1; c++) {
      const v = grid[r][c];
      if (v === grid[r][c + 1] && v === grid[r + 1][c] && v === grid[r + 1][c + 1]) score += 3;
    }
  }

  let dark = 0;
  for (const row of grid) for (const cell of row) if (cell) dark++;
  const pct = (dark * 100) / (n * n);
  score += Math.floor(Math.abs(pct - 50) / 5) * 10;
  return score;
}

export function renderQrSvg(text, { sizePx = 220, quiet = 3 } = {}) {
  const payload = new TextEncoder().encode(text);
  const ver = selectVersion(payload.length);
  const bits = encodeCodewords(payload, ver);
  const { mat, reserved } = buildMatrix(ver, bits);

  let bestGrid = null;
  let bestScore = Infinity;
  for (let m = 0; m < 8; m++) {
    const candidate = applyMaskAndFormat(mat, reserved, m);
    const sc = penaltyScore(candidate);
    if (sc < bestScore) {
      bestScore = sc;
      bestGrid = candidate;
    }
  }

  const n = bestGrid.length;
  const total = n + quiet * 2;
  const parts = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (bestGrid[r][c]) {
        parts.push(`M${c + quiet},${r + quiet}h1v1h-1z`);
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${sizePx}" height="${sizePx}" shape-rendering="crispEdges" role="img" aria-label="QR-Code für iPad-Buzzer"><rect width="${total}" height="${total}" rx="2" fill="#ffffff"/><path d="${parts.join('')}" fill="#0f172a"/></svg>`;
}
