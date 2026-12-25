import { spawn, type ChildProcessByStdio } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(CURRENT_DIR, '..', '..');

interface RunningServer {
  baseUrl: string;
  authUrl: string;
  token: string;
  tempRoot: string;
  stop: () => Promise<string>;
}

function redactTokens(input: string, knownToken?: string): string {
  let out = input.replace(/([?&]token=)[A-Za-z0-9_-]+/gi, '$1<redacted>');
  if (knownToken) {
    out = out.split(knownToken).join('<redacted>');
  }
  return out;
}

function resolveServerBinary(): string {
  const fromEnv = process.env.TOMO_SERVER_BIN?.trim();
  if (fromEnv) {
    return path.resolve(fromEnv);
  }
  const binaryName = process.platform === 'win32' ? 'tomo-server.exe' : 'tomo-server';
  return path.join(REPO_ROOT, 'bin', binaryName);
}

function waitForAuthUrl(
  proc: ChildProcessByStdio<null, Readable, Readable>,
  timeoutMs = 10_000,
): Promise<{ authUrl: string; baseUrl: string; token: string }> {
  return new Promise((resolve, reject) => {
    let stdoutBuf = '';
    let stderrBuf = '';

    const timer = setTimeout(() => {
      cleanup();
      reject(
        new Error(
          `Timeout (${timeoutMs}ms) aguardando URL autenticada do tomo-server. stderr=${redactTokens(stderrBuf)}`,
        ),
      );
    }, timeoutMs);

    const onData = (chunk: Buffer) => {
      stdoutBuf += chunk.toString('utf8');
      const match = stdoutBuf.match(
        /http:\/\/127\.0\.0\.1:(\d+)\/\?token=([A-Za-z0-9_-]+)(?=\r?\n|\s)/,
      );
      if (match) {
        const port = match[1];
        const token = match[2];
        if (port && token) {
          cleanup();
          proc.stdout.resume();
          resolve({
            authUrl: match[0],
            baseUrl: `http://127.0.0.1:${port}`,
            token,
          });
        }
      }
    };

    const onErr = (chunk: Buffer) => {
      stderrBuf += chunk.toString('utf8');
    };

    const onExit = (code: number | null, signal: NodeJS.Signals | null) => {
      cleanup();
      reject(
        new Error(
          `tomo-server encerrou antes de imprimir URL (code=${code}, signal=${signal}). stderr=${redactTokens(stderrBuf)}`,
        ),
      );
    };

    const onError = (err: Error) => {
      cleanup();
      reject(err);
    };

    const cleanup = () => {
      clearTimeout(timer);
      proc.stdout.off('data', onData);
      proc.stderr.off('data', onErr);
      proc.off('exit', onExit);
      proc.off('error', onError);
    };

    proc.stdout.on('data', onData);
    proc.stderr.on('data', onErr);
    proc.once('exit', onExit);
    proc.once('error', onError);
  });
}

