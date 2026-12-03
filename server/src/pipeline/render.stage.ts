import { existsSync, promises as fs } from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';
import { STYLE_PRESETS } from '../prompts/styles.js';
import { ffmpeg, probe } from '../providers/ffmpeg.js';
import { musicPath } from '../providers/music.js';
import type { Stage } from './context.js';
import { SCENE_GAP_SEC, buildTimeline, totalDuration } from './timeline.js';

const W = 1080;
const H = 1920;
const FPS = 30;
const AUDIO_NORM = 'aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo';
const x264 = (crf: number, preset = 'veryfast') => ['-c:v', 'libx264', '-preset', preset, '-crf', String(crf), '-pix_fmt', 'yuv420p'];

export interface SegmentSource {
  kind: 'video' | 'image';
  file: string;
}

/**
 * Slow pan across a still image. The image is scaled to cover 120% of the frame,
 * then the crop window glides across it; direction alternates per scene.
 */
export function panFilter(duration: number, sceneIndex: number): string {
  const p = `min(t/${duration.toFixed(3)},1)`;
  const midX = '(iw-ow)/2';
  const midY = '(ih-oh)/2';
  const [x, y] = [
    [`(iw-ow)*${p}`, midY],
    [`(iw-ow)*(1-${p})`, midY],
    [midX, `(ih-oh)*${p}`],
    [midX, `(ih-oh)*(1-${p})`],
  ][sceneIndex % 4]!;
  return `scale=${Math.round(W * 1.2)}:${Math.round(H * 1.2)}:force_original_aspect_ratio=increase,crop=${W}:${H}:x='${x}':y='${y}'`;
}

/** One scene's background, normalised to 1080x1920@30 and exactly `duration` long (video only). */
export function segmentArgs(
  source: SegmentSource | null,
  duration: number,
  gradient: [string, string],
  out: string,
  sceneIndex = 0,
): string[] {
  const d = duration.toFixed(3);
  const frame = `fps=${FPS},format=yuv420p,setsar=1`;
  if (source?.kind === 'video') {
    return [
      '-stream_loop', '-1', '-i', source.file, '-t', d,
      '-vf', `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},${frame}`,
      '-an', ...x264(20), out,
    ];
  }
  if (source?.kind === 'image') {
    return [
      '-loop', '1', '-framerate', String(FPS), '-i', source.file, '-t', d,
      '-vf', `${panFilter(duration, sceneIndex)},${frame}`,
      ...x264(20), out,
    ];
  }
  // gradients is costly per pixel and perfectly smooth, so draw it small and scale up
  const [c0, c1] = gradient;
  return [
    '-f', 'lavfi', '-i', `gradients=s=270x480:c0=${c0}:c1=${c1}:speed=0.012:rate=${FPS}`, '-t', d,
    '-vf', `scale=${W}:${H}:flags=bicubic,${frame}`, ...x264(20), out,
  ];
}

/** Join scene narrations, each followed by the scene gap, into one 48 kHz stereo track. */
export function voiceTrackArgs(audioFiles: string[], out: string): string[] {
  const inputs = audioFiles.flatMap((f) => ['-i', f]);
  const chains = audioFiles.map((_, i) => `[${i}:a]${AUDIO_NORM},apad=pad_dur=${SCENE_GAP_SEC}[a${i}]`);
  const concat = `${audioFiles.map((_, i) => `[a${i}]`).join('')}concat=n=${audioFiles.length}:v=0:a=1[out]`;
  return [...inputs, '-filter_complex', [...chains, concat].join(';'), '-map', '[out]', '-c:a', 'pcm_s16le', out];
}

/**
 * Final mux, run with cwd = the reel folder so the subtitle path needs no escaping.
 * Music (optional) loops, is ducked under the voice and fades out at the end.
 */
