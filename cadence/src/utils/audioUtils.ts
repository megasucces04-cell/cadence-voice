/**
 * Pure audio & text-chunking utilities shared across client and server.
 */

export function splitTextIntoChunks(text: string, maxChars = 950): string[] {
  const cleaned = text.replace(/\r\n/g, '\n').trim();
  if (!cleaned) return [];
  if (cleaned.length <= maxChars) return [cleaned];

  const paragraphs = cleaned.split(/\n+/).map((p) => p.trim()).filter(Boolean);
  const chunks: string[] = [];
  let current = '';

  const pushSentencePieces = (segment: string) => {
    // Split at sentence endings while keeping punctuation attached.
    const sentences = segment.match(/[^.!?]+(?:[.!?]+|$)/g) || [segment];
    for (const rawSentence of sentences) {
      const sentence = rawSentence.trim();
      if (!sentence) continue;

      if (sentence.length > maxChars) {
        // Fallback: split oversized sentence on commas/spaces.
        const words = sentence.split(/\s+/);
        let piece = '';
        for (const word of words) {
          if (!piece) {
            piece = word;
          } else if (piece.length + 1 + word.length <= maxChars) {
            piece += ' ' + word;
          } else {
            chunks.push(piece);
            piece = word;
          }
        }
        if (piece) {
          if (current) {
            chunks.push(current);
            current = '';
          }
          chunks.push(piece);
        }
        continue;
      }

      if (!current) {
        current = sentence;
      } else if (current.length + 1 + sentence.length <= maxChars) {
        current += ' ' + sentence;
      } else {
        chunks.push(current);
        current = sentence;
      }
    }
  };

  for (const para of paragraphs) {
    if (current && current.length + 1 + para.length <= maxChars) {
      current += '\n' + para;
    } else if (para.length <= maxChars) {
      if (current) chunks.push(current);
      current = para;
    } else {
      if (current) {
        chunks.push(current);
        current = '';
      }
      pushSentencePieces(para);
    }
  }

  if (current) {
    chunks.push(current);
  }

  return chunks;
}

/**
 * Finds the PCM data offset and size inside a standard WAV file.
 * Handles both 44-byte canonical headers and extended WAV chunks safely.
 */
export function parseWavMetadata(wavBytes: Uint8Array): {
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  dataOffset: number;
  dataSize: number;
  durationSeconds: number;
} {
  if (wavBytes.length < 44) {
    return {
      sampleRate: 24000,
      channels: 1,
      bitsPerSample: 16,
      dataOffset: 44,
      dataSize: 0,
      durationSeconds: 0,
    };
  }

  const view = new DataView(wavBytes.buffer, wavBytes.byteOffset, wavBytes.byteLength);
  const riff = String.fromCharCode(wavBytes[0], wavBytes[1], wavBytes[2], wavBytes[3]);
  if (riff !== 'RIFF') {
    // Treat as raw 24kHz 16-bit mono PCM if headerless
    const durationSeconds = wavBytes.length / (24000 * 2);
    return {
      sampleRate: 24000,
      channels: 1,
      bitsPerSample: 16,
      dataOffset: 0,
      dataSize: wavBytes.length,
      durationSeconds,
    };
  }

  let offset = 12;
  let sampleRate = 24000;
  let channels = 1;
  let bitsPerSample = 16;
  let dataOffset = 44;
  let dataSize = Math.max(0, wavBytes.length - 44);

  while (offset + 8 <= wavBytes.length) {
    const chunkId = String.fromCharCode(
      wavBytes[offset],
      wavBytes[offset + 1],
      wavBytes[offset + 2],
      wavBytes[offset + 3],
    );
    const chunkSize = view.getUint32(offset + 4, true);

    if (chunkId === 'fmt ' && offset + 24 <= wavBytes.length) {
      channels = view.getUint16(offset + 10, true) || 1;
      sampleRate = view.getUint32(offset + 12, true) || 24000;
      bitsPerSample = view.getUint16(offset + 22, true) || 16;
    } else if (chunkId === 'data') {
      dataOffset = offset + 8;
      dataSize = Math.min(chunkSize, wavBytes.length - dataOffset);
      break;
    }

    offset += 8 + chunkSize + (chunkSize % 2);
  }

  const bytesPerSecond = sampleRate * channels * (bitsPerSample / 8);
  const durationSeconds = bytesPerSecond > 0 ? dataSize / bytesPerSecond : 0;

  return {
    sampleRate,
    channels,
    bitsPerSample,
    dataOffset,
    dataSize,
    durationSeconds,
  };
}

/**
 * Wraps raw L16 PCM bytes into a standard 44-byte RIFF/WAV container.
 */
export function wrapPcmAsWav(
  pcmBytes: Uint8Array,
  sampleRate = 24000,
  channels = 1,
  bitsPerSample = 16,
): Uint8Array {
  const header = new ArrayBuffer(44);
  const view = new DataView(header);
  const byteRate = sampleRate * channels * (bitsPerSample / 8);
  const blockAlign = channels * (bitsPerSample / 8);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + pcmBytes.length, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM fmt chunk size
  view.setUint16(20, 1, true); // PCM format = 1
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeStr(36, 'data');
  view.setUint32(40, pcmBytes.length, true);

  const out = new Uint8Array(44 + pcmBytes.length);
  out.set(new Uint8Array(header), 0);
  out.set(pcmBytes, 44);
  return out;
}

/**
 * Concatenates multiple WAV buffers (all matching sample rate/format) into a single WAV file
 * by extracting each buffer's PCM data payload and writing a fresh RIFF header.
 */
export function concatenateWavBuffers(buffers: Uint8Array[]): Uint8Array {
  if (buffers.length === 0) return wrapPcmAsWav(new Uint8Array(0));
  if (buffers.length === 1) return buffers[0];

  const firstMeta = parseWavMetadata(buffers[0]);
  const pcmSegments: Uint8Array[] = [];
  let totalPcmBytes = 0;

  for (const buf of buffers) {
    const meta = parseWavMetadata(buf);
    const segment = buf.subarray(meta.dataOffset, meta.dataOffset + meta.dataSize);
    pcmSegments.push(segment);
    totalPcmBytes += segment.length;
  }

  const combinedPcm = new Uint8Array(totalPcmBytes);
  let cursor = 0;
  for (const seg of pcmSegments) {
    combinedPcm.set(seg, cursor);
    cursor += seg.length;
  }

  return wrapPcmAsWav(
    combinedPcm,
    firstMeta.sampleRate,
    firstMeta.channels,
    firstMeta.bitsPerSample,
  );
}

export function buildStyleInstruction(
  baseStyle: string,
  options: {
    pace?: 'slow' | 'natural' | 'brisk';
    emotion?: string;
    customDirection?: string;
  } = {},
): string {
  const parts: string[] = [];
  const trimmedBase = baseStyle.trim();
  if (trimmedBase) parts.push(trimmedBase);

  if (options.emotion && options.emotion !== 'Auto') {
    parts.push(`Emotional delivery: ${options.emotion}`);
  }

  if (options.pace === 'slow') {
    parts.push('Unhurried, deliberate pacing with natural breathing room between phrases');
  } else if (options.pace === 'brisk') {
    parts.push('Crisp, energetic, forward-moving conversational pace');
  } else {
    parts.push('Organic, human conversational pacing with subtle micro-pauses');
  }

  const custom = options.customDirection?.trim();
  if (custom) {
    parts.push(custom);
  }

  return parts.join('. ');
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}
