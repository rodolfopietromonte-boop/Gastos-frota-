import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initDatabase, startExcelWatcher } from './server/database.ts';
import apiRoutes from './server/routes.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function bootstrap() {
  await initDatabase();
  startExcelWatcher();

  const app = express();
  app.use(express.json({ limit: '25mb' }));
  app.use(express.urlencoded({ extended: true, limit: '25mb' }));

  app.use('/api', apiRoutes);

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[ERRO SERVIDOR]', err);
    res.status(500).json({ error: 'Erro interno no servidor.', detail: err.message });
  });

  app.listen(PORT, '0.0.0.0', () => {
    const distExists = fs.existsSync(path.resolve(__dirname, 'dist'));
    console.log(
      `SMS Frota & Despesas ativo em http://0.0.0.0:${PORT} (${isProduction && distExists ? 'production' : 'development'})`,
    );
  });
}

bootstrap().catch((err) => {
  console.error('Falha ao inicializar aplicação:', err);
  process.exit(1);
});
