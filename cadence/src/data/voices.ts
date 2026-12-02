import { VoicePersona } from '../types/voice';

export const BUILTIN_VOICES: VoicePersona[] = [
  {
    id: 'maya-intimate-narrator',
    name: 'Maya',
    tagline: 'Warm, close-mic documentary & literary storyteller',
    category: 'Narration',
    baseVoice: 'Kore',
    stylePrompt:
      'Intimate, velvety close-microphone narration with natural breath pauses, subtle warmth, and grounded human inflection. Never rushed or robotic.',
    sampleLine:
      'Wait a second. <breath> Have you ever noticed how quiet a city gets right before sunrise? Every street sounds like a memory.',
    accentHex: '#2563EB',
    timbreLabel: 'Alto · Warm & Intimate',
  },
  {
    id: 'julian-podcast-host',
    name: 'Julian',
    tagline: 'Articulate, curious long-form podcast interviewer',
    category: 'Podcast',
    baseVoice: 'Puck',
    stylePrompt:
      'Bright, engaging conversational podcast host with natural micro-hesitations, curious upward inflection, and authentic studio warmth.',
    sampleLine:
      'Okay, hold on — |yeah| that completely flips how I thought about it. <laugh> Tell me what happened next when you walked into the studio.',
    accentHex: '#0D9488',
    timbreLabel: 'Tenor · Bright & Curious',
  },
  {
    id: 'elena-news-brief',
    name: 'Elena',
    tagline: 'Crisp, authoritative morning briefing anchor',
    category: 'News & Broadcast',
    baseVoice: 'Zephyr',
    stylePrompt:
      'Clear, authoritative, measured broadcast anchor with crisp diction, steady cadence, and balanced gravitas.',
    sampleLine:
      'Good morning. Today we are looking at three major shifts reshaping independent audio production, starting with real-time neural voice synthesis.',
    accentHex: '#4F46E5',
    timbreLabel: 'Mezzo · Crisp & Measured',
  },
  {
    id: 'marcus-cinema-baritone',
    name: 'Marcus',
    tagline: 'Deep, resonant cinematic & nature documentary voice',
    category: 'Narration',
    baseVoice: 'Charon',
    stylePrompt:
      'Deep, resonant baritone documentary narrator with unhurried pauses, rich chest resonance, and quiet emotional weight.',
    sampleLine:
      'Three thousand meters beneath the surface, <breath> sunlight is nothing more than a forgotten rumor. Yet life still finds a rhythm.',
    accentHex: '#334155',
    timbreLabel: 'Baritone · Deep & Resonant',
  },
  {
    id: 'soren-thriller-lead',
    name: 'Soren',
    tagline: 'Gravelly, tense dramatic & audiobook character lead',
    category: 'Character',
    baseVoice: 'Fenrir',
    stylePrompt:
      'Low, textured, slightly gravelly dramatic storyteller with suspenseful pacing, quiet intensity, and natural understated realism.',
    sampleLine:
      'The envelope was already open when I reached the desk. <gasp> No stamp, no return address — just a single handwritten timestamp.',
    accentHex: '#DC2626',
    timbreLabel: 'Bass-Baritone · Textured',
  },
  {
    id: 'claire-conversational',
    name: 'Claire',
    tagline: 'Friendly, effortless everyday product & guide voice',
    category: 'Conversational',
    baseVoice: 'Zephyr',
    stylePrompt:
      'Warm, approachable everyday conversationalist speaking like a thoughtful friend across a coffee table, natural rhythm and gentle smile in the voice.',
    sampleLine:
      'Honestly, the best part is how simple it feels once you hear it. <breath> No stiff phrasing, no metallic edges — just a real voice.',
    accentHex: '#0284C7',
    timbreLabel: 'Soprano · Effortless & Warm',
  },
  {
    id: 'theo-tech-founder',
    name: 'Theo',
    tagline: 'Sharp, energetic keynote & product launch speaker',
    category: 'Conversational',
    baseVoice: 'Puck',
    stylePrompt:
      'Confident, energetic product keynote speaker with crisp emphasis on key ideas, conversational ease, and natural stage poise.',
    sampleLine:
      'For years, synthetic voices had an uncanny ceiling. Today, we built a studio engine that breathes, laughs, and actually listens to punctuation.',
    accentHex: '#2563EB',
    timbreLabel: 'Tenor · Dynamic & Crisp',
  },
  {
    id: 'nadia-sleep-calm',
    name: 'Nadia',
    tagline: 'Soothing, slow-cadence mindfulness & audiobook voice',
    category: 'Narration',
    baseVoice: 'Kore',
    stylePrompt:
      'Soft, unhurried, deeply soothing voice with gentle breathy warmth, extended natural pauses, and calm restorative tone.',
    sampleLine:
      'Let your shoulders drop away from your ears. <breath> Take one slow breath in, and let the noise of the afternoon dissolve.',
    accentHex: '#059669',
    timbreLabel: 'Alto · Soft & Restorative',
  },
];

