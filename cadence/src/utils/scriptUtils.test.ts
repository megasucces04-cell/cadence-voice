import test from 'node:test';
import assert from 'node:assert/strict';
import {
  insertCueAtCursor,
  estimateSpokenSeconds,
  validateSingleSpeechInput,
  validateDialogueTurns,
  sanitizeSpeakerTag,
} from './scriptUtils';

test('insertCueAtCursor inserts vocal cue with balanced spacing', () => {
  const result = insertCueAtCursor('Hello world', 5, 5, '<breath>');
  assert.equal(result.text, 'Hello <breath> world');
  assert.equal(result.nextCursor, 'Hello <breath>'.length);
});

test('insertCueAtCursor replaces selected range cleanly', () => {
  const result = insertCueAtCursor('Wait for it now', 5, 11, '<gasp>');
  assert.equal(result.text, 'Wait <gasp> now');
});

test('estimateSpokenSeconds scales with word count and cues', () => {
  const empty = estimateSpokenSeconds('');
  assert.equal(empty, 0);

  const normal = estimateSpokenSeconds('One two three four five six seven eight nine ten.');
  const slow = estimateSpokenSeconds('One two three four five six seven eight nine ten.', 'slow');
  assert.ok(normal >= 1);
  assert.ok(slow >= normal);
});

test('validateSingleSpeechInput rejects empty and oversized scripts', () => {
  assert.equal(validateSingleSpeechInput('   ').valid, false);
  assert.equal(validateSingleSpeechInput('a').valid, false);
  assert.equal(validateSingleSpeechInput('Valid spoken sentence.').valid, true);
  assert.equal(validateSingleSpeechInput('x'.repeat(8001)).valid, false);
});

test('validateDialogueTurns enforces distinct speaker names and >= 2 non-empty turns', () => {
  const valid = validateDialogueTurns(
    [
      { speakerSlot: 'A', text: 'Welcome back.' },
      { speakerSlot: 'B', text: 'Thanks for having me.' },
    ],
    'Elena',
    'Marcus',
  );
  assert.equal(valid.valid, true);

  const sameName = validateDialogueTurns(
    [
      { speakerSlot: 'A', text: 'Hi' },
      { speakerSlot: 'B', text: 'Hey' },
    ],
    'Alex',
    'alex',
  );
  assert.equal(sameName.valid, false);

  const tooFew = validateDialogueTurns([{ speakerSlot: 'A', text: 'Solo line' }], 'Elena', 'Marcus');
  assert.equal(tooFew.valid, false);
});

test('sanitizeSpeakerTag strips colons and newlines', () => {
  assert.equal(sanitizeSpeakerTag(' Alex:\n ', 'Host A'), 'Alex');
  assert.equal(sanitizeSpeakerTag('  ', 'Host A'), 'Host A');
});
