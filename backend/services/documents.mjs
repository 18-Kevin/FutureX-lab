import zlib from 'node:zlib';
import { htmlToText, countWords } from './web.mjs';

/**
 * Best-effort, dependency-free document text extraction.
 *
 * Supported: TXT, Markdown, CSV, JSON, HTML, RTF, DOCX, PPTX and text-based PDF.
 * Scanned PDFs and image-only documents are intentionally not OCR'd here: the
 * response says so instead of inventing text. Files are processed in memory and
 * never written to disk.
 */

export const MAX_DOCUMENT_BYTES = 12 * 1024 * 1024;
const MAX_TEXT_CHARS = 120000;
const MAX_ZIP_ENTRIES = 2000;
const MAX_UNCOMPRESSED_BYTES = 80 * 1024 * 1024;

export class DocumentError extends Error {
  constructor(message, status = 422) {
    super(message);
    this.name = 'DocumentError';
    this.status = status;
  }
}

const FORMAT_LABELS = {
  pdf: 'PDF',
  docx: 'Word document',
  pptx: 'PowerPoint presentation',
  html: 'HTML page',
  rtf: 'Rich Text',
  markdown: 'Markdown',
  csv: 'CSV',
  json: 'JSON',
  text: 'Plain text'
};

function decodeEntities(value) {
  return String(value)
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)));
}

function cleanText(value) {
  return String(value || '')
    .replace(/\u0000/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim();
}

function decodeTextBuffer(buffer) {
  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) {
    return buffer.subarray(2).toString('utf16le');
  }
  if (buffer.length >= 2 && buffer[0] === 0xfe && buffer[1] === 0xff) {
    const swapped = Buffer.from(buffer.subarray(2));
    swapped.swap16();
    return swapped.toString('utf16le');
  }
  if (buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) {
    return buffer.subarray(3).toString('utf8');
  }

  const utf8 = buffer.toString('utf8');
  const replacementRatio = (utf8.match(/\uFFFD/g) || []).length / Math.max(utf8.length, 1);
  if (replacementRatio > 0.02) {
    // Windows-1252 fallback for older office exports.
    return buffer.toString('latin1');
  }
  return utf8;
}

function looksBinary(buffer) {
  if (!buffer.length) return false;
  const sample = buffer.subarray(0, Math.min(buffer.length, 4096));
  let suspicious = 0;
  for (const byte of sample) {
    if (byte === 0) return true;
    if (byte < 7 || (byte > 13 && byte < 32)) suspicious += 1;
  }
  return suspicious / sample.length > 0.08;
}

/* ---------------------------------- zip ---------------------------------- */

function findEndOfCentralDirectory(buffer) {
  const minimum = Math.max(0, buffer.length - 65557);
  for (let offset = buffer.length - 22; offset >= minimum; offset -= 1) {
    if (buffer.readUInt32LE(offset) === 0x06054b50) return offset;
  }
  return -1;
}

function unzip(buffer) {
  const eocd = findEndOfCentralDirectory(buffer);
  if (eocd < 0) throw new DocumentError('The Office file is not a valid ZIP archive.');

  const entryCount = buffer.readUInt16LE(eocd + 10);
  const centralOffset = buffer.readUInt32LE(eocd + 16);
  if (entryCount > MAX_ZIP_ENTRIES) {
    throw new DocumentError('The document contains too many embedded parts.');
  }

  const files = new Map();
  let cursor = centralOffset;
  let totalUncompressed = 0;

  for (let index = 0; index < entryCount; index += 1) {
    if (cursor + 46 > buffer.length || buffer.readUInt32LE(cursor) !== 0x02014b50) break;

    const method = buffer.readUInt16LE(cursor + 10);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const uncompressedSize = buffer.readUInt32LE(cursor + 24);
    const nameLength = buffer.readUInt16LE(cursor + 28);
    const extraLength = buffer.readUInt16LE(cursor + 30);
    const commentLength = buffer.readUInt16LE(cursor + 32);
    const localOffset = buffer.readUInt32LE(cursor + 42);
    const name = buffer
      .subarray(cursor + 46, cursor + 46 + nameLength)
      .toString('utf8')
      .replace(/\\/g, '/');

    totalUncompressed += uncompressedSize;
    if (totalUncompressed > MAX_UNCOMPRESSED_BYTES) {
      throw new DocumentError('The document expands beyond the safe processing limit.');
    }

    if (localOffset + 30 <= buffer.length && buffer.readUInt32LE(localOffset) === 0x04034b50) {
      const localNameLength = buffer.readUInt16LE(localOffset + 26);
      const localExtraLength = buffer.readUInt16LE(localOffset + 28);
      const dataStart = localOffset + 30 + localNameLength + localExtraLength;
      const dataEnd = Math.min(dataStart + compressedSize, buffer.length);
      const raw = buffer.subarray(dataStart, dataEnd);

      try {
        if (method === 0) {
          files.set(name, raw);
        } else if (method === 8) {
          files.set(name, zlib.inflateRawSync(raw, { maxOutputLength: MAX_UNCOMPRESSED_BYTES }));
        }
      } catch {
        // Ignore a single unreadable part; other parts may still be usable.
      }
    }

    cursor += 46 + nameLength + extraLength + commentLength;
  }

  return files;
}

