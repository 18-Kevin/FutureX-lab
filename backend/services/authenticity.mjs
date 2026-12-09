/*
 * Content-authenticity analysis with explicit capability boundaries.
 *
 * What this service actually does:
 *  - parses real container metadata (PNG text chunks, JPEG APP segments/EXIF)
 *  - detects C2PA/JUMBF manifests but does NOT verify signatures
 *  - reads JPEG quantization tables (descriptive compression evidence)
 *  - computes PNG pixel statistics (noise residual, clipping, blockiness)
 *  - runs bounded surface stylometry on text
 *
 * What it does NOT do, and will not claim to do:
 *  - detect AI-generated images, video or audio
 *  - verify C2PA signatures or content credentials
 *  - detect watermarks without a validated detector
 *  - analyse video frames or audio in production
 *
 * Copyright (c) 2026 FutureX Lab. All rights reserved.
 */

import zlib from 'node:zlib';
import { analyzeStylometry } from '../../shared/detection/stylometry.mjs';

const MAX_TEXT_CHARS = 60000;
const MAX_SCAN_BYTES = 6_000_000;
const MAX_PNG_PIXELS = 2_000_000;
const MAX_PNG_INFLATE = 40_000_000;

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function round(value, digits = 2) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function normalizeText(raw) {
  return String(raw || '')
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    .trim()
    .slice(0, MAX_TEXT_CHARS);
}

function baseCapabilities(overrides = {}) {
  return {
    metadata: { available: true, reliability: 'descriptive' },
    c2paManifest: { available: true, verified: false, reliability: 'structural' },
    syntheticMediaClassifier: {
      available: false,
      reason: 'No synthetic-media classifier with published precision and recall is bundled.'
    },
    watermarkDetector: {
      available: false,
      reason: 'No validated watermark detector is bundled; absence of a watermark proves nothing.'
    },
    videoFrameAnalysis: {
      available: false,
      reason: 'Frame and audio analysis are disabled because no validated model is bundled.'
    },
    authorshipAttribution: {
      available: false,
      reason: 'Writing-style statistics cannot establish who or what wrote a text.'
    },
    ...overrides
  };
}

/* --------------------------------- text --------------------------------- */

function stylometrySignals(style) {
  return (style.signals || []).map((signal) => ({
    id: signal.id,
    title: signal.title,
    status: signal.weight >= 12 ? 'bad' : 'warn',
    detail: signal.detail,
    category: 'style'
  }));
}

export function analyzeTextAuthenticity(rawText, { kind = 'text', extraction = null } = {}) {
  const text = normalizeText(rawText);
  const style = analyzeStylometry(text);
  const available = Boolean(style.available);

  let score = 50;
  let state = 'uncertain';
  let verdict = 'Inconclusive writing-style signals';
  let summary;

  if (!available) {
    summary =
      'There is not enough text for a meaningful writing-style comparison. This is not evidence for or against authenticity.';
  } else {
    score = style.score;
    if (style.score >= 65) {
      state = 'concerns';
      verdict = 'Several writing-style anomalies';
    } else if (style.score >= 45) {
      state = 'uncertain';
      verdict = 'Some writing-style anomalies';
    } else {
      state = 'low';
      verdict = 'Few writing-style anomalies';
    }
    summary =
      `Surface stylometry found ${style.signals.length} signal(s) with a descriptive anomaly score of ${style.score}/100. ` +
      'This measures writing patterns, not authorship. Human editing, translation and templates all produce similar patterns, so it is not proof that AI wrote the text.';
  }

  const signals = stylometrySignals(style);
  if (!available) {
    signals.push({
      id: 'short-sample',
      title: 'Text too short',
      status: 'warn',
      detail: style.reason || 'At least 25 words are needed for a bounded stylistic comparison.',
      category: 'reliability'
    });
  }
  signals.push({
    id: 'scope',
    title: 'Descriptive analysis only',
    status: 'warn',
    detail: 'No AI-authorship detector is bundled. These metrics flag patterns to review, not a conclusion.',
    category: 'scope'
  });

  return {
    type: 'authenticity',
    kind,
    title: kind === 'document' ? 'Document authenticity assessment' : 'Text authenticity assessment',
    score,
    scoreLabel: 'Writing-style anomaly score',
    verdict,
    state,
    confidence: available ? style.confidence : 'low',
    summary,
    takeaways: [
      available
        ? `Sentence-rhythm variation: ${style.metrics.burstiness} (0 is uniform, higher is more varied)`
        : 'Add more text for a meaningful comparison',
      available ? `Lexical diversity: ${style.metrics.lexicalDiversity}` : 'Stylometry was not applied',
      'No authorship or AI-detection verdict is produced',
      extraction ? `Extracted ${extraction.stats?.words?.toLocaleString?.() || extraction.stats?.words || 0} words from the document` : null
    ].filter(Boolean),
    signals,
    metrics: {
      kind,
      analysisFamily: 'authenticity',
      words: style.metrics.words,
      sentences: style.metrics.sentences,
      averageSentenceWords: style.metrics.averageSentenceWords,
      burstiness: style.metrics.burstiness,
      lexicalDiversity: style.metrics.lexicalDiversity,
      repeatedOpenings: style.metrics.repeatedOpenings,
      emDashes: style.metrics.emDashes,
      semicolons: style.metrics.semicolons,
      ...(extraction
        ? {
            format: extraction.kind,
            formatLabel: extraction.formatLabel,
            bytes: extraction.stats.bytes,
            documentWords: extraction.stats.words,
            paragraphs: extraction.stats.paragraphs,
            pages: extraction.stats.pages,
            truncated: extraction.stats.truncated,
            extractionWarnings: extraction.warnings
          }
        : {})
    },
    capabilities: baseCapabilities({
      stylometry: {
        available,
        reliability: 'experimental',
        note: 'Descriptive writing-pattern metrics only; no authorship claim.'
      }
    }),
    caveat:
      'Writing-style statistics are weak, context-dependent evidence. They cannot prove human or machine authorship and must not be used for enforcement decisions.',
    sourceText: ''
  };
}

