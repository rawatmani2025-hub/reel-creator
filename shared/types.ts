// Types shared by the server (server/src) and the Angular client (client/src).
// Keep this file free of runtime imports so both sides can use it.

export type InputMode = 'topic' | 'script' | 'prompt';
export type ReelStyle = 'informative' | 'motivational' | 'story' | 'listicle';
export type ReelLength = 15 | 30 | 45 | 60;

export const STAGES = ['script', 'voice', 'visuals', 'captions', 'render'] as const;
export type StageName = (typeof STAGES)[number];

export type StageStatus = 'pending' | 'running' | 'done' | 'failed';
export type ReelStatus = 'queued' | 'running' | 'ready' | 'failed';

export interface ReelInput {
  mode: InputMode;
  text: string;
}

export type CaptionPosition = 'top' | 'middle' | 'bottom';
export type CaptionSize = 'small' | 'medium' | 'large';

export interface CaptionOptions {
  enabled: boolean;
  position: CaptionPosition;
  size: CaptionSize;
  uppercase: boolean;
  /** colour of the word being spoken, "#RRGGBB" */
  highlight: string;
  /** most words on screen at once */
  wordsPerLine: number;
}

export interface ReelOptions {
  style: ReelStyle;
  /** target length; used when writing a script */
  lengthSec: ReelLength;
  /** e.g. "kokoro:af_heart" or "sapi:default" */
  voice: string;
  /** 1 = normal pace (0.7-1.4) */
  voiceSpeed: number;
  /** file name in server/assets/music, or null for no music */
  music: string | null;
  /** 0-1 */
  musicVolume: number;
  captions: CaptionOptions;
}

/** Options chosen on the create page; the rest get defaults from the style. */
export type CreateOptions = Pick<ReelOptions, 'style' | 'lengthSec' | 'voice' | 'music'>;

export const SPEED_RANGE = { min: 0.7, max: 1.4 } as const;

/** Default caption look per style. */
export const STYLE_CAPTIONS: Record<ReelStyle, CaptionOptions> = {
  informative: { enabled: true, position: 'bottom', size: 'medium', uppercase: false, highlight: '#FFD700', wordsPerLine: 3 },
  motivational: { enabled: true, position: 'bottom', size: 'medium', uppercase: true, highlight: '#FF901E', wordsPerLine: 3 },
  story: { enabled: true, position: 'bottom', size: 'medium', uppercase: false, highlight: '#7BC2F0', wordsPerLine: 3 },
  listicle: { enabled: true, position: 'bottom', size: 'medium', uppercase: true, highlight: '#4AE85B', wordsPerLine: 3 },
};

/** where a scene's visual came from */
export type ClipProvider = 'library' | 'upload' | 'pexels' | 'pixabay' | 'openverse' | 'generated';

export interface ClipSource {
  provider: ClipProvider;
  /** "none" = animated gradient background */
  kind: 'video' | 'image' | 'none';
  /** file inside the reel folder, e.g. "clips/scene-0.jpg" */
  file?: string;
  /** the visualQuery this clip was chosen for (changing the query fetches a new clip, except for uploads) */
  query: string;
  /** provider-specific id (or file name for the footage library), used to avoid repeats */
  id?: string;
  pageUrl?: string;
  author?: string;
  /** credit line the license requires, e.g. "\"Sunset\" by Jane is licensed under CC BY 2.0." */
  attribution?: string;
}

export interface Scene {
  narration: string;
  visualQuery: string;
  /** seconds of narration audio for this scene (set by the voice stage) */
  audioSec?: number;
  /** voice + speed + narration the audio was made from (unchanged key = reuse the audio) */
  audioKey?: string;
  /** the scene's narration audio, relative to the reel folder, e.g. "audio/3f9a0c.wav" */
  audioFile?: string;
  clip?: ClipSource;
}

export interface ReelScript {
  title: string;
  description: string;
  hashtags: string[];
  scenes: Scene[];
}

export interface StageState {
  status: StageStatus;
  message?: string;
}

export interface Reel {
  id: string;
  createdAt: string;
  updatedAt: string;
  input: ReelInput;
  options: ReelOptions;
  status: ReelStatus;
  stages: Record<StageName, StageState>;
  error?: string;
  warnings: string[];
  script?: ReelScript;
  /** earliest step whose inputs were edited since it last ran: "Update video" re-runs from here */
  staleFrom?: StageName;
  /** set when final.mp4 exists; renderedAt changes on every render (cache-busts the player) */
  renderedAt?: string;
  videoFile?: string;
  thumbFile?: string;
  durationSec?: number;
}

export interface RegenerateRequest {
  stage: StageName;
  /**
   * Redo this step even where nothing changed: a new script, new clips
   * (only `sceneIndex` if given), or re-recording the voiceover.
   * Without it, steps reuse what is still valid.
   */
  force?: boolean;
  sceneIndex?: number;
}

export interface ScenePatch {
  narration: string;
  /** empty = derive search words from the narration */
  visualQuery: string;
  /** index of the existing scene this one continues (keeps its audio and clip); omit for a new scene */
  from?: number;
  /** drop the clip and use the animated background */
  useBackground?: boolean;
}

export interface ReelPatch {
  title?: string;
  description?: string;
  hashtags?: string[];
  /** the full new scene list: may add, remove or reorder scenes */
  scenes?: ScenePatch[];
  options?: Partial<Omit<ReelOptions, 'captions'>> & { captions?: CaptionOptions };
}

export interface Choice {
  id: string;
  label: string;
}

export interface Capabilities {
  /** Ollama reachable and model pulled: needed for topic and prompt mode */
  llm: boolean;
  llmModel: string;
  /** automatic visuals source: "Pexels video", "Pixabay video" or "Openverse images" */
  stock: string;
  /** clips in server/assets/footage, matched to scenes by file name */
  footageCount: number;
}

export interface OptionsResponse {
  styles: Choice[];
  lengths: ReelLength[];
  voices: Choice[];
  music: Choice[];
  capabilities: Capabilities;
}
