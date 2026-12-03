import { spawn } from 'node:child_process';

/**
 * Windows built-in speech (System.Speech). Robotic, but always available and
 * instant: a fallback when the Kokoro model can't be downloaded.
 * Text and paths go through environment variables, never into the command string.
 */
/** SAPI rate runs -10..10; about 1 step per 10% speed, 1 sounds natural. */
export const sapiRate = (speed: number) => Math.max(-10, Math.min(10, 1 + Math.round((speed - 1) * 10)));

export function sapiSynthesize(text: string, outFile: string, speed = 1): Promise<void> {
  if (process.platform !== 'win32') return Promise.reject(new Error('The system voice is only available on Windows.'));
  const script = [
    'Add-Type -AssemblyName System.Speech',
    '$s = New-Object System.Speech.Synthesis.SpeechSynthesizer',
    '$s.Rate = [int]$env:REEL_TTS_RATE',
    '$s.SetOutputToWaveFile($env:REEL_TTS_OUT)',
    '$s.Speak($env:REEL_TTS_TEXT)',
    '$s.Dispose()',
  ].join('; ');
  return new Promise((resolve, reject) => {
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
      env: { ...process.env, REEL_TTS_TEXT: text, REEL_TTS_OUT: outFile, REEL_TTS_RATE: String(sapiRate(speed)) },
      windowsHide: true,
    });
    let err = '';
    child.stderr.on('data', (d) => (err += d));
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`System voice failed: ${err.trim()}`))));
  });
}
