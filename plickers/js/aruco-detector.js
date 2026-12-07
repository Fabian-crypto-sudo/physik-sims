import { decodeBits } from './aruco-dict.js';

const DX8 = [0, 1, 1, 1, 0, -1, -1, -1];
const DY8 = [-1, -1, 0, 1, 1, 1, 0, -1];

/**
 * Pure-JS, zero-dependency 4x4 ArUco marker detector optimized for
 * real-time iPadOS Safari video frames and 6-8 m classroom distances.
 */
export class ArucoDetector {
  constructor() {
    this._w = 0;
    this._h = 0;
    this._gray = null;
    this._integral = null;
    this._bin = null;
    this._labels = null;

    // Reusable per-frame CCL buffers
    this._parent = new Int32Array(8192);
    this._minX = new Int32Array(8192);
    this._maxX = new Int32Array(8192);
    this._minY = new Int32Array(8192);
    this._maxY = new Int32Array(8192);
    this._area = new Int32Array(8192);
    this._startX = new Int32Array(8192);
    this._startY = new Int32Array(8192);

    // Reusable contour buffers (max perimeter pixels)
    this._contourX = new Int32Array(16384);
    this._contourY = new Int32Array(16384);

    // Reusable 8x8 homography linear system buffers
    this._mat = new Float64Array(8 * 9);
    this._cells = new Float64Array(36);
  }

  _ensureBuffers(w, h) {
    if (this._w === w && this._h === h) return;
    this._w = w;
    this._h = h;
    const n = w * h;
    this._gray = new Uint8Array(n);
    this._bin = new Uint8Array(n);
    this._labels = new Int32Array(n);
    this._integral = new Uint32Array((w + 1) * (h + 1));
  }

  _ensureLabelCapacity(needed) {
    if (needed < this._parent.length) return;
    let nextCap = this._parent.length * 2;
    while (nextCap <= needed) nextCap *= 2;
    const grow = (oldArr) => {
      const next = new Int32Array(nextCap);
      next.set(oldArr);
      return next;
    };
    this._parent = grow(this._parent);
    this._minX = grow(this._minX);
    this._maxX = grow(this._maxX);
    this._minY = grow(this._minY);
    this._maxY = grow(this._maxY);
    this._area = grow(this._area);
    this._startX = grow(this._startX);
    this._startY = grow(this._startY);
  }

  /**
   * Detect ArUco markers from an ImageData (RGBA Uint8ClampedArray).
   */
  detectFromImageData(imageData) {
    const { data, width, height } = imageData;
    this._ensureBuffers(width, height);
    const gray = this._gray;
    const n = width * height;
    for (let i = 0, p = 0; i < n; i++, p += 4) {
      gray[i] = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >> 8;
    }
    return this.detectFromGray(gray, width, height);
  }

  /**
   * Detect ArUco markers directly from a grayscale Uint8Array of size width * height.
   */
  detectFromGray(gray, width, height) {
    this._ensureBuffers(width, height);
    if (gray !== this._gray) {
      this._gray.set(gray);
    }

    this._adaptiveThreshold(this._gray, width, height);
    const numComponents = this._connectedComponents(width, height);
    const detections = [];

    const maxBboxW = width * 0.92;
    const maxBboxH = height * 0.92;

    for (let lbl = 1; lbl < numComponents; lbl++) {
      if (this._parent[lbl] !== lbl) continue;
      const area = this._area[lbl];
      if (area < 65) continue;

      const minX = this._minX[lbl];
      const maxX = this._maxX[lbl];
      const minY = this._minY[lbl];
      const maxY = this._maxY[lbl];
      const bw = maxX - minX + 1;
      const bh = maxY - minY + 1;

      if (bw < 12 || bh < 12 || bw > maxBboxW || bh > maxBboxH) continue;
      const aspect = bw > bh ? bw / bh : bh / bw;
      if (aspect > 2.6) continue;

      const count = this._traceOuterContour(
        lbl,
        this._startX[lbl],
        this._startY[lbl],
        bw,
        bh,
        width,
        height
      );
      if (count < 40) continue;

      const quad = this._extractQuad(count);
      if (!quad) continue;

      const refined = this._refineCorners(quad.corners, quad.indices, count);
      const decoded = this._sampleAndDecode(refined, this._gray, width, height);
      if (!decoded) continue;

      detections.push(decoded);
    }

    return this._deduplicate(detections);
  }

