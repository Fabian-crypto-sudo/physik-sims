import { ANSWERS } from './debouncer.js';

function pad2(num) {
  return String(num).padStart(2, '0');
}

function formatLocalDateTime(now = new Date()) {
  const day = pad2(now.getDate());
  const month = pad2(now.getMonth() + 1);
  const year = now.getFullYear();
  const hours = pad2(now.getHours());
  const minutes = pad2(now.getMinutes());
  return `${day}.${month}.${year}, ${hours}:${minutes}`;
}

function buildNormalizedEntry({ number, title, total, counts, correctAnswer }) {
  const safeCounts = {
    A: counts?.A || 0,
    B: counts?.B || 0,
    C: counts?.C || 0,
    D: counts?.D || 0,
  };
  const percentages = {};
  for (const letter of ANSWERS) {
    percentages[letter] = total > 0 ? Math.round((safeCounts[letter] / total) * 100) : 0;
  }

  const validCorrect = ANSWERS.includes(correctAnswer) ? correctAnswer : null;
  const hitCount = validCorrect ? safeCounts[validCorrect] : null;
  const hitPercent =
    hitCount !== null && total > 0 ? Math.round((hitCount / total) * 100) : null;

  return {
    number,
    title: typeof title === 'string' ? title.trim() : '',
    total,
    counts: safeCounts,
    percentages,
    correctAnswer: validCorrect,
    hitCount,
    hitPercent,
  };
}

/**
 * Collects strictly anonymous aggregate results (counts & percentages only, zero card IDs)
 * from committed session history plus optional unscored live scan counts for the active question.
 */
export function collectExportEntries(
  sessionHistory,
  liveStats = null,
  liveCorrectAnswer = undefined
) {
  const questions = sessionHistory.getQuestions();
  const currentIdx = sessionHistory.getCurrentIndex();
  const entries = [];

  for (let idx = 0; idx < questions.length; idx++) {
    const q = questions[idx];
    const hasLive = idx === currentIdx && liveStats && liveStats.total > 0;
    if (hasLive) {
      const effectiveCorrect =
        liveCorrectAnswer !== undefined ? liveCorrectAnswer : q.correctAnswer;
      entries.push(
        buildNormalizedEntry({
          number: q.number,
          title: q.title,
          total: liveStats.total,
          counts: liveStats.counts,
          correctAnswer: effectiveCorrect,
        })
      );
    } else if (q.result && q.result.total > 0) {
      entries.push(
        buildNormalizedEntry({
          number: q.result.number,
          title: q.result.title,
          total: q.result.total,
          counts: q.result.counts,
          correctAnswer: q.result.correctAnswer,
        })
      );
    }
  }

  return entries;
}

export function buildExportFilename(ext = 'txt', now = new Date()) {
  const safeExt = ext === 'csv' ? 'csv' : 'txt';
  const yyyy = now.getFullYear();
  const mm = pad2(now.getMonth() + 1);
  const dd = pad2(now.getDate());
  const hh = pad2(now.getHours());
  const min = pad2(now.getMinutes());
  return `plickers-ergebnisse-${yyyy}-${mm}-${dd}_${hh}-${min}.${safeExt}`;
}

export function formatResultsText(entries, now = new Date()) {
  const dateLabel = formatLocalDateTime(now);
  const lines = [
    'Offline-Plickers — Anonyme Ergebnisübersicht',
    `Datum: ${dateLabel} Uhr`,
    `Fragen mit Ergebnissen: ${entries.length}`,
    'Hinweis: Rein anonyme Summen & Prozente ohne Kartennummern oder Schülernamen.',
    '',
  ];

  for (const entry of entries) {
    const heading = entry.title
      ? `Frage ${entry.number} — ${entry.title}`
      : `Frage ${entry.number}`;
    lines.push('------------------------------------------------------------');
    lines.push(heading);
    lines.push(`Erfasste Antworten: ${entry.total}`);
    if (entry.correctAnswer) {
      lines.push(
        `Richtige Antwort: ${entry.correctAnswer} (Trefferquote: ${entry.hitPercent} %, ${entry.hitCount} von ${entry.total})`
      );
    }
    lines.push('');

    for (const letter of ANSWERS) {
      const count = entry.counts[letter] || 0;
      const pct = entry.percentages[letter] || 0;
      const filled = Math.max(0, Math.min(10, Math.round(pct / 10)));
      const bar = '█'.repeat(filled) + '░'.repeat(10 - filled);
      const countStr = String(count).padStart(2, ' ');
      const pctStr = String(pct).padStart(3, ' ');
      const mark = entry.correctAnswer === letter ? '  [✓]' : '';
      lines.push(`  ${letter}: ${bar}  ${countStr}× (${pctStr} %)${mark}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}

function escapeCsvCell(value) {
  let str = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@]/.test(str)) {
    str = `'${str}`;
  }
  if (/[;"\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function formatResultsCsv(entries, now = new Date()) {
  const dateLabel = formatLocalDateTime(now);
  const header = [
    'Datum',
    'Frage',
    'Titel',
    'Antworten',
    'A Anzahl',
    'A %',
    'B Anzahl',
    'B %',
    'C Anzahl',
    'C %',
    'D Anzahl',
    'D %',
    'Richtige Antwort',
    'Trefferquote %',
  ];

  const rows = [header.map(escapeCsvCell).join(';')];
  for (const entry of entries) {
    const row = [
      dateLabel,
      entry.number,
      entry.title,
      entry.total,
      entry.counts.A,
      entry.percentages.A,
      entry.counts.B,
      entry.percentages.B,
      entry.counts.C,
      entry.percentages.C,
      entry.counts.D,
      entry.percentages.D,
      entry.correctAnswer || '',
      entry.hitPercent !== null ? entry.hitPercent : '',
    ];
    rows.push(row.map(escapeCsvCell).join(';'));
  }

  return `\uFEFF${rows.join('\r\n')}\r\n`;
}