function xmlText(value) {
  return decodeEntities(
    String(value)
      .replace(/<w:tab\b[^>]*\/>/gi, '\t')
      .replace(/<w:br\b[^>]*\/>/gi, '\n')
      .replace(/<a:br\b[^>]*\/>/gi, '\n')
      .replace(/<w:cr\b[^>]*\/>/gi, '\n')
      .replace(/<[^>]+>/g, '')
  );
}

function extractDocx(files) {
  const main = files.get('word/document.xml');
  if (!main) throw new DocumentError('This Word file has no readable document body.');

  const parts = ['word/document.xml', 'word/footnotes.xml', 'word/endnotes.xml'];
  const chunks = [];

  for (const part of parts) {
    const data = files.get(part);
    if (!data) continue;
    const xml = data.toString('utf8');
    const paragraphs = xml.split(/<\/w:p>/i);
    for (const paragraph of paragraphs) {
      const text = xmlText(paragraph);
      if (text.trim()) chunks.push(text.trim());
    }
  }

  return chunks.join('\n\n');
}

function extractPptx(files) {
  const slides = [...files.keys()]
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const aNumber = Number((a.match(/slide(\d+)\.xml/i) || [])[1] || 0);
      const bNumber = Number((b.match(/slide(\d+)\.xml/i) || [])[1] || 0);
      return aNumber - bNumber;
    });

  if (!slides.length) throw new DocumentError('This PowerPoint file has no readable slides.');

  return slides
    .map((name, index) => {
      const xml = files.get(name).toString('utf8');
      const paragraphs = xml.split(/<\/a:p>/i);
      const text = paragraphs
        .map((paragraph) => {
          const matches = [...paragraph.matchAll(/<a:t\b[^>]*>([\s\S]*?)<\/a:t>/gi)];
          return matches.map((match) => decodeEntities(match[1])).join('');
        })
        .filter((line) => line.trim())
        .join('\n');
      return text ? `Slide ${index + 1}\n${text}` : '';
    })
    .filter(Boolean)
    .join('\n\n');
}

/* ---------------------------------- pdf ---------------------------------- */

function decodePdfLiteral(value) {
  const source = value.slice(1, -1);
  let output = '';
  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (character !== '\\') {
      output += character;
      continue;
    }
    const next = source[index + 1];
    if (next === undefined) break;
    if (next === 'n') output += '\n';
    else if (next === 'r') output += '\r';
    else if (next === 't') output += '\t';
    else if (next === 'b') output += '\b';
    else if (next === 'f') output += '\f';
    else if (next === '(' || next === ')' || next === '\\') output += next;
    else if (next === '\n') {
      // Line continuation.
    } else if (/[0-7]/.test(next)) {
      const octal = source.slice(index + 1, index + 4).match(/^[0-7]{1,3}/);
      if (octal) {
        output += String.fromCharCode(parseInt(octal[0], 8));
        index += octal[0].length;
        continue;
      }
      output += next;
    } else {
      output += next;
    }
    index += 1;
  }
  return output;
}

function decodePdfHex(value) {
  const hex = value.slice(1, -1).replace(/\s+/g, '');
  if (!hex) return '';
  const padded = hex.length % 2 ? `${hex}0` : hex;
  const bytes = Buffer.from(padded, 'hex');
  if (bytes.length >= 2 && bytes.length % 2 === 0) {
    const evenHighBytes = bytes.filter((_, index) => index % 2 === 0).every((byte) => byte === 0);
    if (evenHighBytes) return bytes.toString('utf16le').replace(/\u0000/g, '');
  }
  return bytes.toString('latin1');
}