export function finalArgs(opts: { music: string | null; musicVolume?: number; duration: number; out: string }): string[] {
  const d = opts.duration;
  const inputs = ['-f', 'concat', '-safe', '0', '-i', 'work/segments.txt', '-i', 'work/voice.wav'];
  const video = '[0:v]ass=captions.ass[v]';
  let audio: string;
  if (opts.music) {
    inputs.push('-stream_loop', '-1', '-i', opts.music);
    const fadeStart = Math.max(0, d - 1.5).toFixed(2);
    audio = [
      '[1:a]asplit=2[vo][sc]',
      `[2:a]${AUDIO_NORM},volume=${(opts.musicVolume ?? 0.3).toFixed(2)}[m]`,
      '[m][sc]sidechaincompress=threshold=0.03:ratio=8:attack=20:release=400[md]',
      `[vo][md]amix=inputs=2:duration=first:normalize=0,afade=t=out:st=${fadeStart}:d=1.5[a]`,
    ].join(';');
  } else {
    audio = '[1:a]anull[a]';
  }
  return [
    ...inputs,
    '-filter_complex', `${video};${audio}`,
    '-map', '[v]', '-map', '[a]',
    ...x264(21, 'medium'), '-r', String(FPS),
    '-c:a', 'aac', '-b:a', '160k', '-ar', '48000',
    '-t', d.toFixed(3), '-movflags', '+faststart',
    opts.out,
  ];
}

export const renderStage: Stage = async (ctx) => {
  const script = ctx.reel.script;
  if (!script) throw new Error('No script yet.');
  const { paths } = ctx;
  const timeline = buildTimeline(script.scenes);
  const duration = Math.min(totalDuration(timeline), config.maxVideoSec);
  const gradient = STYLE_PRESETS[ctx.reel.options.style].gradient;

  await fs.rm(paths.workDir, { recursive: true, force: true });
  await fs.mkdir(paths.workDir, { recursive: true });

  for (const [i, scene] of script.scenes.entries()) {
    await ctx.progress(`Preparing scene ${i + 1}/${script.scenes.length}…`);
    const c = scene.clip;
    const source = c?.file && c.kind !== 'none' && existsSync(paths.abs(c.file)) ? { kind: c.kind, file: paths.abs(c.file) } : null;
    await ffmpeg(segmentArgs(source, timeline[i]!.duration, gradient, path.join(paths.workDir, `seg-${i}.mp4`), i));
  }
  await fs.writeFile(
    path.join(paths.workDir, 'segments.txt'),
    script.scenes.map((_, i) => `file 'seg-${i}.mp4'`).join('\n') + '\n',
  );

  await ctx.progress('Mixing voiceover…');
  // reels made before audioFile existed stored audio by scene number
  const audio = script.scenes.map((s, i) => paths.abs(s.audioFile ?? `audio/scene-${i}.wav`));
  await ffmpeg(voiceTrackArgs(audio, path.join(paths.workDir, 'voice.wav')));

  await ctx.progress('Rendering final video…');
  const music = await musicPath(ctx.reel.options.music);
  if (ctx.reel.options.music && !music) ctx.warn(`Music track "${ctx.reel.options.music}" not found; rendered without music.`);
  await ffmpeg(finalArgs({ music, musicVolume: ctx.reel.options.musicVolume, duration, out: 'work/final.mp4' }), paths.dir);
  await fs.rename(path.join(paths.workDir, 'final.mp4'), paths.final);

  await ffmpeg(['-ss', Math.min(1.5, duration / 2).toFixed(2), '-i', paths.final, '-frames:v', '1', '-update', '1', '-vf', 'scale=540:-2', '-q:v', '3', paths.thumb]);
  const info = await probe(paths.final);
  await fs.rm(paths.workDir, { recursive: true, force: true });

  ctx.reel.videoFile = 'final.mp4';
  ctx.reel.thumbFile = 'thumb.jpg';
  ctx.reel.durationSec = Math.round(info.durationSec * 10) / 10;
  ctx.reel.renderedAt = new Date().toISOString();
  await ctx.save();
};
