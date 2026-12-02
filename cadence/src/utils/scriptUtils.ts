export function insertCueAtCursor(
  text: string,
  selectionStart: number,
  selectionEnd: number,
  cue: string,
): { text: string; nextCursor: number } {
  const safeStart = Math.max(0, Math.min(selectionStart, text.length));
  const safeEnd = Math.max(safeStart, Math.min(selectionEnd, text.length));

  const before = text.slice(0, safeStart);
  const after = text.slice(safeEnd);

  const needsLeadingSpace = before.length > 0 && !/\s$/.test(before);
  const needsTrailingSpace = after.length > 0 && !/^\s/.test(after);

  const insertion = `${needsLeadingSpace ? ' ' : ''}${cue}${needsTrailingSpace ? ' ' : ''}`;
  const updated = `${before}${insertion}${after}`;
  const nextCursor = before.length + insertion.length;

  return { text: updated, nextCursor };
}

export function estimateSpokenSeconds(
  text: string,
  pace: 'slow' | 'natural' | 'brisk' = 'natural',
): number {
  const stripped = text
    .replace(/<[^>]+>/g, ' ')
    .replace(/\|[^|]+\|/g, ' word ')
    .trim();
  if (!stripped) return 0;

  const words = stripped.split(/\s+/).filter(Boolean).length;
  const wpm = pace === 'slow' ? 125 : pace === 'brisk' ? 175 : 148;
  const cueCount = (text.match(/<(?:breath|laugh|gasp|sigh)>/gi) || []).length;
  return Math.max(1, Math.round((words / wpm) * 60 + cueCount * 0.6));
}

export function validateSingleSpeechInput(text: string): { valid: boolean; error?: string } {
  const trimmed = text.trim();
  if (!trimmed) {
    return { valid: false, error: 'Enter a script or choose a preset before generating speech.' };
  }
  if (trimmed.length < 2) {
    return { valid: false, error: 'Script must be at least 2 characters long.' };
  }
  if (trimmed.length > 8000) {
    return { valid: false, error: 'Script exceeds the 8,000-character studio limit per take.' };
  }
  return { valid: true };
}

export function validateDialogueTurns(
  turns: Array<{ speakerSlot: 'A' | 'B'; text: string }>,
  speakerAName: string,
  speakerBName: string,
): { valid: boolean; error?: string } {
  if (!speakerAName.trim() || !speakerBName.trim()) {
    return { valid: false, error: 'Both speakers must have non-empty names.' };
  }
  if (speakerAName.trim().toLowerCase() === speakerBName.trim().toLowerCase()) {
    return { valid: false, error: 'Speaker A and Speaker B must have distinct names.' };
  }
  const nonEmptyTurns = turns.filter((t) => t.text.trim().length > 0);
  if (nonEmptyTurns.length < 2) {
    return { valid: false, error: 'Add at least 2 non-empty dialogue turns to synthesize a conversation.' };
  }
  const totalChars = nonEmptyTurns.reduce((sum, t) => sum + t.text.trim().length, 0);
  if (totalChars > 8000) {
    return { valid: false, error: 'Dialogue exceeds the 8,000-character studio limit per take.' };
  }
  return { valid: true };
}

export function sanitizeSpeakerTag(name: string, fallback: string): string {
  const cleaned = name.replace(/[:\n\r]/g, '').trim();
  return cleaned || fallback;
}
