import express from 'express';
import cors from 'cors';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import { createDatabase } from './db/schema.js';
import { seedIfEmpty } from './db/seed.js';
import { createApiRouter } from './routes/api.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function buildServer(dbPath?: string) {
  const db = createDatabase(dbPath);
  seedIfEmpty(db);

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '5mb' }));

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  function broadcast(event: string, payload: unknown) {
    const msg = JSON.stringify({ event, payload, ts: new Date().toISOString() });
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(msg);
      }
    }
  }

  wss.on('connection', (ws) => {
    ws.send(JSON.stringify({ event: 'connected', payload: { message: '实时电子竞价与政务督办通道已连接' } }));
  });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'rural-property-exchange', time: new Date().toISOString() });
  });

  app.use('/api', createApiRouter(db, broadcast));

  const webDist = path.resolve(__dirname, '../../web/dist');
  if (fs.existsSync(webDist)) {
    app.use(express.static(webDist));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/ws')) return next();
      res.sendFile(path.join(webDist, 'index.html'));
    });
  }

  return { app, server, db, wss };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.env.PORT || 18680);
  const { server } = buildServer();
  server.listen(port, '127.0.0.1', () => {
    console.log(`[rural-property-exchange] Server listening on http://127.0.0.1:${port}`);
  });
}