/* ----------------------------- binary helpers ---------------------------- */

function scanStrings(buffer, limit = MAX_SCAN_BYTES) {
  const slice = buffer.subarray(0, Math.min(buffer.length, limit));
  const strings = slice.toString('latin1').match(/[\x20-\x7e]{4,}/g) || [];
  if (buffer.length > limit) {
    const tail = buffer.subarray(Math.max(0, buffer.length - 512_000));
    strings.push(...(tail.toString('latin1').match(/[\x20-\x7e]{4,}/g) || []));
  }
  return strings.slice(0, 20000);
}

function detectImageFormat(buffer, mimeType = '') {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpeg';
  if (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return 'png';
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  if (buffer.length >= 4 && buffer.subarray(0, 4).toString('ascii') === 'GIF8') return 'gif';
  if (buffer.length >= 12 && buffer.subarray(4, 8).toString('ascii') === 'ftyp') return 'avif/heif';
  if (buffer.length >= 2 && buffer.subarray(0, 2).toString('ascii') === 'BM') return 'bmp';
  if (mimeType.startsWith('image/')) return mimeType.slice(6);
  return 'unknown';
}

function parsePng(buffer) {
  const result = {
    width: null,
    height: null,
    bitDepth: null,
    colorType: null,
    interlace: null,
    textEntries: [],
    chunks: [],
    idat: [],
    hasC2paChunk: false
  };
  let offset = 8;

  while (offset + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    if (length > 20_000_000 || offset + 12 + length > buffer.length) break;

    const data = buffer.subarray(offset + 8, offset + 8 + length);
    result.chunks.push(type);
    if (type === 'caBX') result.hasC2paChunk = true;
    if (type === 'IDAT') result.idat.push(data);

    if (type === 'IHDR' && data.length >= 10) {
      result.width = data.readUInt32BE(0);
      result.height = data.readUInt32BE(4);
      result.bitDepth = data[8];
      result.colorType = data[9];
      result.interlace = data[12];
    }

    if (type === 'tEXt' || type === 'iTXt' || type === 'zTXt') {
      const zero = data.indexOf(0);
      if (zero > 0) {
        const keyword = data.subarray(0, zero).toString('latin1').slice(0, 80);
        let value = '';
        try {
          if (type === 'tEXt') {
            value = data.subarray(zero + 1).toString('latin1');
          } else if (type === 'zTXt') {
            const compressed = data.subarray(zero + 2);
            value = zlib.inflateSync(compressed, { maxOutputLength: 4_000_000 }).toString('latin1');
          } else if (type === 'iTXt') {
            const compressionFlag = data[zero + 1];
            let cursor = zero + 3;
            const languageEnd = data.indexOf(0, cursor);
            if (languageEnd !== -1) cursor = languageEnd + 1;
            const translatedEnd = data.indexOf(0, cursor);
            if (translatedEnd !== -1) cursor = translatedEnd + 1;
            const payload = data.subarray(cursor);
            value =
              compressionFlag === 1
                ? zlib.inflateSync(payload, { maxOutputLength: 4_000_000 }).toString('utf8')
                : payload.toString('utf8');
          }
        } catch {
          value = '';
        }
        if (value) result.textEntries.push({ keyword, value: value.slice(0, 4000) });
      }
    }

    if (type === 'IEND') break;
    offset += 12 + length;
  }

  return result;
}

function parseJpeg(buffer) {
  const result = { width: null, height: null, segments: [], quantization: [], hasC2pa: false };
  let offset = 2;

  while (offset + 4 <= buffer.length) {
    if (buffer[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = buffer[offset + 1];
    if (marker === 0xd8 || marker === 0xd9) {
      offset += 2;
      continue;
    }
    if (marker === 0xda) break;

    const length = buffer.readUInt16BE(offset + 2);
    if (length < 2 || offset + 2 + length > buffer.length) break;

    const data = buffer.subarray(offset + 4, offset + 2 + length);
    const isSof = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);

    if (isSof && data.length >= 5) {
      result.height = data.readUInt16BE(1);
      result.width = data.readUInt16BE(3);
    }

    if (marker === 0xe1 || marker === 0xed || marker === 0xeb) {
      result.segments.push(data);
      if (/c2pa|jumb|content credentials/i.test(data.toString('latin1'))) result.hasC2pa = true;
    }

    if (marker === 0xdb) {
      let cursor = 0;
      while (cursor < data.length) {
        const precision = data[cursor] >> 4;
        const id = data[cursor] & 0x0f;
        const size = 64 * (precision ? 2 : 1);
        if (cursor + 1 + size > data.length) break;
        result.quantization.push({ id, precision, values: [...data.subarray(cursor + 1, cursor + 1 + size)] });
        cursor += 1 + size;
      }
    }

    offset += 2 + length;
  }

  return result;
}

function parseExif(segment) {
  if (!segment || !/^Exif\0\0/.test(segment.toString('latin1'))) return null;
  const tiff = segment.subarray(6);
  if (tiff.length < 8) return null;
  const endian = tiff.subarray(0, 2).toString('ascii');
  const little = endian === 'II';
  const u16 = (offset) => (little ? tiff.readUInt16LE(offset) : tiff.readUInt16BE(offset));
  const u32 = (offset) => (little ? tiff.readUInt32LE(offset) : tiff.readUInt32BE(offset));
  if (u16(2) !== 42) return null;
  const ifd0 = u32(4);
  if (ifd0 + 2 > tiff.length) return null;

  const tags = {};
  const readIfd = (start, wanted) => {
    if (start + 2 > tiff.length) return;
    const count = u16(start);
    for (let index = 0; index < count && index < 200; index += 1) {
      const entry = start + 2 + index * 12;
      if (entry + 12 > tiff.length) break;
      const tag = u16(entry);
      if (!wanted.has(tag)) continue;
      const type = u16(entry + 2);
      const components = u32(entry + 4);
      let valueOffset = entry + 8;
      const byteLength = type === 2 ? components : type === 3 ? components * 2 : 0;
      if (byteLength > 4) valueOffset = u32(entry + 8);
      if (valueOffset + byteLength > tiff.length) continue;
      if (type === 2) {
        tags[tag] = tiff.subarray(valueOffset, valueOffset + byteLength).toString('utf8').replace(/\0+$/, '').trim();
      } else if (type === 3) {
        tags[tag] = u16(valueOffset);
      }
    }
  };

  readIfd(ifd0, new Set([0x010f, 0x0110, 0x0131, 0x0112]));
  const exifPointer = (() => {
    const count = u16(ifd0);
    for (let index = 0; index < count && index < 200; index += 1) {
      const entry = ifd0 + 2 + index * 12;
      if (entry + 12 > tiff.length) break;
      if (u16(entry) === 0x8769) return u32(entry + 8);
    }
    return null;
  })();
  if (exifPointer) readIfd(exifPointer, new Set([0x9003, 0x9004]));

  return {
    make: tags[0x010f] || null,
    model: tags[0x0110] || null,
    software: tags[0x0131] || null,
    orientation: tags[0x0112] || null,
    dateTimeOriginal: tags[0x9003] || null
  };
}

function analyzePngPixels(png) {
  const channels = { 0: 1, 2: 3, 4: 2, 6: 4 }[png.colorType];
  if (
    !png.idat.length ||
    png.bitDepth !== 8 ||
    png.interlace !== 0 ||
    !channels ||
    !png.width ||
    !png.height ||
    png.width * png.height > MAX_PNG_PIXELS
  ) {
    return {
      available: false,
      reason: 'Pixel statistics are only available for non-interlaced 8-bit PNG files up to 2 megapixels.'
    };
  }

  let raw;
  try {
    raw = zlib.inflateSync(Buffer.concat(png.idat), { maxOutputLength: MAX_PNG_INFLATE });
  } catch {
    return { available: false, reason: 'PNG pixel data could not be decompressed safely.' };
  }

  const rowBytes = png.width * channels;
  const expected = (rowBytes + 1) * png.height;
  if (raw.length < expected) {
    return { available: false, reason: 'PNG pixel data is incomplete.' };
  }

  const pixels = Buffer.alloc(rowBytes * png.height);
  for (let y = 0; y < png.height; y += 1) {
    const filter = raw[y * (rowBytes + 1)];
    const source = raw.subarray(y * (rowBytes + 1) + 1, y * (rowBytes + 1) + 1 + rowBytes);
    const target = pixels.subarray(y * rowBytes, (y + 1) * rowBytes);
    const previous = y > 0 ? pixels.subarray((y - 1) * rowBytes, y * rowBytes) : null;
    for (let x = 0; x < rowBytes; x += 1) {
      const left = x >= channels ? target[x - channels] : 0;
      const up = previous ? previous[x] : 0;
      const upLeft = previous && x >= channels ? previous[x - channels] : 0;
      let predictor = 0;
      if (filter === 1) predictor = left;
      else if (filter === 2) predictor = up;
      else if (filter === 3) predictor = Math.floor((left + up) / 2);
      else if (filter === 4) {
        const p = left + up - upLeft;
        const pa = Math.abs(p - left);
        const pb = Math.abs(p - up);
        const pc = Math.abs(p - upLeft);
        predictor = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
      }
      target[x] = (source[x] + predictor) & 0xff;
    }
  }

  const gray = new Float32Array(png.width * png.height);
  let saturated = 0;
  const sampleColors = new Set();
  const sampleStride = Math.max(1, Math.floor((png.width * png.height) / 50000));
  for (let index = 0; index < png.width * png.height; index += 1) {
    const offset = index * channels;
    const r = pixels[offset];
    const g = channels >= 3 ? pixels[offset + 1] : r;
    const b = channels >= 3 ? pixels[offset + 2] : r;
    gray[index] = 0.299 * r + 0.587 * g + 0.114 * b;
    for (let channel = 0; channel < channels; channel += 1) {
      if (pixels[offset + channel] === 0 || pixels[offset + channel] === 255) saturated += 1;
    }
    if (index % sampleStride === 0) sampleColors.add((r << 16) | (g << 8) | b);
  }

  let residualSum = 0;
  let residualSquare = 0;
  let count = 0;
  let boundarySum = 0;
  let boundaryCount = 0;
  let interiorSum = 0;
  let interiorCount = 0;
  for (let y = 1; y < png.height; y += 1) {
    for (let x = 1; x < png.width; x += 1) {
      const index = y * png.width + x;
      const predicted = (gray[index - 1] + gray[index - png.width]) / 2;
      const residual = gray[index] - predicted;
      residualSum += Math.abs(residual);
      residualSquare += residual * residual;
      count += 1;
      const difference = Math.abs(gray[index] - gray[index - 1]);
      if (x % 8 === 0) {
        boundarySum += difference;
        boundaryCount += 1;
      } else {
        interiorSum += difference;
        interiorCount += 1;
      }
    }
  }

  const meanAbsResidual = count ? residualSum / count : 0;
  const residualStdDev = count ? Math.sqrt(residualSquare / count) : 0;
  const boundaryMean = boundaryCount ? boundarySum / boundaryCount : 0;
  const interiorMean = interiorCount ? interiorSum / interiorCount : 0;
  const blockinessRatio = interiorMean > 0.001 ? boundaryMean / interiorMean : 1;

  return {
    available: true,
    pixels: png.width * png.height,
    meanAbsResidual: round(meanAbsResidual, 3),
    residualStdDev: round(residualStdDev, 3),
    saturationRatio: round(saturated / (png.width * png.height * channels), 4),
    uniqueSampledColors: sampleColors.size,
    blockinessRatio: round(blockinessRatio, 3),
    note: 'Descriptive pixel statistics. They are not a trained synthetic-image detector and have no published accuracy.'
  };
}

/* ---------------------------------- image -------------------------------- */

const GENERATOR_MARKERS = [
  ['Midjourney', /midjourney/i],
  ['Stable Diffusion', /stable[- ]?diffusion|sdxl|sd[- ]?xl|stablediffusion/i],
  ['ComfyUI', /comfyui/i],
  ['Automatic1111', /automatic1111|a1111/i],
  ['DALL·E / OpenAI', /dall[- ]?e\b|openai/i],
  ['Adobe Firefly', /adobe firefly|\bfirefly\b/i],
  ['FLUX', /black forest labs|\bflux\.?1\b|\bflux\b/i],
  ['NovelAI', /novelai/i],
  ['Leonardo AI', /leonardo\.ai/i],
  ['Ideogram', /ideogram/i],
  ['InvokeAI', /invokeai/i]
];

const CAMERA_MARKERS = [
  'Canon', 'Nikon', 'Sony', 'Fujifilm', 'Olympus', 'Panasonic', 'Leica',
  'Hasselblad', 'Samsung', 'Apple', 'iPhone', 'iPad', 'Pixel', 'Google',
  'Xiaomi', 'OnePlus', 'DJI', 'GoPro', 'Blackmagic', 'Ricoh', 'Pentax'
];

const EDITOR_MARKERS = [
  'Adobe Photoshop', 'Photoshop', 'Lightroom', 'GIMP', 'Affinity Photo',
  'Snapseed', 'Picsart', 'Pixelmator', 'Capture One', 'Darktable'
];

function markerHits(text, markers) {
  return markers
    .filter(([name, pattern]) =>
      pattern ? pattern.test(text) : text.toLowerCase().includes(name.toLowerCase())
    )
    .map(([name]) => name);
}

function plainMarkerHits(text, markers) {
  const lower = text.toLowerCase();
  return markers.filter((name) => lower.includes(name.toLowerCase()));
}

export function analyzeImageAuthenticity(buffer, { fileName = 'image', mimeType = '' } = {}) {
  const format = detectImageFormat(buffer, mimeType);
  const strings = scanStrings(buffer);
  const scanned = strings.join('\n');
  const png = format === 'png' ? parsePng(buffer) : null;
  const jpeg = format === 'jpeg' ? parseJpeg(buffer) : null;
  const exif = jpeg
    ? jpeg.segments.map(parseExif).find(Boolean) || null
    : null;

  const width = png?.width || jpeg?.width || null;
  const height = png?.height || jpeg?.height || null;

  const metadataText = [
    scanned,
    exif?.make || '',
    exif?.model || '',
    exif?.software || '',
    ...(png?.textEntries.map((entry) => `${entry.keyword}: ${entry.value}`) || []),
    ...(jpeg?.segments.map((segment) => segment.toString('latin1')) || [])
  ].join('\n');

  const generatorHits = markerHits(metadataText, GENERATOR_MARKERS);
  const cameraHits = plainMarkerHits(
    [exif?.make || '', exif?.model || '', metadataText].join(' '),
    CAMERA_MARKERS
  );
  const editorHits = [
    ...new Set([
      ...plainMarkerHits(metadataText, EDITOR_MARKERS),
      ...(exif?.software ? plainMarkerHits(exif.software, EDITOR_MARKERS) : [])
    ])
  ];
  const pngTextKeys = png?.textEntries.map((entry) => entry.keyword.toLowerCase()) || [];
  const promptLike =
    pngTextKeys.some((key) => ['parameters', 'prompt', 'negative prompt', 'workflow', 'comment'].includes(key)) ||
    /negative prompt|sampler|cfg scale|steps:\s*\d+|seed:\s*\d+/i.test(metadataText);
  const c2paPresent = Boolean(png?.hasC2paChunk || jpeg?.hasC2pa || /c2pa|content credentials|manifest store/i.test(metadataText));
  const hasExif = Boolean(exif?.make || exif?.model || exif?.dateTimeOriginal || jpeg?.segments.length);
  const pixels = png ? analyzePngPixels(png) : { available: false, reason: 'Pixel statistics are implemented for PNG only.' };

  let score = 45;
  let state = 'uncertain';
  let verdict = 'Inconclusive provenance';

  if (generatorHits.length || promptLike) {
    score = promptLike ? 90 : 84;
    state = 'concerns';
    verdict = 'Provenance concern: generator metadata';
  } else if (c2paPresent) {
    score = 32;
    state = 'low';
    verdict = 'Unverified C2PA manifest present';
  } else if (cameraHits.length && !editorHits.length) {
    score = 22;
    state = 'low';
    verdict = 'Camera-style metadata present';
  } else if (cameraHits.length && editorHits.length) {
    score = 40;
    state = 'uncertain';
    verdict = 'Camera metadata with editing history';
  } else if (editorHits.length) {
    score = 46;
    state = 'uncertain';
    verdict = 'Editing-software metadata only';
  } else if (!hasExif && !png?.textEntries.length) {
    score = 56;
    state = 'uncertain';
    verdict = 'No provenance metadata available';
  }

  if (pixels.available) {
    if (pixels.saturationRatio > 0.02) score += 4;
    if (pixels.meanAbsResidual < 0.35 && pixels.uniqueSampledColors > 5000) score += 4;
    if (pixels.blockinessRatio > 1.6) score += 3;
  }
  score = clamp(Math.round(score), 5, 95);
  if (score >= 65) state = 'concerns';
  else if (score < 40) state = 'low';
  else state = 'uncertain';

  const signals = [];
  if (generatorHits.length) {
    signals.push({
      id: 'generator',
      title: 'AI-generator metadata',
      status: 'bad',
      detail: `The file contains metadata associated with: ${generatorHits.join(', ')}. Metadata can be forged or inherited.`,
      evidence: generatorHits.join(', '),
      category: 'metadata'
    });
  }
  if (promptLike) {
    signals.push({
      id: 'prompt-metadata',
      title: 'Generation prompt embedded',
      status: 'bad',
      detail: 'Embedded text looks like a prompt or parameter block from an image generator. This is strong provenance evidence, not proof of the image content.',
      evidence: pngTextKeys.filter((key) => ['parameters', 'prompt', 'workflow'].includes(key)).join(', ') || 'prompt / steps / sampler fields',
      category: 'metadata'
    });
  }
  if (exif) {
    const parts = [exif.make, exif.model, exif.dateTimeOriginal].filter(Boolean);
    if (parts.length) {
      signals.push({
        id: 'exif',
        title: 'Camera EXIF fields',
        status: 'good',
        detail: `Parsed EXIF fields: ${parts.join(' · ')}. EXIF can be edited or copied between files.`,
        evidence: parts.join(' · '),
        category: 'metadata'
      });
    }
  }
  if (editorHits.length) {
    signals.push({
      id: 'editor',
      title: 'Editing software',
      status: 'warn',
      detail: `The file references editing software: ${editorHits.join(', ')}. Editing is normal and does not imply manipulation.`,
      evidence: editorHits.join(', '),
      category: 'metadata'
    });
  }
  if (c2paPresent) {
    signals.push({
      id: 'c2pa',
      title: 'C2PA manifest present (unverified)',
      status: 'warn',
      detail: 'A C2PA/JUMBF container marker exists. This service does not validate signatures, so the manifest claims are not trusted.',
      evidence: png?.hasC2paChunk ? 'PNG caBX chunk' : 'JPEG APP11 / metadata marker',
      category: 'provenance'
    });
  }
  if (!hasExif && !generatorHits.length) {
    signals.push({
      id: 'no-exif',
      title: 'No camera metadata',
      status: 'warn',
      detail: 'No usable EXIF or provenance metadata was found. Most social platforms strip it, so this is not evidence of manipulation.',
      evidence: '',
      category: 'metadata'
    });
  }
  if (pixels.available) {
    const notes = [
      `mean |residual| ${pixels.meanAbsResidual}`,
      `clipping ${(pixels.saturationRatio * 100).toFixed(2)}%`,
      `8×8 boundary ratio ${pixels.blockinessRatio}`
    ];
    signals.push({
      id: 'pixel-statistics',
      title: 'Descriptive pixel statistics',
      status: 'warn',
      detail: `${notes.join(' · ')}. These are descriptive measurements, not a synthetic-image verdict.`,
      evidence: notes.join(' · '),
      category: 'pixels'
    });
  } else {
    signals.push({
      id: 'pixel-unavailable',
      title: 'Pixel statistics unavailable',
      status: 'warn',
      detail: pixels.reason || 'Pixel statistics could not be computed for this format.',
      evidence: format,
      category: 'scope'
    });
  }
  signals.push({
    id: 'scope',
    title: 'No synthetic-media classifier',
    status: 'warn',
    detail: 'No AI-image detector with published accuracy is bundled. This assessment covers provenance and descriptive file signals only.',
    evidence: '',
    category: 'scope'
  });

  return {
    type: 'authenticity',
    kind: 'image',
    title: 'Image authenticity assessment',
    score,
    scoreLabel: 'Provenance concern score',
    verdict,
    state,
    confidence: generatorHits.length || c2paPresent ? 'high' : 'low',
    summary:
      `This provenance assessment produced a concern score of ${score}/100. ` +
      (generatorHits.length || promptLike
        ? 'Generator metadata is present, which is meaningful provenance evidence — but it is not proof about the depicted content. '
        : c2paPresent
          ? 'A C2PA manifest is present but its signature was not verified. '
          : cameraHits.length
            ? 'Camera-style metadata is present, though metadata can be copied. '
            : 'No generator marker was found, which does not mean the file is authentic. ') +
      'No synthetic-image classifier was applied, and pixel statistics are descriptive only.',
    takeaways: [
      generatorHits.length ? `Generator metadata: ${generatorHits.join(', ')}` : 'No generator metadata detected',
      c2paPresent ? 'C2PA manifest present but signature not verified' : 'No C2PA manifest detected',
      pixels.available ? `Pixel residual: ${pixels.meanAbsResidual}, clipping: ${(pixels.saturationRatio * 100).toFixed(2)}%` : 'Pixel statistics unavailable',
      'No AI-image detection claim is made'
    ],
    signals,
    metrics: {
      kind: 'image',
      analysisFamily: 'authenticity',
      fileName: String(fileName).slice(0, 200),
      format,
      mimeType: mimeType || null,
      bytes: buffer.length,
      width,
      height,
      hasExif,
      c2paPresent,
      generatorHits,
      cameraHits,
      editorHits,
      pngTextKeys,
      exif: exif || null,
      jpegQuantizationTables: jpeg?.quantization.length || 0,
      quantizationMean: jpeg?.quantization.length
        ? round(
            jpeg.quantization.flatMap((table) => table.values).reduce((sum, value) => sum + value, 0) /
              (jpeg.quantization.length * 64),
            1
          )
        : null,
      pixels
    },
    capabilities: baseCapabilities({
      pixelStatistics: {
        available: pixels.available,
        reliability: 'experimental',
        note: pixels.note || pixels.reason
      },
      jpegQuantization: {
        available: Boolean(jpeg),
        reliability: 'descriptive'
      }
    }),
    caveat:
      'Metadata can be stripped, edited or forged, and pixel statistics are not a validated synthetic-image detector. This result cannot prove an image is authentic or AI-generated.',
    sourceText: ''
  };
}

/* ---------------------------------- video -------------------------------- */

const VIDEO_GENERATOR_MARKERS = [
  ['OpenAI Sora', /\bsora\b|openai/i],
  ['Runway', /runway(m(l)?)?\b/i],
  ['Google Veo', /\bveo\b|google ai/i],
  ['Kling', /\bkling\b/i],
  ['Pika', /\bpika\b/i],
  ['Luma Dream Machine', /luma|dream machine/i],
  ['HeyGen', /heygen/i],
  ['Synthesia', /synthesia/i],
  ['D-ID', /\bd-id\b|d_id/i],
  ['Pictory', /pictory/i],
  ['InVideo', /invideo/i]
];

const VIDEO_EDITOR_MARKERS = [
  'Adobe Premiere', 'Premiere Pro', 'Final Cut', 'DaVinci Resolve', 'CapCut',
  'iMovie', 'Filmora', 'Vegas Pro', 'Avid Media Composer'
];

const VIDEO_CAMERA_MARKERS = [
  'Canon', 'Nikon', 'Sony', 'Panasonic', 'Fujifilm', 'GoPro', 'DJI',
  'Blackmagic', 'iPhone', 'Samsung', 'Pixel', 'Insta360'
];

function detectVideoFormat(buffer, mimeType = '') {
  if (buffer.length >= 12 && buffer.subarray(4, 8).toString('ascii') === 'ftyp') return 'mp4/mov';
  if (buffer.length >= 4 && buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3) return 'webm/mkv';
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'AVI '
  ) {
    return 'avi';
  }
  if (buffer.length >= 4 && buffer[0] === 0x00 && buffer[1] === 0x00 && buffer[2] === 0x01 && [0xba, 0xb3].includes(buffer[3])) return 'mpeg';
  if (mimeType.startsWith('video/')) return mimeType.slice(6);
  return 'unknown';
}

export function analyzeVideoAuthenticity(buffer, { fileName = 'video', mimeType = '' } = {}) {
  const format = detectVideoFormat(buffer, mimeType);
  const strings = scanStrings(buffer, 8_000_000);
  const scanned = strings.join('\n');

  const generatorHits = markerHits(scanned, VIDEO_GENERATOR_MARKERS);
  const editorHits = plainMarkerHits(scanned, VIDEO_EDITOR_MARKERS);
  const cameraHits = plainMarkerHits(scanned, VIDEO_CAMERA_MARKERS);
  const encoderMatch = /(?:encoder|software)\s*[:=]\s*([^\n\r]{2,80})/i.exec(scanned);
  const creationMatch =
    /(?:creation_time|creationdate|date)\s*[:=]\s*(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})/i.exec(scanned);
  const hasMetadata = Boolean(encoderMatch || creationMatch || /moov|udta|ilst|meta/i.test(scanned));

  let score = 50;
  let state = 'uncertain';
  let verdict = 'Inconclusive provenance';
  if (generatorHits.length) {
    score = 84;
    state = 'concerns';
    verdict = 'Provenance concern: AI-video platform metadata';
  } else if (cameraHits.length && !editorHits.length) {
    score = 28;
    state = 'low';
    verdict = 'Camera-style metadata present';
  } else if (cameraHits.length || editorHits.length) {
    score = 42;
    state = 'uncertain';
    verdict = 'Camera or editor metadata only';
  } else if (encoderMatch) {
    score = 46;
    state = 'uncertain';
    verdict = 'Encoder metadata only';
  }

  const signals = [];
  if (generatorHits.length) {
    signals.push({
      id: 'ai-video',
      title: 'AI-video platform marker',
      status: 'bad',
      detail: `Metadata references an AI video tool: ${generatorHits.join(', ')}. Metadata can be removed or forged.`,
      evidence: generatorHits.join(', '),
      category: 'metadata'
    });
  }
  if (cameraHits.length) {
    signals.push({
      id: 'camera',
      title: 'Camera metadata',
      status: 'good',
      detail: `Camera or device names appear in the container: ${cameraHits.join(', ')}.`,
      evidence: cameraHits.join(', '),
      category: 'metadata'
    });
  }
  if (editorHits.length) {
    signals.push({
      id: 'editor',
      title: 'Editing software',
      status: 'warn',
      detail: `The file references editing software: ${editorHits.join(', ')}.`,
      evidence: editorHits.join(', '),
      category: 'metadata'
    });
  }
  if (encoderMatch) {
    signals.push({
      id: 'encoder',
      title: 'Encoder signature',
      status: 'warn',
      detail: `Container metadata names the encoder: ${encoderMatch[1].trim()}. Encoders are weak evidence either way.`,
      evidence: encoderMatch[1].trim().slice(0, 120),
      category: 'metadata'
    });
  }
  if (creationMatch) {
    signals.push({
      id: 'created',
      title: 'Creation timestamp',
      status: 'good',
      detail: `The container records a creation time of ${creationMatch[1]}. Timestamps can be edited.`,
      evidence: creationMatch[1],
      category: 'metadata'
    });
  }
  if (!hasMetadata) {
    signals.push({
      id: 'no-metadata',
      title: 'No usable container metadata',
      status: 'warn',
      detail: 'No reliable container metadata was found. This is common after social-media processing.',
      evidence: '',
      category: 'metadata'
    });
  }
  signals.push({
    id: 'scope',
    title: 'Frame and audio analysis disabled',
    status: 'warn',
    detail: 'Video frames, audio and deepfake markers were not analysed because no validated model is bundled.',
    evidence: '',
    category: 'scope'
  });

  return {
    type: 'authenticity',
    kind: 'video',
    title: 'Video authenticity assessment',
    score,
    scoreLabel: 'Provenance concern score',
    verdict,
    state,
    confidence: generatorHits.length ? 'high' : 'low',
    summary:
      `This container-level provenance scan produced a concern score of ${score}/100. ` +
      (generatorHits.length
        ? `Metadata references ${generatorHits.join(', ')}. `
        : 'No AI-video platform marker was found. ') +
      'Frames and audio were not analysed, and no deepfake detector is bundled.',
    takeaways: [
      generatorHits.length ? `AI-video markers: ${generatorHits.join(', ')}` : 'No AI-video platform markers detected',
      creationMatch ? `Creation time: ${creationMatch[1]}` : 'No creation timestamp found',
      encoderMatch ? `Encoder: ${encoderMatch[1].trim()}` : 'No encoder signature found',
      'Frame and audio analysis is disabled'
    ],
    signals,
    metrics: {
      kind: 'video',
      analysisFamily: 'authenticity',
      fileName: String(fileName).slice(0, 200),
      format,
      mimeType: mimeType || null,
      bytes: buffer.length,
      generatorHits,
      cameraHits,
      editorHits,
      encoder: encoderMatch ? encoderMatch[1].trim().slice(0, 120) : null,
      creationTime: creationMatch ? creationMatch[1] : null,
      hasMetadata
    },
    capabilities: baseCapabilities(),
    caveat:
      'Container metadata is easy to remove and rarely survives social-media uploads. No frame, audio or deepfake analysis was performed. A clean result does not mean the video is real.',
    sourceText: ''
  };
}
