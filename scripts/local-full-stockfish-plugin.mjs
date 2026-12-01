import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ALLOWED = new Set(['stockfish-19.wasm', 'stockfish-19-single.wasm']);

/**
 * Serves the optional ~99 MB Full Stockfish 19 WASM binaries straight from
 * node_modules during `vite dev` / `vite preview`, without bundling them into dist/.
 */
export function localFullStockfishPlugin() {
  const middleware = (req, res, next) => {
    const pathname = (req.url ?? '').split('?')[0] ?? '';
    if (!pathname.startsWith('/stockfish/')) return next();
    const file = pathname.slice('/stockfish/'.length);
    if (!ALLOWED.has(file)) return next();
    const fullPath = path.resolve(rootDir, 'node_modules', 'stockfish', 'bin', file);
    if (!fs.existsSync(fullPath)) return next();
    const stat = fs.statSync(fullPath);
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/wasm');
    res.setHeader('Content-Length', stat.size);
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Cache-Control', 'no-store');
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(fullPath).pipe(res);
  };

  return {
    name: 'kibitz-local-full-stockfish',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}
