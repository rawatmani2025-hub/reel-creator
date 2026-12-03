import type { Reel } from '../../../shared/types.js';
import { reelPaths } from '../storage/paths.js';

export interface StageContext {
  reel: Reel;
  paths: ReturnType<typeof reelPaths>;
  /** set when the user asked to redo just one scene (e.g. "new clip") */
  sceneIndex?: number;
  /** the user asked to redo this step even where nothing changed */
  forced: boolean;
  /** add a warning shown in the UI */
  warn(message: string): void;
  /** persist the reel after changing it */
  save(): Promise<void>;
  progress(message: string): Promise<void>;
}

export type Stage = (ctx: StageContext) => Promise<void>;