function decodePdfString(token) {
  if (!token) return '';
  if (token.startsWith('(')) return decodePdfLiteral(token);
  if (token.startsWith('<')) return decodePdfHex(token);
  return '';
}

function extractPdfContentStream(content) {
  const textBlocks = [];
  const blockRegex = /\bBT\b([\s\S]*?)\bET\b/g;
  let match;
  while ((match = blockRegex.exec(content)) !== null) textBlocks.push(match[1]);
  if (!textBlocks.length) textBlocks.push(content);

  const tokenRegex =
    /\((?:\\.|[^\\()])*\)|<[0-9A-Fa-f\s]*>|\[|\]|\/[^\s\[\]<>(){}]+|[-+]?(?:\d+\.?\d*|\.\d+)|[A-Za-z*'"]{1,4}/g;

  const lines = [];

  for (const block of textBlocks) {
    let line = '';
    let pending = '';
    let array = null;
    let bracketDepth = 0;
    const numbers = [];
    let token;

    const flush = () => {
      const value = line.replace(/[ \t]+/g, ' ').trim();
      if (value) lines.push(value);
      line = '';
    };

    tokenRegex.lastIndex = 0;
    while ((token = tokenRegex.exec(block)) !== null) {
      const value = token[0];

      if (value === '[') {
        bracketDepth += 1;
        if (bracketDepth === 1) array = [];
        continue;
      }
      if (value === ']') {
        bracketDepth = Math.max(0, bracketDepth - 1);
        continue;
      }
      if (value.startsWith('(') || value.startsWith('<')) {
        pending = decodePdfString(value);
        if (array) array.push(pending);
        continue;
      }
      if (/^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(value)) {
        numbers.push(Number(value));
        if (numbers.length > 6) numbers.shift();
        continue;
      }
      if (value.startsWith('/')) continue;

      if (value === 'Tj' || value === "'" || value === '"') {
        if (pending) {
          if (value === "'" || value === '"') flush();
          line += pending;
          pending = '';
        }
        if (value === "'" || value === '"') flush();
      } else if (value === 'TJ') {
        if (array) {
          line += array.join('');
          array = null;
          bracketDepth = 0;
        }
      } else if (value === 'T*') {
        flush();
      } else if (value === 'Td' || value === 'TD') {
        const y = numbers[numbers.length - 1];
        if (Number.isFinite(y) && y !== 0) flush();
        else line += ' ';
      } else if (value === 'Tm') {
        if (numbers.length >= 6) {
          const y = numbers[numbers.length - 1];
          const previous = numbers[numbers.length - 3];
          if (Number.isFinite(y) && Number.isFinite(previous) && y !== previous) flush();
        }
      }
    }
    flush();
  }

  return lines.join('\n');
}

function extractPdf(buffer) {
  const raw = buffer.toString('latin1');
  const streams = [];
  let cursor = 0;

  while (cursor < raw.length) {
    const start = raw.indexOf('stream', cursor);
    if (start === -1) break;
    if (raw.slice(Math.max(0, start - 3), start) === 'end') {
      cursor = start + 6;
      continue;
    }

    let dataStart = start + 6;
    if (raw[dataStart] === '\r') dataStart += 1;
    if (raw[dataStart] === '\n') dataStart += 1;

    const end = raw.indexOf('endstream', dataStart);
    if (end === -1) break;

    const dictStart = raw.lastIndexOf('<<', start);
    const dictionary = dictStart >= 0 ? raw.slice(dictStart, start) : '';
    let data = buffer.subarray(dataStart, end);

    try {
      if (/\/FlateDecode\b/.test(dictionary)) {
        data = zlib.inflateSync(data, { maxOutputLength: MAX_UNCOMPRESSED_BYTES });
      } else if (/\/ASCIIHexDecode\b/.test(dictionary)) {
        const hex = data.toString('latin1').replace(/>.*$/s, '').replace(/[^0-9a-f]/gi, '');
        data = Buffer.from(hex.length % 2 ? `${hex}0` : hex, 'hex');
      } else if (/\/ASCII85Decode\b/.test(dictionary)) {
        continue;
      }
    } catch {
      cursor = end + 9;
      continue;
    }

    if (data.length) streams.push(data.toString('latin1'));
    cursor = end + 9;
  }

  const text = streams
    .map((stream) => extractPdfContentStream(stream))
    .filter(Boolean)
    .join('\n\n');

  return cleanText(text);
}

/* -------------------------------- public --------------------------------- */

function detectKind(buffer, fileName, mimeType) {
  const lowerName = String(fileName || '').toLowerCase();
  const lowerMime = String(mimeType || '').toLowerCase();

  if (buffer.subarray(0, 5).toString('latin1') === '%PDF-') return 'pdf';
  if (buffer.subarray(0, 4).toString('latin1') === 'PK\u0003\u0004') return 'zip';
  if (buffer.subarray(0, 5).toString('latin1') === '{\\rtf') return 'rtf';
  if (/\.html?$/.test(lowerName) || lowerMime.includes('text/html')) return 'html';
  if (/\.md$|\.markdown$/.test(lowerName)) return 'markdown';
  if (/\.csv$/.test(lowerName) || lowerMime === 'text/csv') return 'csv';
  if (/\.json$/.test(lowerName) || lowerMime === 'application/json') return 'json';
  return 'text';
}

export function extractDocument(buffer, { fileName = 'document', mimeType = '' } = {}) {
  if (!Buffer.isBuffer(buffer) || !buffer.length) {
    throw new DocumentError('The document is empty.');
  }
  if (buffer.length > MAX_DOCUMENT_BYTES) {
    throw new DocumentError(
      `That document is ${(buffer.length / 1024 / 1024).toFixed(1)} MB. The limit is ${Math.round(MAX_DOCUMENT_BYTES / 1024 / 1024)} MB.`,
      413
    );
  }

  const detected = detectKind(buffer, fileName, mimeType);
  let kind = detected;
  let text = '';
  const warnings = [];

  if (detected === 'zip') {
    const files = unzip(buffer);
    if (files.has('word/document.xml')) {
      kind = 'docx';
      text = extractDocx(files);
    } else if ([...files.keys()].some((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))) {
      kind = 'pptx';
      text = extractPptx(files);
    } else {
      throw new DocumentError('That ZIP file is not a DOCX or PPTX document.');
    }
  } else if (detected === 'pdf') {
    text = extractPdf(buffer);
    if (text.length < 80) {
      warnings.push(
        'Very little text could be read. The PDF may be scanned, use embedded font encodings, or be image-only. Paste the text instead for a reliable analysis.'
      );
    }
  } else if (detected === 'html') {
    text = htmlToText(decodeTextBuffer(buffer));
  } else if (detected === 'rtf') {
    text = cleanText(
      decodeTextBuffer(buffer)
        .replace(/\\par[d]?/gi, '\n')
        .replace(/\\tab/gi, '\t')
        .replace(/\\'[0-9a-f]{2}/gi, ' ')
        .replace(/\\[a-z]+-?\d*\s?/gi, '')
        .replace(/[{}]/g, '')
    );
  } else {
    if (looksBinary(buffer)) {
      throw new DocumentError(
        'That file looks like a binary format this tool cannot read. Supported formats are PDF, DOCX, PPTX, TXT, Markdown, HTML, RTF, CSV and JSON.'
      );
    }
    text = decodeTextBuffer(buffer);
    if (detected === 'text' && /\.txt$/i.test(fileName)) kind = 'text';
    if (detected === 'text' && /\.md$|\.markdown$/i.test(fileName)) kind = 'markdown';
  }

  text = cleanText(text);
  if (!text) {
    throw new DocumentError(
      kind === 'pdf'
        ? 'No selectable text was found in this PDF. It is probably scanned; paste the text instead.'
        : 'No readable text was found in this document.'
    );
  }

  const truncated = text.length > MAX_TEXT_CHARS;
  if (truncated) {
    text = text.slice(0, MAX_TEXT_CHARS);
    warnings.push('The document was long, so only the first part was analysed.');
  }

  const pages =
    kind === 'pdf'
      ? Math.max(1, (buffer.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length)
      : kind === 'pptx'
        ? [...unzip(buffer).keys()].filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name)).length
        : null;

  const paragraphs = text.split(/\n\s*\n/).filter((part) => part.trim()).length;

  return {
    text,
    kind,
    formatLabel: FORMAT_LABELS[kind] || 'Document',
    warnings,
    stats: {
      characters: text.length,
      words: countWords(text),
      paragraphs,
      pages,
      truncated,
      bytes: buffer.length
    }
  };
}
