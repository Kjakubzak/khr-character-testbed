import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/**
 * Local-only samples (the goblin) live in samples-local/, outside public/, so `vite build` never ships them.
 * Only the dev server exposes them, at samples/local/<file>.
 */
function localSamples(): Plugin {
  const dir = path.resolve(import.meta.dirname, 'samples-local');
  return {
    name: 'khr-local-samples',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/samples/local/', (req, res, next) => {
        const name = decodeURIComponent((req.url ?? '').split('?')[0].replace(/^\//, ''));
        const file = path.join(dir, name);
        if (!/^[\w.-]+\.glb$/.test(name) || !fs.existsSync(file)) { res.statusCode = 404; res.end(); return; }
        const { size } = fs.statSync(file);
        res.setHeader('content-type', 'model/gltf-binary');
        res.setHeader('content-length', String(size));
        if (req.method === 'HEAD') { res.end(); return; }
        fs.createReadStream(file).on('error', next).pipe(res);
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [localSamples()],
});