async function startRealServer(): Promise<RunningServer> {
  const binaryPath = resolveServerBinary();
  if (!fs.existsSync(binaryPath)) {
    throw new Error(
      `Binário tomo-server não encontrado em "${binaryPath}". Compile com "go build -tags embed_frontend -o bin/tomo-server ./cmd/tomo-server" ou defina TOMO_SERVER_BIN.`,
    );
  }

  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tomo-e2e-'));
  let proc: ChildProcessByStdio<null, Readable, Readable> | null = null;
  let stderrLog = '';

  const stop = async (): Promise<string> => {
    try {
      if (proc && proc.exitCode === null && proc.signalCode === null) {
        const currentProc = proc;
        const closed = new Promise<void>((resolve) => {
          currentProc.once('close', () => resolve());
          currentProc.once('error', () => resolve());
        });
        currentProc.kill(process.platform === 'win32' ? undefined : 'SIGTERM');
        const fallback = setTimeout(() => {
          if (currentProc.exitCode === null && currentProc.signalCode === null) {
            currentProc.kill('SIGKILL');
          }
        }, 3000);
        await closed;
        clearTimeout(fallback);
      }
    } finally {
      fs.rmSync(tempRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
    return stderrLog;
  };

  try {
    const configDir = path.join(tempRoot, 'config');
    const cacheDir = path.join(tempRoot, 'cache');
    const homeDir = path.join(tempRoot, 'home');
    fs.mkdirSync(configDir, { recursive: true });
    fs.mkdirSync(cacheDir, { recursive: true });
    fs.mkdirSync(homeDir, { recursive: true });

    const env: NodeJS.ProcessEnv = {
      ...process.env,
      HOME: homeDir,
      XDG_CONFIG_HOME: configDir,
      XDG_CACHE_HOME: cacheDir,
      APPDATA: configDir,
      LOCALAPPDATA: cacheDir,
      USERPROFILE: homeDir,
    };

    proc = spawn(binaryPath, ['--no-open', '--port', '0'], {
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    proc.stderr.on('data', (chunk: Buffer) => {
      stderrLog += chunk.toString('utf8');
    });

    const info = await waitForAuthUrl(proc);
    return {
      ...info,
      tempRoot,
      stop,
    };
  } catch (err) {
    await stop();
    throw err;
  }
}

test.describe('tomo-server real E2E (Etapa 1)', () => {
  test('boot autenticado, cookies seguros, SSE ao vivo, alternância claro/escuro e zero rede externa (AC-24, AC-25)', async ({
    page,
  }) => {
    const srv = await startRealServer();
    const externalRequests: string[] = [];
    const consoleErrors: string[] = [];
    let stderrLog: string;

    page.context().on('request', (req) => {
      const rawUrl = req.url();
      if (rawUrl.startsWith('data:') || rawUrl.startsWith('blob:')) {
        return;
      }
      try {
        const parsed = new URL(rawUrl);
        if (parsed.protocol !== 'http:' || parsed.origin !== srv.baseUrl) {
          externalRequests.push(redactTokens(rawUrl, srv.token));
        }
      } catch {
        externalRequests.push(redactTokens(rawUrl, srv.token));
      }
    });
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(redactTokens(msg.text(), srv.token));
      }
    });
    page.on('pageerror', (err) => {
      consoleErrors.push(redactTokens(err.message, srv.token));
    });

    try {
      const response = await page.goto(srv.authUrl, { waitUntil: 'domcontentloaded' });
      expect(response).not.toBeNull();
      expect(response!.status()).toBe(200);
      expect(response!.headers()['content-security-policy']).toBeTruthy();
      expect(response!.headers()['x-content-type-options']).toBe('nosniff');
      expect(response!.headers()['access-control-allow-origin']).toBeUndefined();

      // Token da URL é trocado por cookie HttpOnly/SameSite=Strict e removido da barra de endereço.
      await expect(page).toHaveURL(`${srv.baseUrl}/`);
      expect(page.url()).not.toContain('token=');

      const cookies = await page.context().cookies(srv.baseUrl);
      const sessionCookie = cookies.find((c) => c.name === 'tomo_session');
      const csrfCookie = cookies.find((c) => c.name === 'tomo_csrf');
      expect(sessionCookie).toBeDefined();
      expect(sessionCookie!.httpOnly).toBe(true);
      expect(sessionCookie!.sameSite).toBe('Strict');
      expect(sessionCookie!.path).toBe('/');
      expect(csrfCookie).toBeDefined();
      expect(csrfCookie!.httpOnly).toBe(false);
      expect(csrfCookie!.sameSite).toBe('Strict');
      expect(csrfCookie!.path).toBe('/');

      await expect(page.getByRole('heading', { level: 1, name: 'Tomo' })).toBeVisible();
      await expect(page.getByText('Navegador (servidor local)')).toBeVisible();
      await expect(page.getByRole('status')).toHaveText('Conectado');

      // Todos os 3 diretórios gerenciados exibidos devem ficar isolados em srv.tempRoot.
      const pathsRegion = page.getByRole('region', { name: 'Diretórios gerenciados' });
      const pathValues = pathsRegion.locator('dd');
      await expect(pathValues).toHaveCount(3);
      for (const value of await pathValues.allTextContents()) {
        expect(value).toContain(srv.tempRoot);
      }

      const screenshotDir = process.env.TOMO_E2E_SCREENSHOT_DIR?.trim();

      // Garante estado determinístico (claro -> escuro) independente do SO do runner.
      const toggleToDark = page.getByRole('button', { name: 'Ativar modo escuro' });
      const toggleToLight = page.getByRole('button', { name: 'Ativar modo claro' });

      if (await toggleToLight.isVisible()) {
        await toggleToLight.click();
      }
      await expect(page.locator('html')).toHaveAttribute('data-color-scheme', 'light');
      if (screenshotDir) {
        fs.mkdirSync(screenshotDir, { recursive: true });
        await page.mouse.move(0, 0);
        await page.evaluate(() => {
          (document.activeElement as HTMLElement | null)?.blur();
        });
        await page.screenshot({
          path: path.join(screenshotDir, 'tomo_e2e_light.png'),
          fullPage: true,
          animations: 'disabled',
        });
      }

      await toggleToDark.click();
      await expect(page.locator('html')).toHaveAttribute('data-color-scheme', 'dark');
      if (screenshotDir) {
        await page.mouse.move(0, 0);
        await page.evaluate(() => {
          (document.activeElement as HTMLElement | null)?.blur();
        });
        await page.screenshot({
          path: path.join(screenshotDir, 'tomo_e2e_dark.png'),
          fullPage: true,
          animations: 'disabled',
        });
      }

      // Valida segurança (AC-25): cookie sem CSRF, CSRF errado, cookie com Origin inválido, token inválido,
      // sem cookie/token, Origin null/externo e SSE sem autenticação.
      const missingCsrfRpc = await page.request.post(`${srv.baseUrl}/api/AppService/Bootstrap`, {
        headers: { 'Content-Type': 'application/json' },
        data: '{}',
      });
      expect(missingCsrfRpc.status()).toBe(403);

      const wrongCsrfRpc = await page.request.post(`${srv.baseUrl}/api/AppService/Bootstrap`, {
        headers: {
          'Content-Type': 'application/json',
          'X-Tomo-CSRF': 'csrf-invalido',
        },
        data: '{}',
      });
      expect(wrongCsrfRpc.status()).toBe(403);

      const cookieEvilOriginRpc = await page.request.post(
        `${srv.baseUrl}/api/AppService/Bootstrap`,
        {
          headers: {
            'Content-Type': 'application/json',
            'X-Tomo-CSRF': csrfCookie!.value,
            Origin: 'https://evil.example',
          },
          data: '{}',
        },
      );
      expect(cookieEvilOriginRpc.status()).toBe(403);

      const invalidTokenExchange = await fetch(`${srv.baseUrl}/?token=invalido`);
      expect(invalidTokenExchange.status).toBe(403);
      await invalidTokenExchange.body?.cancel();

      const noCookieRpc = await fetch(`${srv.baseUrl}/api/AppService/Bootstrap`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      expect(noCookieRpc.status).toBe(403);
      await noCookieRpc.body?.cancel();

      const evilOriginRpc = await fetch(`${srv.baseUrl}/api/AppService/Bootstrap`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Tomo-Token': srv.token,
          Origin: 'https://evil.example',
        },
        body: '{}',
      });
      expect(evilOriginRpc.status).toBe(403);
      await evilOriginRpc.body?.cancel();

      const nullOriginRpc = await fetch(`${srv.baseUrl}/api/AppService/Bootstrap`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Tomo-Token': srv.token,
          Origin: 'null',
        },
        body: '{}',
      });
      expect(nullOriginRpc.status).toBe(403);
      await nullOriginRpc.body?.cancel();

      const unauthSSE = await fetch(`${srv.baseUrl}/api/events`);
      expect(unauthSSE.status).toBe(403);
      await unauthSSE.body?.cancel();

      expect(externalRequests).toEqual([]);
      expect(consoleErrors).toEqual([]);
    } finally {
      stderrLog = await srv.stop();
    }

    expect(stderrLog.includes('?token='), 'stderr não deve conter ?token=').toBe(false);
    expect(stderrLog.includes(srv.token), 'stderr não deve conter o token de sessão').toBe(false);
  });
});