export interface ScriptPreset {
  id: string;
  label: string;
  category: string;
  text: string;
}

export const SINGLE_SCRIPT_PRESETS: ScriptPreset[] = [
  {
    id: 'natural-story',
    label: 'Late-Night Radio Intro',
    category: 'Storytelling',
    text: 'Hey, welcome back. <breath> It is just past midnight here in the studio, and outside the window the rain finally let up. Before we play tonight’s stories, take a second to settle in — because this next tape took three years to track down.',
  },
  {
    id: 'product-launch',
    label: 'Human-First Launch Keynote',
    category: 'Product',
    text: 'Every great tool disappears the moment you start creating. <breath> When we set out to build Cadence, we threw away the robotic sliders and focused on one question: does it sound like a real human being in the room with you? <laugh> Listen closely and judge for yourself.',
  },
  {
    id: 'documentary',
    label: 'Deep Ocean Documentary',
    category: 'Documentary',
    text: 'At dawn, the coastline looks entirely still. <breath> Yet beneath the slate-gray tide, millions of tiny migrations are already underway, guided by temperature currents older than any map.',
  },
  {
    id: 'dramatic-scene',
    label: 'Audio Drama Monologue',
    category: 'Character',
    text: 'You told me nobody knew about the basement archive. <gasp> Then why is the brass key missing from the drawer, and why is the light still warm?',
  },
];

export const DIALOGUE_PRESET = {
  speakerA: {
    name: 'Julian',
    voiceId: 'julian-podcast-host',
    baseVoice: 'Puck' as const,
    stylePrompt: 'Curious, lively podcast host with warm humor and natural conversational timing',
  },
  speakerB: {
    name: 'Maya',
    voiceId: 'maya-intimate-narrator',
    baseVoice: 'Kore' as const,
    stylePrompt: 'Thoughtful audio engineer and storyteller, warm and articulate with natural backchanneling',
  },
  turns: [
    {
      id: 'turn-1',
      speakerSlot: 'A' as const,
      text: 'Okay, let’s settle this right now. <breath> Why do most AI voices still sound fine on the first sentence and uncanny by the fifth?',
    },
    {
      id: 'turn-2',
      speakerSlot: 'B' as const,
      text: '|yeah| Because real speech isn’t clean! People take micro-breaths, they speed up when they get excited, and they drop their pitch at the end of an aside.',
    },
    {
      id: 'turn-3',
      speakerSlot: 'A' as const,
      text: '|mhm| Like the little imperfections are actually what make your ear trust it.',
    },
    {
      id: 'turn-4',
      speakerSlot: 'B' as const,
      text: 'Exactly! <laugh> Once you let a voice breathe and react in the middle of a thought, the whole room wakes up.',
    },
  ],
};

export const EXPRESSIVE_CUES = [
  { label: '+ Breath', cue: '<breath>', hint: 'Natural inhale pause' },
  { label: '+ Laugh', cue: '<laugh>', hint: 'Warm vocal chuckle' },
  { label: '+ Gasp', cue: '<gasp>', hint: 'Sudden intake of breath' },
  { label: '+ Mhm', cue: '|mhm|', hint: 'Listener backchannel' },
  { label: '+ Yeah', cue: '|yeah|', hint: 'Natural conversational agreement' },
];
