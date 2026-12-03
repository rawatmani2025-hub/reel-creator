import { existsSync } from 'node:fs';
import path from 'node:path';
import express from 'express';
import { ROOT_DIR, config } from './config.js';
import { recoverInterrupted } from './pipeline/job-runner.js';
import { optionsRouter } from './routes/options.js';
import { errorHandler, reelsRouter } from './routes/reels.js';
import { reelsDir } from './storage/paths.js';
import { reelRepo } from './storage/reel-repo.js';

await reelRepo.load();
await recoverInterrupted();

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

app.use('/api/options', optionsRouter);
app.use('/api/reels', reelsRouter);
app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

// Rendered videos and thumbnails (express.static supports range requests for seeking).
app.use('/media', (req, res, next) => (/^\/[a-z0-9-]+\/(final\.mp4|thumb\.jpg|clips\/[\w.-]+)$/.test(req.path) ? next() : res.status(404).end()));
app.use('/media', express.static(reelsDir(), { index: false, dotfiles: 'deny', maxAge: 0 }));

// Serve the built Angular app if present (npm run build), so one process is enough.
const clientDist = path.join(ROOT_DIR, 'client', 'dist', 'client', 'browser');
if (existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get(/^\/(?!api|media).*/, (_req, res) => res.sendFile(path.join(clientDist, 'index.html')));
}

app.use(errorHandler);

// Bind to localhost only: this app has no login.
const server = app.listen(config.port, '127.0.0.1', () => {
  console.log(`Reel Creator API on http://127.0.0.1:${config.port}  (data: ${config.dataDir})`);
});
// Longer than browsers' idle timeout, so reused keep-alive connections are never reset mid-request.
server.keepAliveTimeout = 65_000;
server.headersTimeout = 66_000;
