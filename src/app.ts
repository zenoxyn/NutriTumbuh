import express, { type Express } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ViteDevServer } from 'vite';
import { seedStore } from './store.ts';
import { createApiRouter } from './routes/api.ts';
import { renderView } from './views.ts';

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));

export const PAGE_ROUTES: Array<[string, string]> = [
  ['/', 'index'],
  ['/daftar', 'daftar'],
  ['/login', 'login'],
  ['/kebijakan', 'kebijakan'],
  ['/admin-referensi', 'admin-referensi'],
  ['/data-kader', 'data-kader'],
  ['/review-kader', 'review-kader'],
  ['/db-kader', 'db-kader'],
  ['/perhatian-kader', 'perhatian-kader'],
  ['/riwayat-kader', 'riwayat-kader'],
  ['/ukur-kader', 'ukur-kader'],
  ['/data-ortu', 'data-ortu'],
  ['/data-dirianak', 'data-dirianak'],
  ['/data-pertumbuhan', 'data-pertumbuhan'],
  ['/review-ortu', 'review-ortu'],
  ['/db-ortu', 'db-ortu'],
  ['/input-ortu', 'input-ortu'],
  ['/history-ortu', 'history-ortu'],
  ['/resep-detail', 'resep-detail'],
];

export function createApp(vite?: ViteDevServer): Express {
  seedStore();

  const app = express();
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true }));

  app.use('/api/v1', createApiRouter());

  if (vite) {
    app.use(vite.middlewares);
  }

  app.use('/src/assets', express.static(path.join(MODULE_DIR, 'assets')));
  app.use(express.static(path.join(MODULE_DIR, '..', 'public')));

  for (const [routePath, viewName] of PAGE_ROUTES) {
    app.get(routePath, async (req, res, next) => {
      try {
        const html = await renderView(viewName, req.originalUrl, vite);
        res.status(200).type('html').send(html);
      } catch (err) {
        next(err);
      }
    });
  }

  return app;
}
