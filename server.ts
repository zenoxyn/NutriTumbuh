import type { ViteDevServer } from 'vite';
import { createApp } from './src/app.ts';

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  let vite: ViteDevServer | undefined;

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'custom',
    });
  }

  const app = createApp(vite);

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`NutriTumbuh server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start NutriTumbuh server:', err);
  process.exit(1);
});