  _adaptiveThreshold(gray, w, h) {
    const integral = this._integral;
    const iw = w + 1;
    // Top row is already 0 if freshly allocated; zero row 0 explicitly for reuse.
    integral.fill(0, 0, iw);

    for (let y = 0; y < h; y++) {
      let rowSum = 0;
      const gRow = y * w;
      const iPrev = y * iw;
      const iCur = (y + 1) * iw;
      integral[iCur] = 0;
      for (let x = 0; x < w; x++) {
        rowSum += gray[gRow + x];
        integral[iCur + x + 1] = integral[iPrev + x + 1] + rowSum;
      }
    }

    const radius = Math.max(9, Math.min(32, Math.round(w / 68)));
    const offset = 6;
    const bin = this._bin;

    for (let y = 0; y < h; y++) {
      const y1 = y - radius < 0 ? 0 : y - radius;
      const y2 = y + radius >= h ? h - 1 : y + radius;
      const dy = y2 - y1 + 1;
      const r1 = y1 * iw;
      const r2 = (y2 + 1) * iw;
      const gRow = y * w;

      for (let x = 0; x < w; x++) {
        const x1 = x - radius < 0 ? 0 : x - radius;
        const x2 = x + radius >= w ? w - 1 : x + radius;
        const area = (x2 - x1 + 1) * dy;
        const sum =
          integral[r2 + x2 + 1] -
          integral[r1 + x2 + 1] -
          integral[r2 + x1] +
          integral[r1 + x1];
        const idx = gRow + x;
        bin[idx] = gray[idx] * area < sum - offset * area ? 1 : 0;
      }
    }
  }

  _findRoot(x) {
    const parent = this._parent;
    let r = x;
    while (parent[r] !== r) r = parent[r];
    while (parent[x] !== r) {
      const nxt = parent[x];
      parent[x] = r;
      x = nxt;
    }
    return r;
  }

  _unionRoots(a, b) {
    let ra = this._findRoot(a);
    let rb = this._findRoot(b);
    if (ra === rb) return ra;

    // Keep lexicographically smallest (startY, startX) on the surviving root
    if (
      this._startY[rb] < this._startY[ra] ||
      (this._startY[rb] === this._startY[ra] && this._startX[rb] < this._startX[ra])
    ) {
      const tmp = ra;
      ra = rb;
      rb = tmp;
    }

    this._parent[rb] = ra;
    if (this._minX[rb] < this._minX[ra]) this._minX[ra] = this._minX[rb];
    if (this._maxX[rb] > this._maxX[ra]) this._maxX[ra] = this._maxX[rb];
    if (this._minY[rb] < this._minY[ra]) this._minY[ra] = this._minY[rb];
    if (this._maxY[rb] > this._maxY[ra]) this._maxY[ra] = this._maxY[rb];
    this._area[ra] += this._area[rb];
    return ra;
  }

