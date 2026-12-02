import test from 'node:test';
import assert from 'node:assert/strict';
import {
  splitTextIntoChunks,
  wrapPcmAsWav,
  parseWavMetadata,
  concatenateWavBuffers,
  buildStyleInstruction,
  formatDuration,
} from './audioUtils';

test('splitTextIntoChunks keeps short text intact', () => {
  const input = 'Hello world. This is a natural voice test.';
  const chunks = splitTextIntoChunks(input, 200);
  assert.deepEqual(chunks, [input]);
});

test('splitTextIntoChunks splits long text at sentence boundaries under maxChars', () => {
  const s1 = 'First sentence is deliberately clear and concise.';
  const s2 = 'Second sentence adds extra natural cadence.';
  const s3 = 'Third sentence wraps up the paragraph smoothly.';
  const chunks = splitTextIntoChunks(`${s1} ${s2} ${s3}`, 100);
  assert.equal(chunks.length, 2);
  assert.ok(chunks[0].length <= 100);
  assert.ok(chunks[1].length <= 100);
  assert.ok(chunks[0].includes('First sentence'));
  assert.ok(chunks[1].includes('Third sentence'));
});

test('wrapPcmAsWav and parseWavMetadata round-trip 24kHz mono 16-bit PCM duration', () => {
  // 1 second of 24kHz 16-bit mono PCM = 48,000 bytes
  const pcm = new Uint8Array(48000);
  const wav = wrapPcmAsWav(pcm, 24000, 1, 16);
  assert.equal(wav.length, 44 + 48000);

  const meta = parseWavMetadata(wav);
  assert.equal(meta.sampleRate, 24000);
  assert.equal(meta.channels, 1);
  assert.equal(meta.bitsPerSample, 16);
  assert.equal(meta.dataSize, 48000);
  assert.equal(meta.durationSeconds, 1);
});

test('concatenateWavBuffers merges two WAV clips cleanly without extra headers', () => {
  const clipA = wrapPcmAsWav(new Uint8Array(24000).fill(1), 24000, 1, 16); // 0.5s
  const clipB = wrapPcmAsWav(new Uint8Array(24000).fill(2), 24000, 1, 16); // 0.5s
  const merged = concatenateWavBuffers([clipA, clipB]);

  assert.equal(merged.length, 44 + 48000);
  const meta = parseWavMetadata(merged);
  assert.equal(meta.dataSize, 48000);
  assert.equal(meta.durationSeconds, 1);
  assert.equal(merged[44], 1);
  assert.equal(merged[44 + 24000], 2);
});

test('buildStyleInstruction combines base style, emotion, and pace', () => {
  const out = buildStyleInstruction('Warm documentary narrator', {
    pace: 'slow',
    emotion: 'Reflective',
  });
  assert.ok(out.includes('Warm documentary narrator'));
  assert.ok(out.includes('Emotional delivery: Reflective'));
  assert.ok(out.includes('Unhurried'));
});

test('formatDuration renders mm:ss consistently', () => {
  assert.equal(formatDuration(0), '0:00');
  assert.equal(formatDuration(9.8), '0:09');
  assert.equal(formatDuration(65), '1:05');
  assert.equal(formatDuration(-3), '0:00');
});
