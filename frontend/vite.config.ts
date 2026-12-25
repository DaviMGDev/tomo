import react from '@vitejs/plugin-react';
import { defineConfig, type ProxyOptions } from 'vite';

interface DevProxyTarget {
  origin: string;
  token: string;
}

const DEV_PORT = 5173;
const ALLOWED_DEV_ORIGINS = new Set([
  `http://127.0.0.1:${DEV_PORT}`,
  `http://localhost:${DEV_PORT}`,
]);

function resolveDevProxyTarget(): DevProxyTarget | null {
  const authUrl = process.env.TOMO_SERVER_AUTH_URL?.trim();
  const baseUrl = process.env.TOMO_SERVER_URL?.trim();
  const envToken = process.env.TOMO_SERVER_TOKEN?.trim() ?? '';

  const rawUrl = authUrl || baseUrl;
  if (!rawUrl) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('URL inválida configurada para o proxy de desenvolvimento do tomo-server.');
  }

  if (parsed.protocol !== 'http:') {
    throw new Error(
      `Protocolo inválido para tomo-server em dev (${parsed.protocol}); use http://127.0.0.1.`,
    );
  }
  if (parsed.username || parsed.password) {
    throw new Error('Credenciais na URL não são permitidas para o proxy de desenvolvimento.');
  }
  if (parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost') {
    throw new Error(
      `Host inválido para proxy de desenvolvimento (${parsed.hostname}); permitido apenas 127.0.0.1 ou localhost.`,
    );
  }

  const token = parsed.searchParams.get('token')?.trim() || envToken;
  return {
    origin: parsed.origin,
    token,
  };
}

function isAllowedDevRequest(origin?: string, secFetchSite?: string): boolean {
  if (origin && !ALLOWED_DEV_ORIGINS.has(origin.toLowerCase())) {
    return false;
  }
  if (
    secFetchSite &&
    secFetchSite.toLowerCase() !== 'same-origin' &&
    secFetchSite.toLowerCase() !== 'none'
  ) {
    return false;
  }
  return true;
}

function buildProxy(): Record<string, ProxyOptions> | undefined {
  const target = resolveDevProxyTarget();
  if (!target) {
    return undefined;
  }

  const shared: ProxyOptions = {
    target: target.origin,
    changeOrigin: true,
    bypass(req, res) {
      const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
      const secFetchSite =
        typeof req.headers['sec-fetch-site'] === 'string'
          ? req.headers['sec-fetch-site']
          : undefined;
      if (!isAllowedDevRequest(origin, secFetchSite)) {
        if (res) {
          res.statusCode = 403;
          res.setHeader('Content-Type', 'text/plain; charset=utf-8');
          res.end('forbidden\n');
        }
        return false;
      }
      return null;
    },
    configure(proxy) {
      proxy.on('proxyReq', (proxyReq, req) => {
        const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
        const secFetchSite =
          typeof req.headers['sec-fetch-site'] === 'string'
            ? req.headers['sec-fetch-site']
            : undefined;
        if (!isAllowedDevRequest(origin, secFetchSite)) {
          proxyReq.destroy();
          return;
        }
        proxyReq.setHeader('Origin', target.origin);
        if (target.token) {
          proxyReq.setHeader('X-Tomo-Token', target.token);
        }
      });
    },
  };

  return {
    '/api/': shared,
    '/assets/': shared,
  };
}

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: DEV_PORT,
    strictPort: true,
    cors: false,
    headers: {
      'Content-Security-Policy':
        "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' ws://127.0.0.1:5173 ws://localhost:5173; frame-src 'none'; object-src 'none'; base-uri 'none'",
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'X-Frame-Options': 'DENY',
    },
    proxy: buildProxy(),
  },
  build: {
    outDir: 'dist',
    assetsDir: 'static',
    emptyOutDir: true,
    sourcemap: false,
  },
});
