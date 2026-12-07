import { MARKER_COUNT, markerToSvg } from './aruco-dict.js';

/**
 * Parse a print range selection string into an array of 1-based card IDs.
 * Supported values: "all", "1-16", "17-32", or "single:<N>".
 */
export function resolvePrintIds(rangeSpec) {
  if (rangeSpec === '1-16') {
    return Array.from({ length: 16 }, (_, i) => i + 1);
  }
  if (rangeSpec === '17-32') {
    return Array.from({ length: 16 }, (_, i) => i + 17);
  }
  if (typeof rangeSpec === 'string' && rangeSpec.startsWith('single:')) {
    const id = Number.parseInt(rangeSpec.slice(7), 10);
    if (Number.isInteger(id) && id >= 1 && id <= MARKER_COUNT) {
      return [id];
    }
  }
  return Array.from({ length: MARKER_COUNT }, (_, i) => i + 1);
}

/**
 * Render a single A5-landscape Plickers card HTML string.
 */
export function renderPrintCardHtml(id) {
  const svg = markerToSvg(id, {
    className: 'print-marker-svg',
    ariaLabel: `Karte ${id}`,
  });

  return `
    <article class="print-card" aria-label="Karte Nummer ${id}">
      <span class="card-num">#${id}</span>
      <div class="card-stage">
        <span class="edge-letter edge-a" aria-hidden="true">A</span>
        <span class="edge-letter edge-b" aria-hidden="true">B</span>
        <span class="edge-letter edge-c" aria-hidden="true">C</span>
        <span class="edge-letter edge-d" aria-hidden="true">D</span>
        <div class="marker-frame">${svg}</div>
      </div>
    </article>
  `;
}

/**
 * Populate #print-root with A4 portrait sheets (2 A5 landscape cards per sheet).
 */
export function populatePrintSheets(printRoot, rangeSpec = 'all') {
  const ids = resolvePrintIds(rangeSpec);
  const pages = [];
  for (let i = 0; i < ids.length; i += 2) {
    const topCard = renderPrintCardHtml(ids[i]);
    const botCard =
      i + 1 < ids.length
        ? renderPrintCardHtml(ids[i + 1])
        : '<div class="print-card print-card-empty" aria-hidden="true"></div>';
    pages.push(`
      <section class="print-page">
        ${topCard}
        <div class="cut-guide" aria-hidden="true"></div>
        ${botCard}
      </section>
    `);
  }
  printRoot.innerHTML = pages.join('');
  return { cardCount: ids.length, pageCount: pages.length };
}
