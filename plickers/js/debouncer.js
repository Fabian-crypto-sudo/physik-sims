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
 * Strictly RAM-only anonymous session & question planner (never persisted to disk/cookies/storage).
 */
export class SessionHistory {
  constructor() {
    this.resetSession();
  }

  _normalizeTitle(title) {
    return typeof title === 'string' ? title.trim().slice(0, 60) : '';
  }

  _normalizeAnswer(ans) {
    return ANSWERS.includes(ans) ? ans : null;
  }

  _recomputeResult(q) {
    if (!q.result) return;
    const total = q.result.total;
    const correct = q.correctAnswer;
    const hitCount = correct ? q.result.counts[correct] || 0 : null;
    const hitPercent =
      hitCount !== null && total > 0 ? Math.round((hitCount / total) * 100) : null;
    q.result.title = q.title;
    q.result.number = q.number;
    q.result.correctAnswer = correct;
    q.result.hitCount = hitCount;
    q.result.hitPercent = hitPercent;
  }

  getCurrentIndex() {
    return this._currentIndex;
  }

  getCurrentQuestion() {
    return this._questions[this._currentIndex];
  }

  getCurrentNumber() {
    return this.getCurrentQuestion().number;
  }

  getQuestions() {
    return this._questions.map((q) => ({
      ...q,
      result: q.result ? { ...q.result, counts: { ...q.result.counts } } : null,
    }));
  }

  getAll() {
    const out = [];
    for (let i = 0; i < this._questions.length; i++) {
      const q = this._questions[i];
      if (q.result) {
        out.push({
          ...q.result,
          counts: { ...q.result.counts },
          questionIndex: i,
        });
      }
    }
    return out;
  }

  addQuestion({ title = '', correctAnswer = null } = {}) {
    const nextNum =
      this._questions.length > 0
        ? this._questions[this._questions.length - 1].number + 1
        : 1;
    const q = {
      number: nextNum,
      title: this._normalizeTitle(title),
      correctAnswer: this._normalizeAnswer(correctAnswer),
      result: null,
    };
    this._questions.push(q);
    return q;
  }

  ensureQuestionCount(targetCount) {
    const count = Math.max(1, Math.min(30, targetCount | 0));
    while (this._questions.length < count) {
      this.addQuestion();
    }
    return this.getQuestions();
  }

  updateQuestion(index, { title, correctAnswer } = {}) {
    const q = this._questions[index];
    if (!q) return null;
    if (title !== undefined) {
      q.title = this._normalizeTitle(title);
    }
    if (correctAnswer !== undefined) {
      q.correctAnswer = this._normalizeAnswer(correctAnswer);
    }
    this._recomputeResult(q);
    return q;
  }

  selectQuestion(index) {
    if (index < 0 || index >= this._questions.length) return null;
    this._currentIndex = index;
    return this.getCurrentQuestion();
  }

  removeQuestion(index) {
    if (index < 0 || index >= this._questions.length) return;
    if (this._questions.length <= 1) {
      this.resetSession();
      return;
    }
    this._questions.splice(index, 1);
    for (let i = 0; i < this._questions.length; i++) {
      const q = this._questions[i];
      q.number = i + 1;
      this._recomputeResult(q);
    }
    if (index < this._currentIndex) {
      this._currentIndex -= 1;
    } else if (this._currentIndex >= this._questions.length) {
      this._currentIndex = this._questions.length - 1;
    }
  }

  record({ total, counts, correctAnswer } = {}) {
    if (!total || total <= 0) {
      return null;
    }
    const q = this.getCurrentQuestion();
    if (correctAnswer !== undefined) {
      q.correctAnswer = this._normalizeAnswer(correctAnswer);
    }
    const safeCounts = {
      A: counts.A || 0,
      B: counts.B || 0,
      C: counts.C || 0,
      D: counts.D || 0,
    };
    q.result = {
      number: q.number,
      title: q.title,
      total,
      counts: safeCounts,
      correctAnswer: q.correctAnswer,
      hitCount: null,
      hitPercent: null,
    };
    this._recomputeResult(q);
    const recorded = { ...q.result, counts: { ...q.result.counts } };
    this.advanceWithoutSaving();
    return recorded;
  }

  advanceWithoutSaving() {
    if (this._currentIndex < this._questions.length - 1) {
      this._currentIndex += 1;
    } else {
      this.addQuestion();
      this._currentIndex = this._questions.length - 1;
    }
  }

  clearResult(index) {
    const q = this._questions[index];
    if (!q) return false;
    q.result = null;
    return true;
  }

  clearAllResults() {
    for (let i = 0; i < this._questions.length; i++) {
      this._questions[i].result = null;
    }
    this._currentIndex = 0;
  }

  resetSession() {
    this._questions = [
      {
        number: 1,
        title: '',
        correctAnswer: null,
        result: null,
      },
    ];
    this._currentIndex = 0;
  }
}
