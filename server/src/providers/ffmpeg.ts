import { spawn } from 'node:child_process';
import ffmpegPath from 'ffmpeg-static';
import ffprobeStatic from 'ffprobe-static';

const FFMPEG = ffmpegPath as unknown as string;
const FFPROBE = ffprobeStatic.path;

function run(bin: string, args: string[], cwd?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { cwd, windowsHide: true });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => {
      err += d;
      if (err.length > 20_000) err = err.slice(-10_000);
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve(out);
      else reject(new Error(`${bin.split(/[\\/]/).pop()} exited with ${code}: ${err.trim().split('\n').slice(-6).join('\n')}`));
    });
  });
}

/** Run ffmpeg. `cwd` lets filter arguments use relative paths (avoids Windows drive-letter escaping in filters). */
export function ffmpeg(args: string[], cwd?: string): Promise<string> {
  return run(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', ...args], cwd);
}

export async function probeDuration(file: string): Promise<number> {
  const out = await run(FFPROBE, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]);
  const sec = parseFloat(out.trim());
  if (!Number.isFinite(sec)) throw new Error(`Could not read duration of ${file}`);
  return sec;
}

export interface ProbeInfo {
  durationSec: number;
  width: number;
  height: number;
  videoCodec: string;
  audioCodec: string | null;
}

export async function probe(file: string): Promise<ProbeInfo> {
  const out = await run(FFPROBE, ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file]);
  const data = JSON.parse(out) as {
    streams: { codec_type: string; codec_name: string; width?: number; height?: number }[];
    format: { duration: string };
  };
  const v = data.streams.find((s) => s.codec_type === 'video');
  const a = data.streams.find((s) => s.codec_type === 'audio');
  return {
    durationSec: parseFloat(data.format.duration),
    width: v?.width ?? 0,
    height: v?.height ?? 0,
    videoCodec: v?.codec_name ?? '',
    audioCodec: a?.codec_name ?? null,
  };
}
