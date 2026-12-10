import { normalizeState, resetBoardProgress } from './state.js';

const MAX_RECOMMENDED_HASH_LENGTH = 3600;

function uint8ToBase64Url(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToUint8(b64url) {
  const padded = b64url.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64url.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function streamTransformBytes(bytes, streamCtor) {
  const cs = new streamCtor('deflate-raw');
  const writer = cs.writable.getWriter();
  writer.write(bytes);
  writer.close();
  const ab = await new Response(cs.readable).arrayBuffer();
  return new Uint8Array(ab);
}

/**
 * Strips runtime progress for clean board sharing/templates unless includeProgress is true.
 */
export function serializeBoardForExport(state, { includeProgress = false } = {}) {
  const target = includeProgress ? normalizeState(state) : resetBoardProgress(normalizeState(state));
  return JSON.stringify(target, null, 2);
}

export function parseImportedBoard(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    throw new Error('Die Datei enthält keine Daten.');
  }
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Ungültiges JSON-Format. Bitte eine gültige Jeopardy-JSON-Datei wählen.');
  }
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.categories)) {
    throw new Error('Ungültiges Jeopardy-Board: „categories“ fehlt.');
  }
  return normalizeState(parsed);
}

export async function encodeBoardToHash(state) {
  const clean = resetBoardProgress(normalizeState(state));
  const json = JSON.stringify(clean);
  const utf8 = new TextEncoder().encode(json);

  let payload;
  if (typeof CompressionStream === 'function') {
    try {
      const compressed = await streamTransformBytes(utf8, CompressionStream);
      payload = `z:${uint8ToBase64Url(compressed)}`;
    } catch {
      payload = `u:${uint8ToBase64Url(utf8)}`;
    }
  } else {
    payload = `u:${uint8ToBase64Url(utf8)}`;
  }

  const hash = `#b=${payload}`;
  return {
    hash,
    length: hash.length,
    isLong: hash.length > MAX_RECOMMENDED_HASH_LENGTH,
  };
}

export async function decodeBoardFromHash(hashString) {
  if (typeof hashString !== 'string') return null;
  const trimmed = hashString.startsWith('#') ? hashString.slice(1) : hashString;
  if (!trimmed.startsWith('b=')) return null;

  const token = trimmed.slice(2);
  let jsonBytes;

  if (token.startsWith('z:')) {
    if (typeof DecompressionStream !== 'function') {
      throw new Error('Dieser Browser unterstützt keine komprimierten Share-Links (DecompressionStream fehlt).');
    }
    const compressed = base64UrlToUint8(token.slice(2));
    jsonBytes = await streamTransformBytes(compressed, DecompressionStream);
  } else if (token.startsWith('u:')) {
    jsonBytes = base64UrlToUint8(token.slice(2));
  } else {
    throw new Error('Unbekanntes Share-Link-Format.');
  }

  const text = new TextDecoder().decode(jsonBytes);
  return parseImportedBoard(text);
}

export function makeExportFilename(title) {
  const slug = String(title || 'schuljeopardy')
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `${slug || 'schuljeopardy'}.jeopardy.json`;
}
