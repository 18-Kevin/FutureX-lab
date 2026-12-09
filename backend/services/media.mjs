import zlib from 'node:zlib';

const MAX_TEXT_CHARS = 60000;
const MAX_SCAN_BYTES = 6_000_000;

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function round(value, digits = 2) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/* ----------------------------- text provenance ---------------------------- */

const STRONG_AI_PHRASES = [
  'it is important to note',
  'it is worth noting',
  'in conclusion',
  'delve into',
  'tapestry of',
  'testament to',
  'navigating the complexities',
  'in the ever-evolving landscape',
  'ever-evolving landscape',
  'multifaceted',
  'underscores the importance',
  'pivotal role',
  'seamless integration',
  'robust framework',
  'comprehensive understanding',
  'intricate interplay',
  'furthermore',
  'moreover',
  'in today’s fast-paced world',
  "in today's fast-paced world",
  'at the end of the day',
  'plays a crucial role',
  'a testament to',
  'unlock the potential',
  'harness the power',
  'game-changer',
  'paradigm shift',
  'foster collaboration',
  'nuanced understanding',
  'not only ... but also'
];

const WEAK_AI_PHRASES = [
  'additionally',
  'consequently',
  'significantly',
  'particularly',
  'essentially',
  'ultimately',
  'overall',
  'crucial',
  'vital',
  'leverage',
  'seamless',
  'innovative',
  'transformative',
  'holistic',
  'synergy',
  'streamline',
  'empower',
  'elevate',
  'unparalleled',
  'meticulous'
];

const CONTRACTION_REGEX = /\b(?:i'm|you're|we're|they're|don't|doesn't|didn't|can't|won't|isn't|aren't|wasn't|weren't|it's|that's|there's|i've|we've|you've|they've|i'll|we'll|you'll|they'll|i'd|we'd|you'd|they'd)\b/gi;

function splitSentences(text) {
  return text
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"'(])/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.split(/\s+/).length >= 3);
}

function stdev(values) {
  if (values.length < 2) return 0;
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const variance =
    values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (values.length - 1);
  return Math.sqrt(variance);
}

