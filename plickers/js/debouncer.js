import { MARKER_COUNT } from './aruco-dict.js';

export const ANSWERS = ['A', 'B', 'C', 'D'];

/**
 * Temporal stabilization state machine for cards 1..32.
 * Requires `stabilityFrames` consistent frames before confirming a card
 * or updating its answer when a student rotates their card.
 */
export class ScanDebouncer {
  constructor({ stabilityFrames = 3, staleMs = 900, cardCount = MARKER_COUNT } = {}) {
    this.stabilityFrames = stabilityFrames;
    this.staleMs = staleMs;
    this.cardCount = cardCount;
    this._cards = Array.from({ length: cardCount }, () => ({
      confirmed: null,
      candidate: null,
      streak: 0,
      lastSeenMs: 0,
      justUpdatedMs: 0,
    }));
  }

  /**
   * Process one frame's detections and return events [{ type: 'new'|'changed', id, answer, from? }].
   */
  update(detections, nowMs = Date.now()) {
    const events = [];

    // Expire stale candidate streaks for cards not seen recently
    for (let i = 0; i < this.cardCount; i++) {
      const st = this._cards[i];
      if (st.streak > 0 && nowMs - st.lastSeenMs > this.staleMs) {
        st.candidate = null;
        st.streak = 0;
      }
    }

    for (let i = 0; i < detections.length; i++) {
      const det = detections[i];
      if (!det || det.id < 1 || det.id > this.cardCount) continue;

      const st = this._cards[det.id - 1];
      st.lastSeenMs = nowMs;

      if (!det.answer) {
        // Ambiguous diagonal angle: keep existing confirmed answer, pause streak advance
        continue;
      }

      if (st.candidate === det.answer) {
        st.streak += 1;
      } else {
        st.candidate = det.answer;
        st.streak = 1;
      }

      if (st.streak >= this.stabilityFrames) {
        if (st.confirmed === null) {
          st.confirmed = det.answer;
          st.justUpdatedMs = nowMs;
          events.push({ type: 'new', id: det.id, answer: det.answer });
        } else if (st.confirmed !== det.answer) {
          const prev = st.confirmed;
          st.confirmed = det.answer;
          st.justUpdatedMs = nowMs;
          events.push({ type: 'changed', id: det.id, from: prev, answer: det.answer });
        }
      }
    }

    return events;
  }

  getCardState(id) {
    if (id < 1 || id > this.cardCount) return null;
    return this._cards[id - 1];
  }

  getStats() {
    const counts = { A: 0, B: 0, C: 0, D: 0 };
    const scannedIds = [];
    for (let i = 0; i < this.cardCount; i++) {
      const ans = this._cards[i].confirmed;
      if (ans) {
        counts[ans] += 1;
        scannedIds.push(i + 1);
      }
    }
    return {
      total: scannedIds.length,
      counts,
      scannedIds,
    };
  }

  reset() {
    for (let i = 0; i < this.cardCount; i++) {
      const st = this._cards[i];
      st.confirmed = null;
      st.candidate = null;
      st.streak = 0;
      st.lastSeenMs = 0;
      st.justUpdatedMs = 0;
    }
  }
}

/**
 * Strictly RAM-only anonymous session history (never persisted to disk/cookies/storage).
 */
export class SessionHistory {
  constructor() {
    this._items = [];
    this._nextNumber = 1;
  }

  getCurrentNumber() {
    return this._nextNumber;
  }

  getAll() {
    return this._items.slice();
  }

  record({ total, counts, correctAnswer = null }) {
    if (!total || total <= 0) {
      return null;
    }
    const safeCounts = {
      A: counts.A || 0,
      B: counts.B || 0,
      C: counts.C || 0,
      D: counts.D || 0,
    };
    const hitCount = correctAnswer ? safeCounts[correctAnswer] || 0 : null;
    const hitPercent =
      hitCount !== null && total > 0 ? Math.round((hitCount / total) * 100) : null;

    const entry = {
      number: this._nextNumber,
      total,
      counts: safeCounts,
      correctAnswer,
      hitCount,
      hitPercent,
    };
    this._items.push(entry);
    this._nextNumber += 1;
    return entry;
  }

  advanceWithoutSaving() {
    this._nextNumber += 1;
  }
}
