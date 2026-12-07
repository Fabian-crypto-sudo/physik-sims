// Canonical 32-marker 4x4 ArUco dictionary (IDs 1-32).
// Each 16-bit code encodes a 4x4 inner pattern (bit r*4 + c, 1 = white, 0 = black),
// surrounded by a 1-cell black border (6x6 total).
// Verified global minimum Hamming distance = 5 across all 128 rotated states.

export const MARKER_CODES = [
  0x47BF, 0x06C7, 0x03D9, 0x0DD5, 0x085B, 0x3ECB, 0x5139, 0x1D1C,
  0x18CC, 0x2AF5, 0x9EDD, 0x2382, 0x165E, 0x5895, 0x04F8, 0x18A3,
  0x176D, 0x4B3A, 0x59CB, 0x150B, 0x1A09, 0x32AF, 0x0DAE, 0x261B,
  0x237E, 0x2DFB, 0x0968, 0x3B97, 0x5F59, 0x5BAD, 0x11FF, 0x741D,
];

export const MARKER_COUNT = MARKER_CODES.length;

/**
 * Rotate a 4x4 16-bit pattern 90 degrees clockwise in screen/matrix coordinates
 * (r: 0..3 top->bottom, c: 0..3 left->right).
 * (r, c) -> (c, 3 - r)
 */
export function rotateCode90CW(code) {
  let out = 0;
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const bit = (code >> (r * 4 + c)) & 1;
      const nr = c;
      const nc = 3 - r;
      out |= bit << (nr * 4 + nc);
    }
  }
  return out;
}

/**
 * Rotate a 4x4 16-bit pattern k * 90 degrees clockwise (k in 0..3).
 */
export function rotateCodeCW(code, k) {
  let out = code;
  const steps = ((k % 4) + 4) % 4;
  for (let i = 0; i < steps; i++) {
    out = rotateCode90CW(out);
  }
  return out;
}

// O(1) lookup table for all 65,536 possible 4x4 bit patterns.
// Entry encoding when non-zero: (id << 3) | (rot << 1) | hamming
// where id is 1..32, rot is 0..3 (CW rotations from canonical), hamming is 0 or 1.
const DECODE_LUT = new Uint16Array(65536);

(function buildDecodeLut() {
  // Pass 1: exact matches (hamming = 0)
  for (let idx = 0; idx < MARKER_CODES.length; idx++) {
    const id = idx + 1;
    let code = MARKER_CODES[idx];
    for (let rot = 0; rot < 4; rot++) {
      DECODE_LUT[code] = (id << 3) | (rot << 1) | 0;
      code = rotateCode90CW(code);
    }
  }

  // Pass 2: 1-bit error tolerance (hamming = 1).
  // Since min Hamming distance across all 128 states is 5, 1-bit neighborhoods are strictly disjoint.
  for (let idx = 0; idx < MARKER_CODES.length; idx++) {
    const id = idx + 1;
    let code = MARKER_CODES[idx];
    for (let rot = 0; rot < 4; rot++) {
      for (let bit = 0; bit < 16; bit++) {
        const neighbor = code ^ (1 << bit);
        if (DECODE_LUT[neighbor] === 0) {
          DECODE_LUT[neighbor] = (id << 3) | (rot << 1) | 1;
        }
      }
      code = rotateCode90CW(code);
    }
  }
})();

/**
 * Decode a 16-bit 4x4 inner bitmask into { id, rot, hamming } or null.
 * `rot` (0..3) is how many 90-deg CW rotations the sampled pattern has relative to canonical.
 */
export function decodeBits(bits16) {
  const entry = DECODE_LUT[bits16 & 0xffff];
  if (entry === 0) return null;
  return {
    id: entry >> 3,
    rot: (entry >> 1) & 0x3,
    hamming: entry & 0x1,
  };
}

/**
 * Return 6x6 matrix (array of 6 arrays of 6 numbers: 0 = black, 1 = white) for marker ID 1..32.
 */
export function getMarkerMatrix(id) {
  if (id < 1 || id > MARKER_COUNT) {
    throw new RangeError(`Marker ID out of range (1..${MARKER_COUNT}): ${id}`);
  }
  const code = MARKER_CODES[id - 1];
  const grid = Array.from({ length: 6 }, () => new Uint8Array(6));
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      grid[r + 1][c + 1] = (code >> (r * 4 + c)) & 1;
    }
  }
  return grid;
}

/**
 * Generate a crisp SVG string for marker ID 1..32 with black background and white inner cells
 * (avoids sub-pixel seam artifacts when printed or scaled).
 */
export function markerToSvg(id, options = {}) {
  const {
    className = 'marker-svg',
    ariaLabel = `ArUco-Marker #${id}`,
  } = options;
  const grid = getMarkerMatrix(id);
  let whiteRects = '';
  for (let r = 1; r <= 4; r++) {
    for (let c = 1; c <= 4; c++) {
      if (grid[r][c] === 1) {
        whiteRects += `<rect x="${c}" y="${r}" width="1" height="1" fill="#ffffff"/>`;
      }
    }
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 6 6" ` +
    `class="${className}" role="img" aria-label="${ariaLabel}" shape-rendering="crispEdges">` +
    `<rect x="0" y="0" width="6" height="6" fill="#000000"/>` +
    whiteRects +
    `</svg>`
  );
}