export function analyzeTextProvenance(rawText) {
  const text = String(rawText || '')
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    .trim()
    .slice(0, MAX_TEXT_CHARS);

  const words = text.match(/[A-Za-z0-9’'_-]+/g) || [];
  const wordCount = words.length;
  const sentences = splitSentences(text);
  const paragraphs = text.split(/\n\s*\n/).map((part) => part.trim()).filter((part) => part.split(/\s+/).length >= 8);

  const sentenceLengths = sentences.map((sentence) => sentence.split(/\s+/).filter(Boolean).length);
  const averageSentence = sentenceLengths.length
    ? sentenceLengths.reduce((sum, value) => sum + value, 0) / sentenceLengths.length
    : 0;
  const sentenceStdDev = stdev(sentenceLengths);
  const burstiness = averageSentence ? sentenceStdDev / averageSentence : 0;

  const sample = words.slice(0, 500).map((word) => word.toLowerCase());
  const lexicalDiversity = sample.length ? new Set(sample).size / sample.length : 0;

  const lower = text.toLowerCase();
  const strongHits = STRONG_AI_PHRASES.filter((phrase) => lower.includes(phrase));
  const weakHits = WEAK_AI_PHRASES.filter((phrase) => lower.includes(phrase));
  const contractionCount = (text.match(CONTRACTION_REGEX) || []).length;
  const contractionsPer1000 = wordCount ? (contractionCount / wordCount) * 1000 : 0;
  const emDashes = (text.match(/—/g) || []).length;
  const semicolons = (text.match(/;/g) || []).length;

  const startWords = sentences
    .map((sentence) => (sentence.match(/^[A-Za-z’']+/) || [''])[0].toLowerCase())
    .filter(Boolean);
  const startFrequency = startWords.reduce((map, word) => {
    map[word] = (map[word] || 0) + 1;
    return map;
  }, {});
  const mostRepeatedStart = Object.entries(startFrequency).sort((a, b) => b[1] - a[1])[0];
  const repeatedStartRatio =
    mostRepeatedStart && startWords.length ? mostRepeatedStart[1] / startWords.length : 0;

  let score = 48;
  score += clamp(strongHits.length * 5, 0, 25);
  score += clamp(weakHits.length * 1.5, 0, 9);

  if (burstiness && burstiness < 0.3) score += 10;
  else if (burstiness && burstiness < 0.4) score += 4;
  else if (burstiness > 0.58) score -= 9;
  else if (burstiness > 0.48) score -= 4;

  if (lexicalDiversity && lexicalDiversity < 0.34) score += 6;
  else if (lexicalDiversity > 0.54) score -= 6;

  if (wordCount >= 80) {
    if (contractionsPer1000 < 2) score += 6;
    else if (contractionsPer1000 > 12) score -= 8;
  }

  if (repeatedStartRatio > 0.3 && sentences.length >= 5) score += 4;
  if (emDashes >= 3 && wordCount < 900) score += 3;
  if (semicolons >= 4) score += 2;
  if (wordCount < 45) score += 6;

  score = clamp(Math.round(score), 8, 94);

  const confidence =
    wordCount < 80 ? 'low' : wordCount < 200 ? 'medium' : 'high';

  const verdict =
    score >= 78
      ? 'Strong AI-style signals'
      : score >= 62
        ? 'Mixed signals, leaning AI-assisted'
        : score >= 45
          ? 'Inconclusive'
          : 'Signals lean human-written';

  const signals = [];
  if (strongHits.length) {
    signals.push({
      id: 'ai-phrases',
      title: 'Common AI-style phrases',
      status: 'bad',
      detail: `Found ${strongHits.length} phrase${strongHits.length === 1 ? '' : 's'} often over-represented in generated text.`,
      evidence: strongHits.slice(0, 6).join(' · '),
      category: 'style'
    });
  }
  if (weakHits.length >= 4) {
    signals.push({
      id: 'word-choice',
      title: 'Generic corporate vocabulary',
      status: 'warn',
      detail: `${weakHits.length} generic filler words were repeated.`,
      evidence: weakHits.slice(0, 8).join(' · '),
      category: 'style'
    });
  }
  if (sentences.length >= 5) {
    if (burstiness < 0.32) {
      signals.push({
        id: 'rhythm',
        title: 'Uniform sentence rhythm',
        status: 'warn',
        detail: 'Sentence lengths vary little, a pattern common in generated drafts.',
        evidence: `Average ${round(averageSentence, 1)} words, variation ${round(burstiness, 2)}.`,
        category: 'structure'
      });
    } else if (burstiness > 0.52) {
      signals.push({
        id: 'rhythm-human',
        title: 'Natural sentence rhythm',
        status: 'good',
        detail: 'Sentence lengths vary widely, which is more typical of human drafting.',
        evidence: `Average ${round(averageSentence, 1)} words, variation ${round(burstiness, 2)}.`,
        category: 'structure'
      });
    }
  }
  if (wordCount >= 80) {
    if (contractionsPer1000 > 12) {
      signals.push({
        id: 'contractions',
        title: 'Frequent contractions',
        status: 'good',
        detail: 'The text uses contractions often, a weak human-style signal.',
        evidence: `${round(contractionsPer1000, 1)} per 1,000 words.`,
        category: 'style'
      });
    } else if (contractionsPer1000 < 2) {
      signals.push({
        id: 'no-contractions',
        title: 'Almost no contractions',
        status: 'warn',
        detail: 'The text avoids contractions almost completely.',
        evidence: `${round(contractionsPer1000, 1)} per 1,000 words.`,
        category: 'style'
      });
    }
  }
  if (lexicalDiversity && lexicalDiversity < 0.36) {
    signals.push({
      id: 'diversity',
      title: 'Narrow vocabulary range',
      status: 'warn',
      detail: 'The same words are reused frequently across the sample.',
      evidence: `Type-token ratio ${round(lexicalDiversity, 2)}.`,
      category: 'vocabulary'
    });
  }
  if (repeatedStartRatio > 0.3 && sentences.length >= 5) {
    signals.push({
      id: 'repeated-start',
      title: 'Repeated sentence openings',
      status: 'warn',
      detail: `The sentence opener “${mostRepeatedStart[0]}” begins ${Math.round(repeatedStartRatio * 100)}% of sentences.`,
      evidence: '',
      category: 'structure'
    });
  }
  if (wordCount < 80) {
    signals.push({
      id: 'short-sample',
      title: 'Short sample',
      status: 'warn',
      detail: 'Fewer than 80 words were supplied, so this estimate is weak.',
      evidence: `${wordCount} words.`,
      category: 'reliability'
    });
  }

  return {
    type: 'text',
    title: 'Text provenance estimate',
    score,
    scoreLabel:
      score >= 75
        ? 'Elevated synthetic-style signals'
        : score >= 55
          ? 'Some synthetic-style signals'
          : score >= 40
            ? 'Mixed or inconclusive signals'
            : 'Signals lean human-written',
    verdict,
    confidence,
    summary:
      `This stylometric pass produced a ${score}/100 synthetic-style signal score. ` +
      (strongHits.length
        ? `It found phrases such as “${strongHits[0]}”, but phrasing alone is not proof. `
        : 'No strong stock phrase was found. ') +
      'The score summarizes surface patterns, not the probability that AI wrote the text. Use the evidence as a prompt for review, not as a verdict on authorship.',
    takeaways: [
      strongHits.length ? `Phrases to review: ${strongHits.slice(0, 3).join(', ')}` : 'No strong AI stock phrases detected',
      `Sentence rhythm variation: ${round(burstiness, 2)} (${burstiness < 0.32 ? 'uniform' : burstiness > 0.52 ? 'varied' : 'moderate'})`,
      `Lexical diversity: ${round(lexicalDiversity, 2)}`,
      `Confidence: ${confidence} (${wordCount} words analysed)`
    ],
    signals,
    metrics: {
      wordCount,
      sentenceCount: sentences.length,
      paragraphCount: paragraphs.length,
      averageSentenceLength: round(averageSentence, 1),
      sentenceLengthStdDev: round(sentenceStdDev, 1),
      burstiness: round(burstiness, 2),
      lexicalDiversity: round(lexicalDiversity, 2),
      contractionsPer1000: round(contractionsPer1000, 1),
      emDashes,
      semicolons,
      strongPhraseMatches: strongHits,
      weakPhraseMatches: weakHits,
      repeatedStartRatio: round(repeatedStartRatio, 2),
      textPreview: text.slice(0, 400)
    },
    caveat:
      'Stylometry is probabilistic and can be wrong, especially for short text, non-native writers, edited drafts, or text written with AI assistance. It cannot establish authorship.',
    sourceText: text.slice(0, 8000)
  };
}

/* ------------------------------ binary helpers ---------------------------- */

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
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buffer.length >= 12 && buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') return 'webp';
  if (buffer.length >= 4 && buffer.subarray(0, 4).toString('ascii') === 'GIF8') return 'gif';
  if (buffer.length >= 12 && buffer.subarray(4, 8).toString('ascii') === 'ftyp') return 'avif/heif';
  if (buffer.length >= 2 && buffer.subarray(0, 2).toString('ascii') === 'BM') return 'bmp';
  if (mimeType.startsWith('image/')) return mimeType.slice(6);
  return 'unknown';
}

function parsePng(buffer) {
  const result = { width: null, height: null, textEntries: [], chunks: [] };
  let offset = 8;

  while (offset + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    if (length > 20_000_000 || offset + 12 + length > buffer.length) break;

    const data = buffer.subarray(offset + 8, offset + 8 + length);
    result.chunks.push(type);

    if (type === 'IHDR' && data.length >= 8) {
      result.width = data.readUInt32BE(0);
      result.height = data.readUInt32BE(4);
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
            value = zlib.inflateSync(compressed).toString('latin1');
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
                ? zlib.inflateSync(payload).toString('utf8')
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
  const result = { width: null, height: null, segments: [] };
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

    const dataStart = offset + 4;
    const data = buffer.subarray(dataStart, offset + 2 + length);
    const isSof = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);

    if (isSof && data.length >= 5) {
      result.height = data.readUInt16BE(1);
      result.width = data.readUInt16BE(3);
    }

    if (marker === 0xe1 || marker === 0xed) {
      result.segments.push(data.toString('latin1'));
    }

    offset += 2 + length;
  }

  return result;
}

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

function markerHits(scannedText, markers) {
  return markers
    .filter(([name, pattern]) => (pattern ? pattern.test(scannedText) : scannedText.toLowerCase().includes(name.toLowerCase())))
    .map(([name]) => name);
}

function plainMarkerHits(scannedText, markers) {
  const lower = scannedText.toLowerCase();
  return markers.filter((name) => lower.includes(name.toLowerCase()));
}

export function analyzeImageProvenance(buffer, { fileName = 'image', mimeType = '' } = {}) {
  const format = detectImageFormat(buffer, mimeType);
  const strings = scanStrings(buffer);
  const scanned = strings.join('\n');
  const png = format === 'png' ? parsePng(buffer) : null;
  const jpeg = format === 'jpeg' ? parseJpeg(buffer) : null;

  const width = png?.width || jpeg?.width || null;
  const height = png?.height || jpeg?.height || null;

  const metadataText = [
    scanned,
    ...(png?.textEntries.map((entry) => `${entry.keyword}: ${entry.value}`) || []),
    ...(jpeg?.segments || [])
  ].join('\n');

  const generatorHits = markerHits(metadataText, GENERATOR_MARKERS);
  const cameraHits = plainMarkerHits(metadataText, CAMERA_MARKERS);
  const editorHits = plainMarkerHits(metadataText, EDITOR_MARKERS);
  const hasC2pa = /c2pa|content credentials|manifest\s*store/i.test(metadataText);
  const hasExif = /exif/i.test(metadataText) || Boolean(jpeg?.segments.length);
  const pngTextKeys = png?.textEntries.map((entry) => entry.keyword.toLowerCase()) || [];
  const promptLike =
    pngTextKeys.some((key) => ['parameters', 'prompt', 'negative prompt', 'workflow', 'comment'].includes(key)) ||
    /negative prompt|sampler|cfg scale|steps:\s*\d+|seed:\s*\d+/i.test(metadataText);

  let score = 52;
  let verdict = 'Inconclusive';
  let confidence = 'low';

  if (generatorHits.length || promptLike) {
    score = promptLike ? 95 : 89;
    verdict = 'Synthetic-media metadata found';
    confidence = 'high';
  } else if (cameraHits.length && !editorHits.length) {
    score = 24;
    verdict = 'Camera-style metadata found';
    confidence = 'medium';
  } else if (cameraHits.length && editorHits.length) {
    score = 38;
    verdict = 'Camera metadata with editing software';
    confidence = 'medium';
  } else if (editorHits.length) {
    score = 45;
    verdict = 'Editing software metadata';
    confidence = 'medium';
  } else if (hasC2pa) {
    score = 50;
    verdict = 'Provenance manifest present';
    confidence = 'medium';
  } else if (!hasExif) {
    score = 54;
    verdict = 'No provenance metadata available';
    confidence = 'low';
  }

  score = clamp(Math.round(score), 5, 97);

  const signals = [];
  if (generatorHits.length) {
    signals.push({
      id: 'generator',
      title: 'AI generator marker',
      status: 'bad',
      detail: `The file contains metadata associated with: ${generatorHits.join(', ')}.`,
      evidence: generatorHits.join(', '),
      category: 'metadata'
    });
  }
  if (promptLike) {
    signals.push({
      id: 'prompt-metadata',
      title: 'Generation prompt embedded',
      status: 'bad',
      detail: 'Embedded text looks like a prompt/parameter block from an image generator.',
      evidence: pngTextKeys.filter((key) => ['parameters', 'prompt', 'workflow'].includes(key)).join(', ') || 'prompt / steps / sampler fields',
      category: 'metadata'
    });
  }
  if (cameraHits.length) {
    signals.push({
      id: 'camera',
      title: 'Camera metadata',
      status: 'good',
      detail: `Camera or device names appear in metadata: ${cameraHits.join(', ')}.`,
      evidence: cameraHits.join(', '),
      category: 'metadata'
    });
  }
  if (editorHits.length) {
    signals.push({
      id: 'editor',
      title: 'Editing software',
      status: 'warn',
      detail: `The file references editing software: ${editorHits.join(', ')}. Editing is normal but weakens provenance.`,
      evidence: editorHits.join(', '),
      category: 'metadata'
    });
  }
  if (hasC2pa) {
    signals.push({
      id: 'c2pa',
      title: 'Content credentials present',
      status: 'warn',
      detail: 'A C2PA-style provenance marker exists, but this tool cannot validate its signature.',
      evidence: 'C2PA / Content Credentials',
      category: 'provenance'
    });
  }
  if (!hasExif && !generatorHits.length) {
    signals.push({
      id: 'no-exif',
      title: 'Metadata stripped',
      status: 'warn',
      detail: 'No meaningful EXIF or provenance metadata was found. Most social platforms strip it.',
      evidence: '',
      category: 'metadata'
    });
  }
  if (width && height) {
    signals.push({
      id: 'dimensions',
      title: 'Image dimensions',
      status: 'good',
      detail: `The file is ${width} × ${height} pixels (${format.toUpperCase()}, ${(buffer.length / 1024).toFixed(1)} KB).`,
      evidence: `${width}x${height}`,
      category: 'file'
    });
  }

  return {
    type: 'image',
    title: 'Image provenance assessment',
    score,
    scoreLabel:
      score >= 80
        ? 'Strong synthetic-media markers'
        : score >= 60
          ? 'Some synthetic-media markers'
          : score >= 40
            ? 'Mixed or inconclusive metadata'
            : 'Camera-style metadata',
    verdict,
    confidence,
    summary:
      `This metadata-level check produced a ${score}/100 synthetic-media marker score. ` +
      (generatorHits.length
        ? `Generator metadata (${generatorHits.join(', ')}) is the strongest signal. `
        : cameraHits.length
          ? `Camera metadata (${cameraHits.slice(0, 3).join(', ')}) suggests a camera-origin file. `
          : 'No explicit generator marker was found. ') +
      'Pixel-level forensics are not performed, so treat this as partial evidence.',
    takeaways: [
      generatorHits.length ? `Generator metadata: ${generatorHits.join(', ')}` : 'No AI-generator metadata detected',
      cameraHits.length ? `Camera markers: ${cameraHits.join(', ')}` : 'No camera markers detected',
      width && height ? `Dimensions: ${width} × ${height}` : 'Dimensions could not be read',
      `Metadata can be stripped or forged; confidence is ${confidence}`
    ],
    signals,
    metrics: {
      fileName: String(fileName).slice(0, 200),
      format,
      mimeType: mimeType || null,
      bytes: buffer.length,
      width,
      height,
      hasExif,
      hasC2pa,
      generatorHits,
      cameraHits,
      editorHits,
      pngTextKeys,
      metadataEntryCount: png?.textEntries.length || jpeg?.segments.length || 0
    },
    caveat:
      'Metadata is easy to strip, edit, or forge. This check does not inspect pixels and cannot prove an image is authentic or synthetic.',
    sourceText: ''
  };
}

/* ------------------------------- video ---------------------------------- */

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
  if (buffer.length >= 12 && buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'AVI ') return 'avi';
  if (buffer.length >= 4 && buffer[0] === 0x00 && buffer[1] === 0x00 && buffer[2] === 0x01 && [0xba, 0xb3].includes(buffer[3])) return 'mpeg';
  if (mimeType.startsWith('video/')) return mimeType.slice(6);
  return 'unknown';
}

export function analyzeVideoProvenance(buffer, { fileName = 'video', mimeType = '' } = {}) {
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
  let verdict = 'Inconclusive';
  let confidence = 'low';

  if (generatorHits.length) {
    score = 88;
    verdict = 'AI-video platform metadata found';
    confidence = 'high';
  } else if (cameraHits.length && !editorHits.length) {
    score = 26;
    verdict = 'Camera-style metadata found';
    confidence = 'medium';
  } else if (cameraHits.length || editorHits.length) {
    score = 42;
    verdict = 'Camera/editor metadata found';
    confidence = 'medium';
  } else if (encoderMatch) {
    score = 46;
    verdict = 'Encoder metadata only';
    confidence = 'low';
  }

  score = clamp(Math.round(score), 5, 96);

  const signals = [];
  if (generatorHits.length) {
    signals.push({
      id: 'ai-video',
      title: 'AI-video platform marker',
      status: 'bad',
      detail: `Metadata references an AI video tool: ${generatorHits.join(', ')}.`,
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
      detail: `The container records a creation time of ${creationMatch[1]}.`,
      evidence: creationMatch[1],
      category: 'metadata'
    });
  }
  if (!hasMetadata) {
    signals.push({
      id: 'no-metadata',
      title: 'No usable metadata',
      status: 'warn',
      detail: 'No reliable container metadata was found. Frame-level analysis would be needed.',
      evidence: '',
      category: 'metadata'
    });
  }
  signals.push({
    id: 'scope',
    title: 'Metadata-level scan only',
    status: 'warn',
    detail: 'Frames and audio were not analysed. Deepfake detection would require a dedicated model.',
    evidence: '',
    category: 'scope'
  });

  return {
    type: 'video',
    title: 'Video provenance assessment',
    score,
    scoreLabel:
      score >= 80
        ? 'Strong synthetic-media markers'
        : score >= 55
          ? 'Some synthetic-media markers'
          : score >= 38
            ? 'Mixed or inconclusive metadata'
            : 'Conventional encoding metadata',
    verdict,
    confidence,
    summary:
      `This container-level scan produced a ${score}/100 synthetic-media marker score. ` +
      (generatorHits.length
        ? `Metadata references ${generatorHits.join(', ')}. `
        : 'No AI-video platform marker was found. ') +
      'Video frames and audio were not analysed, so the result is partial.',
    takeaways: [
      generatorHits.length ? `AI-video markers: ${generatorHits.join(', ')}` : 'No AI-video platform markers detected',
      creationMatch ? `Creation time: ${creationMatch[1]}` : 'No creation timestamp found',
      encoderMatch ? `Encoder: ${encoderMatch[1].trim()}` : 'No encoder signature found',
      'Frame-level detection is not yet part of this scan'
    ],
    signals,
    metrics: {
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
    caveat:
      'Container metadata is trivially removable and rarely survives social-media uploads. A clean result does not mean the video is real.',
    sourceText: ''
  };
}
