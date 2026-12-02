export type BaseVoiceName = 'Puck' | 'Charon' | 'Kore' | 'Fenrir' | 'Zephyr';

export type TtsModelId =
  | 'gemini-3.8-live'
  | 'gemini-3.8-flash-tts'
  | 'gemini-3.8-flash-lite-tts';

export type VoiceCategory =
  | 'Narration'
  | 'Conversational'
  | 'Podcast'
  | 'Character'
  | 'News & Broadcast'
  | 'Custom';

export type StudioMode = 'speech' | 'dialogue' | 'voice-design' | 'history';

export type PaceOption = 'slow' | 'natural' | 'brisk';

export interface VoicePersona {
  id: string;
  name: string;
  tagline: string;
  category: VoiceCategory;
  baseVoice: BaseVoiceName;
  stylePrompt: string;
  sampleLine: string;
  accentHex: string;
  timbreLabel: string;
  isCustom?: boolean;
  createdAt?: number;
}

export interface DialogueTurn {
  id: string;
  speakerSlot: 'A' | 'B';
  text: string;
}

export interface SpeakerSetup {
  name: string;
  voiceId: string;
  baseVoice: BaseVoiceName;
  stylePrompt: string;
}

export interface AudioGenerationRecord {
  id: string;
  mode: 'single' | 'dialogue';
  title: string;
  scriptPreview: string;
  fullText: string;
  voiceLabel: string;
  model: TtsModelId;
  durationSeconds: number;
  sampleRate: number;
  createdAt: number;
  mimeType: string;
  audioBase64?: string;
  turns?: DialogueTurn[];
  speakerA?: SpeakerSetup;
  speakerB?: SpeakerSetup;
}

export interface ActiveAudioTrack {
  id: string;
  title: string;
  voiceLabel: string;
  model: string;
  mimeType: string;
  audioUrl: string;
  durationSeconds: number;
  isStreaming?: boolean;
}