  _connectedComponents(w, h) {
    const bin = this._bin;
    const labels = this._labels;
    let nextLabel = 1;

    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const idx = row + x;
        if (bin[idx] === 0) {
          labels[idx] = 0;
          continue;
        }
        const leftLbl = x > 0 ? labels[idx - 1] : 0;
        const upLbl = y > 0 ? labels[idx - w] : 0;

        if (leftLbl === 0 && upLbl === 0) {
          this._ensureLabelCapacity(nextLabel);
          const lbl = nextLabel++;
          this._parent[lbl] = lbl;
          this._minX[lbl] = x;
          this._maxX[lbl] = x;
          this._minY[lbl] = y;
          this._maxY[lbl] = y;
          this._area[lbl] = 1;
          this._startX[lbl] = x;
          this._startY[lbl] = y;
          labels[idx] = lbl;
        } else if (leftLbl !== 0 && upLbl === 0) {
          const r = this._findRoot(leftLbl);
          labels[idx] = r;
          if (x < this._minX[r]) this._minX[r] = x;
          if (x > this._maxX[r]) this._maxX[r] = x;
          if (y > this._maxY[r]) this._maxY[r] = y;
          this._area[r]++;
        } else if (leftLbl === 0 && upLbl !== 0) {
          const r = this._findRoot(upLbl);
          labels[idx] = r;
          if (x < this._minX[r]) this._minX[r] = x;
          if (x > this._maxX[r]) this._maxX[r] = x;
          if (y > this._maxY[r]) this._maxY[r] = y;
          this._area[r]++;
        } else {
          const r = this._unionRoots(leftLbl, upLbl);
          labels[idx] = r;
          if (x < this._minX[r]) this._minX[r] = x;
          if (x > this._maxX[r]) this._maxX[r] = x;
          if (y > this._maxY[r]) this._maxY[r] = y;
          this._area[r]++;
        }
      }
    }

    // Flatten labels so Moore-neighbor tracing compares directly against root label
    const n = w * h;
    for (let i = 0; i < n; i++) {
      const l = labels[i];
      if (l !== 0) {
        let r = l;
        while (this._parent[r] !== r) r = this._parent[r];
        labels[i] = r;
      }
    }

    return nextLabel;
  }

  _traceOuterContour(targetLbl, startX, startY, bw, bh, w, h) {
    const labels = this._labels;
    const maxSteps = Math.min(this._contourX.length - 1, 2 * (bw + bh) * 4 + 128);
    if (this._contourX.length < maxSteps + 16) {
      this._contourX = new Int32Array(maxSteps + 1024);
      this._contourY = new Int32Array(maxSteps + 1024);
    }

    const startBackDir = 6; // West of topmost-leftmost pixel is guaranteed background
    let cx = startX;
    let cy = startY;
    let backDir = startBackDir;
    let count = 0;

    for (let step = 0; step < maxSteps; step++) {
      this._contourX[count] = cx;
      this._contourY[count] = cy;
      count++;

      let hitDir = -1;
      for (let i = 1; i <= 8; i++) {
        const dir = (backDir + i) & 7;
        const nx = cx + DX8[dir];
        const ny = cy + DY8[dir];
        if (nx >= 0 && nx < w && ny >= 0 && ny < h && labels[ny * w + nx] === targetLbl) {
          hitDir = dir;
          break;
        }
      }

      if (hitDir === -1) break;

      const nx = cx + DX8[hitDir];
      const ny = cy + DY8[hitDir];
      const nextBackDir = (hitDir & 1) === 0 ? (hitDir + 6) & 7 : (hitDir + 5) & 7;

      if (nx === startX && ny === startY && nextBackDir === startBackDir) {
        break;
      }

      cx = nx;
      cy = ny;
      backDir = nextBackDir;
    }

    return count;
  }

  _extractQuad(count) {
    const cx = this._contourX;
    const cy = this._contourY;

    // Approximate perimeter length
    let perim = 0;
    for (let i = 0; i < count; i++) {
      const j = (i + 1) % count;
      const dx = cx[j] - cx[i];
      const dy = cy[j] - cy[i];
      perim += Math.hypot(dx, dy);
    }
    if (perim < 42) return null;

    // Diameter endpoints on closed contour
    const x0 = cx[0];
    const y0 = cy[0];
    let idxA = 0;
    let bestD = -1;
    for (let i = 1; i < count; i++) {
      const d = (cx[i] - x0) * (cx[i] - x0) + (cy[i] - y0) * (cy[i] - y0);
      if (d > bestD) {
        bestD = d;
        idxA = i;
      }
    }

    const xA = cx[idxA];
    const yA = cy[idxA];
    let idxB = idxA;
    bestD = -1;
    for (let i = 0; i < count; i++) {
      const d = (cx[i] - xA) * (cx[i] - xA) + (cy[i] - yA) * (cy[i] - yA);
      if (d > bestD) {
        bestD = d;
        idxB = i;
      }
    }
    if (idxA === idxB) return null;

    const epsList = [
      Math.max(1.4, 0.036 * perim),
      Math.max(2.0, 0.055 * perim),
    ];

    for (let e = 0; e < epsList.length; e++) {
      const eps = epsList[e];
      const arc1 = this._collectArc(idxA, idxB, count);
      const arc2 = this._collectArc(idxB, idxA, count);
      const rdp1 = this._rdpOpen(arc1, eps);
      const rdp2 = this._rdpOpen(arc2, eps);

      // Combine without duplicate endpoints
      const combined = rdp1.slice(0, -1).concat(rdp2.slice(0, -1));
      if (combined.length < 4 || combined.length > 7) continue;

      // Prune shallow extra vertices down to 4
      const maxPruneDist = 0.065 * perim;
      while (combined.length > 4) {
        let minIdx = -1;
        let minDist = Infinity;
        const m = combined.length;
        for (let i = 0; i < m; i++) {
          const prev = combined[(i + m - 1) % m];
          const curr = combined[i];
          const next = combined[(i + 1) % m];
          const d = this._pointLineDist(
            cx[curr],
            cy[curr],
            cx[prev],
            cy[prev],
            cx[next],
            cy[next]
          );
          if (d < minDist) {
            minDist = d;
            minIdx = i;
          }
        }
        if (minIdx !== -1 && minDist < maxPruneDist) {
          combined.splice(minIdx, 1);
        } else {
          break;
        }
      }

      if (combined.length !== 4) continue;

      const pts = combined.map((idx) => ({ x: cx[idx], y: cy[idx] }));
      const idxs = combined.slice();

      // Ensure clockwise winding in screen coordinates (shoelace > 0)
      let shoelace = 0;
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) & 3;
        shoelace += pts[i].x * pts[j].y - pts[j].x * pts[i].y;
      }
      if (shoelace < 0) {
        pts.reverse();
        idxs.reverse();
        shoelace = -shoelace;
      }
      if (shoelace * 0.5 < 80) continue;

      // Validate strict convexity, edge lengths, and corner angles
      let valid = true;
      let minEdge = Infinity;
      let maxEdge = 0;

      for (let i = 0; i < 4; i++) {
        const p0 = pts[i];
        const p1 = pts[(i + 1) & 3];
        const p2 = pts[(i + 2) & 3];
        const v1x = p1.x - p0.x;
        const v1y = p1.y - p0.y;
        const v2x = p2.x - p1.x;
        const v2y = p2.y - p1.y;
        const len1 = Math.hypot(v1x, v1y);
        const len2 = Math.hypot(v2x, v2y);

        if (len1 < 10 || len2 < 10) {
          valid = false;
          break;
        }
        if (len1 < minEdge) minEdge = len1;
        if (len1 > maxEdge) maxEdge = len1;

        // Clockwise in screen coords (+x right, +y down) => v1 x v2 > 0
        const cross = v1x * v2y - v1y * v2x;
        if (cross <= 0) {
          valid = false;
          break;
        }

        const dot = v1x * v2x + v1y * v2y;
        const cosAngle = Math.abs(dot / (len1 * len2));
        if (cosAngle >= 0.88) {
          valid = false;
          break;
        }
      }

      if (!valid || maxEdge / minEdge > 2.6) continue;
      return { corners: pts, indices: idxs };
    }

    return null;
  }

  _collectArc(startIdx, endIdx, count) {
    const out = [];
    let i = startIdx;
    while (true) {
      out.push(i);
      if (i === endIdx) break;
      i = (i + 1) % count;
      if (out.length > count) break;
    }
    return out;
  }

  _pointLineDist(px, py, ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-9) return Math.hypot(px - ax, py - ay);
    return Math.abs(dx * (ay - py) - (ax - px) * dy) / Math.sqrt(lenSq);
  }

  _rdpOpen(indices, eps) {
    const n = indices.length;
    if (n <= 2) return indices.slice();

    const cx = this._contourX;
    const cy = this._contourY;
    const keep = new Uint8Array(n);
    keep[0] = 1;
    keep[n - 1] = 1;

    const stack = [[0, n - 1]];
    while (stack.length > 0) {
      const [s, e] = stack.pop();
      if (e - s <= 1) continue;
      const ax = cx[indices[s]];
      const ay = cy[indices[s]];
      const bx = cx[indices[e]];
      const by = cy[indices[e]];

      let maxD = -1;
      let maxI = -1;
      for (let i = s + 1; i < e; i++) {
        const d = this._pointLineDist(cx[indices[i]], cy[indices[i]], ax, ay, bx, by);
        if (d > maxD) {
          maxD = d;
          maxI = i;
        }
      }
      if (maxD > eps && maxI !== -1) {
        keep[maxI] = 1;
        stack.push([s, maxI], [maxI, e]);
      }
    }

    const res = [];
    for (let i = 0; i < n; i++) {
      if (keep[i]) res.push(indices[i]);
    }
    return res;
  }

  _refineCorners(corners, indices, count) {
    const cx = this._contourX;
    const cy = this._contourY;
    const lines = [];

    // Check contour traversal direction relative to corners
    for (let side = 0; side < 4; side++) {
      const sIdx = indices[side];
      const eIdx = indices[(side + 1) & 3];

      // Determine shorter/forward arc matching the edge midpoint
      const fwd = this._collectArc(sIdx, eIdx, count);
      const bwd = this._collectArc(eIdx, sIdx, count);
      const arc = fwd.length <= bwd.length ? fwd : bwd;

      if (arc.length < 10) {
        lines.push(null);
        continue;
      }

      const trim = Math.max(2, Math.floor(arc.length * 0.15));
      const start = trim;
      const end = arc.length - trim;
      const m = end - start;
      if (m < 5) {
        lines.push(null);
        continue;
      }

      let mx = 0;
      let my = 0;
      for (let k = start; k < end; k++) {
        const ci = arc[k];
        mx += cx[ci];
        my += cy[ci];
      }
      mx /= m;
      my /= m;

      let cxx = 0;
      let cyy = 0;
      let cxy = 0;
      for (let k = start; k < end; k++) {
        const ci = arc[k];
        const dx = cx[ci] - mx;
        const dy = cy[ci] - my;
        cxx += dx * dx;
        cyy += dy * dy;
        cxy += dx * dy;
      }

      // Line normal is eigenvector of smallest eigenvalue of covariance matrix
      const trace = cxx + cyy;
      const diff = cxx - cyy;
      const disc = Math.sqrt(diff * diff + 4 * cxy * cxy);
      const lambdaMin = 0.5 * (trace - disc);

      let nx;
      let ny;
      if (Math.abs(cxy) > 1e-6) {
        nx = cxy;
        ny = lambdaMin - cxx;
      } else if (cxx <= cyy) {
        nx = 1;
        ny = 0;
      } else {
        nx = 0;
        ny = 1;
      }

      const nLen = Math.hypot(nx, ny);
      if (nLen < 1e-6) {
        lines.push(null);
        continue;
      }
      nx /= nLen;
      ny /= nLen;
      lines.push({ a: nx, b: ny, c: -(nx * mx + ny * my) });
    }

    const refined = [];
    for (let i = 0; i < 4; i++) {
      const l1 = lines[(i + 3) & 3];
      const l2 = lines[i];
      const orig = corners[i];
      if (!l1 || !l2) {
        refined.push(orig);
        continue;
      }
      const det = l1.a * l2.b - l2.a * l1.b;
      if (Math.abs(det) < 1e-4) {
        refined.push(orig);
        continue;
      }
      const ix = (l1.b * l2.c - l2.b * l1.c) / det;
      const iy = (l2.a * l1.c - l1.a * l2.c) / det;
      if (Number.isFinite(ix) && Number.isFinite(iy) && Math.hypot(ix - orig.x, iy - orig.y) <= 2.5) {
        refined.push({ x: ix, y: iy });
      } else {
        refined.push(orig);
      }
    }
    return refined;
  }

  /**
   * Solve projective homography mapping unit square:
   * (0,0)->P0, (1,0)->P1, (1,1)->P2, (0,1)->P3
   */
  _solveHomography(p0, p1, p2, p3) {
    const srcX = [0, 1, 1, 0];
    const srcY = [0, 0, 1, 1];
    const dstX = [p0.x, p1.x, p2.x, p3.x];
    const dstY = [p0.y, p1.y, p2.y, p3.y];

    const M = this._mat;
    M.fill(0);

    for (let i = 0; i < 4; i++) {
      const u = srcX[i];
      const v = srcY[i];
      const x = dstX[i];
      const y = dstY[i];

      const r1 = (i * 2) * 9;
      M[r1 + 0] = u;
      M[r1 + 1] = v;
      M[r1 + 2] = 1;
      M[r1 + 6] = -u * x;
      M[r1 + 7] = -v * x;
      M[r1 + 8] = x;

      const r2 = (i * 2 + 1) * 9;
      M[r2 + 3] = u;
      M[r2 + 4] = v;
      M[r2 + 5] = 1;
      M[r2 + 6] = -u * y;
      M[r2 + 7] = -v * y;
      M[r2 + 8] = y;
    }

    // Gaussian elimination with partial pivoting (8x9)
    for (let col = 0; col < 8; col++) {
      let pivotRow = col;
      let maxVal = Math.abs(M[col * 9 + col]);
      for (let r = col + 1; r < 8; r++) {
        const val = Math.abs(M[r * 9 + col]);
        if (val > maxVal) {
          maxVal = val;
          pivotRow = r;
        }
      }
      if (maxVal < 1e-9) return null;
      if (pivotRow !== col) {
        const rA = col * 9;
        const rB = pivotRow * 9;
        for (let k = col; k < 9; k++) {
          const tmp = M[rA + k];
          M[rA + k] = M[rB + k];
          M[rB + k] = tmp;
        }
      }

      const piv = M[col * 9 + col];
      for (let r = col + 1; r < 8; r++) {
        const factor = M[r * 9 + col] / piv;
        if (factor === 0) continue;
        M[r * 9 + col] = 0;
        for (let k = col + 1; k < 9; k++) {
          M[r * 9 + k] -= factor * M[col * 9 + k];
        }
      }
    }

    const h = new Float64Array(9);
    h[8] = 1;
    for (let r = 7; r >= 0; r--) {
      let sum = M[r * 9 + 8];
      for (let k = r + 1; k < 8; k++) {
        sum -= M[r * 9 + k] * h[k];
      }
      h[r] = sum / M[r * 9 + r];
    }
    return h;
  }

  _sampleBilinear(gray, w, h, x, y) {
    if (x < 0) x = 0;
    else if (x > w - 1) x = w - 1;
    if (y < 0) y = 0;
    else if (y > h - 1) y = h - 1;

    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const x1 = x0 + 1 < w ? x0 + 1 : x0;
    const y1 = y0 + 1 < h ? y0 + 1 : y0;
    const fx = x - x0;
    const fy = y - y0;

    const i00 = y0 * w + x0;
    const i10 = y0 * w + x1;
    const i01 = y1 * w + x0;
    const i11 = y1 * w + x1;

    const top = gray[i00] + (gray[i10] - gray[i00]) * fx;
    const bot = gray[i01] + (gray[i11] - gray[i01]) * fx;
    return top + (bot - top) * fy;
  }

  _sampleAndDecode(corners, gray, w, h) {
    const H = this._solveHomography(corners[0], corners[1], corners[2], corners[3]);
    if (!H) return null;

    const cells = this._cells;
    const subOffsets = [-0.18, 0, 0.18];

    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 6; c++) {
        let sum = 0;
        for (let dv = 0; dv < 3; dv++) {
          const v = (r + 0.5 + subOffsets[dv]) / 6;
          for (let du = 0; du < 3; du++) {
            const u = (c + 0.5 + subOffsets[du]) / 6;
            const denom = H[6] * u + H[7] * v + H[8];
            if (Math.abs(denom) < 1e-6) return null;
            const px = (H[0] * u + H[1] * v + H[2]) / denom;
            const py = (H[3] * u + H[4] * v + H[5]) / denom;
            sum += this._sampleBilinear(gray, w, h, px, py);
          }
        }
        cells[r * 6 + c] = sum / 9;
      }
    }

    // 1D Otsu threshold over the 36 cell intensities
    let totalSum = 0;
    let minVal = 255;
    let maxVal = 0;
    for (let i = 0; i < 36; i++) {
      const val = cells[i];
      totalSum += val;
      if (val < minVal) minVal = val;
      if (val > maxVal) maxVal = val;
    }
    if (maxVal - minVal < 20) return null;

    let bestThresh = (minVal + maxVal) * 0.5;
    let bestVar = -1;
    let bestDarkMean = minVal;
    let bestLightMean = maxVal;

    for (let i = 0; i < 36; i++) {
      const cand = cells[i];
      let w0 = 0;
      let sum0 = 0;
      for (let j = 0; j < 36; j++) {
        if (cells[j] <= cand) {
          w0++;
          sum0 += cells[j];
        }
      }
      const w1 = 36 - w0;
      if (w0 === 0 || w1 === 0) continue;
      const m0 = sum0 / w0;
      const m1 = (totalSum - sum0) / w1;
      const between = w0 * w1 * (m0 - m1) * (m0 - m1);
      if (between > bestVar) {
        bestVar = between;
        bestThresh = (m0 + m1) * 0.5;
        bestDarkMean = m0;
        bestLightMean = m1;
      }
    }

    const contrast = bestLightMean - bestDarkMean;
    if (contrast < 20) return null;

    // Validate 20 outer black border cells (allow at most 1 border outlier from glare)
    let darkBorderCount = 0;
    let borderSum = 0;
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 6; c++) {
        if (r === 0 || r === 5 || c === 0 || c === 5) {
          const val = cells[r * 6 + c];
          borderSum += val;
          if (val < bestThresh) darkBorderCount++;
        }
      }
    }
    if (darkBorderCount < 19) return null;
    if (borderSum / 20 >= bestThresh - 3) return null;

    // Validate white quiet zone outside the 4 edges (at -0.5/6 and +6.5/6)
    let qChecked = 0;
    let qBright = 0;
    const qSamples = [0.2, 0.5, 0.8];
    const qPoints = [];
    for (let i = 0; i < 3; i++) {
      const t = qSamples[i];
      qPoints.push([t, -0.5 / 6], [t, 6.5 / 6], [-0.5 / 6, t], [6.5 / 6, t]);
    }
    for (let i = 0; i < qPoints.length; i++) {
      const u = qPoints[i][0];
      const v = qPoints[i][1];
      const denom = H[6] * u + H[7] * v + H[8];
      if (Math.abs(denom) < 1e-6) continue;
      const px = (H[0] * u + H[1] * v + H[2]) / denom;
      const py = (H[3] * u + H[4] * v + H[5]) / denom;
      if (px < 1 || px > w - 2 || py < 1 || py > h - 2) continue;
      qChecked++;
      if (this._sampleBilinear(gray, w, h, px, py) >= bestThresh - 4) {
        qBright++;
      }
    }
    if (qChecked >= 4 && qBright / qChecked < 0.7) return null;

    // Assemble 16-bit code from inner 4x4 grid (bit r*4 + c, 1 = white)
    let bits16 = 0;
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        if (cells[(r + 1) * 6 + (c + 1)] >= bestThresh) {
          bits16 |= 1 << (r * 4 + c);
        }
      }
    }

    const decoded = decodeBits(bits16);
    if (!decoded) return null;

    // Reorder corners to canonical [TL, TR, BR, BL]
    const k = decoded.rot;
    const TL = corners[k];
    const TR = corners[(k + 1) & 3];
    const BR = corners[(k + 2) & 3];
    const BL = corners[(k + 3) & 3];

    // Canonical UP vector points from bottom edge midpoint to top edge midpoint
    const upX = (TL.x + TR.x - (BL.x + BR.x)) * 0.5;
    const upY = (TL.y + TR.y - (BL.y + BR.y)) * 0.5;
    const angleDeg = (Math.atan2(upY, upX) * 180) / Math.PI;

    let answer = null;
    if (angleDeg >= -130 && angleDeg <= -50) {
      answer = 'A';
    } else if (angleDeg <= -140 || angleDeg >= 140) {
      answer = 'B';
    } else if (angleDeg >= 50 && angleDeg <= 130) {
      answer = 'C';
    } else if (angleDeg >= -40 && angleDeg <= 40) {
      answer = 'D';
    }

    const center = {
      x: (TL.x + TR.x + BR.x + BL.x) * 0.25,
      y: (TL.y + TR.y + BR.y + BL.y) * 0.25,
    };

    return {
      id: decoded.id,
      answer,
      ambiguous: answer === null,
      corners: [TL, TR, BR, BL],
      rawCorners: corners,
      center,
      hamming: decoded.hamming,
      contrast,
    };
  }

  _deduplicate(detections) {
    if (detections.length <= 1) return detections;
    const byId = new Map();
    for (let i = 0; i < detections.length; i++) {
      const det = detections[i];
      const prev = byId.get(det.id);
      if (
        !prev ||
        det.hamming < prev.hamming ||
        (det.hamming === prev.hamming && det.contrast > prev.contrast)
      ) {
        byId.set(det.id, det);
      }
    }
    return Array.from(byId.values());
  }
}
