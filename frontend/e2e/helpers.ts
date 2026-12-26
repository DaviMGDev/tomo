import { spawn, type ChildProcessByStdio } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(CURRENT_DIR, '..', '..');

export interface RunningServer {
  baseUrl: string;
  authUrl: string;
  token: string;
  tempRoot: string;
  dataDir: string;
  xdgDataHome: string;
  stop: () => Promise<string>;
}

export function redactTokens(input: string, knownToken?: string): string {
  let out = input.replace(/([?&]token=)[A-Za-z0-9_-]+/gi, '$1<redacted>');
  if (knownToken) {
    out = out.split(knownToken).join('<redacted>');
  }
  return out;
}

export function resolveServerBinary(): string {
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

export interface ServerDirs {
  tempRoot: string;
  homeDir: string;
  dataDir: string;
  xdgDataHome: string;
}

export async function startRealServer(
  extraArgsOrFactory: string[] | ((dirs: ServerDirs) => string[]) = [],
): Promise<RunningServer> {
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
    const xdgDataHome = path.join(tempRoot, 'xdg-data');
    const homeDir = path.join(tempRoot, 'home');
    fs.mkdirSync(configDir, { recursive: true });
    fs.mkdirSync(cacheDir, { recursive: true });
    fs.mkdirSync(xdgDataHome, { recursive: true });
    fs.mkdirSync(homeDir, { recursive: true });

    const extraArgs =
      typeof extraArgsOrFactory === 'function'
        ? extraArgsOrFactory({ tempRoot, homeDir, dataDir: configDir, xdgDataHome })
        : extraArgsOrFactory;

    const env: NodeJS.ProcessEnv = {
      ...process.env,
      HOME: homeDir,
      XDG_CONFIG_HOME: configDir,
      XDG_CACHE_HOME: cacheDir,
      XDG_DATA_HOME: xdgDataHome,
      APPDATA: configDir,
      LOCALAPPDATA: cacheDir,
      USERPROFILE: homeDir,
    };

    proc = spawn(binaryPath, ['--no-open', '--port', '0', ...extraArgs], {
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
      dataDir: configDir,
      xdgDataHome,
      stop,
    };
  } catch (err) {
    await stop();
    throw err;
  }
}

export async function snap(
  page: Page,
  subDir: string,
  filename: string,
  options?: { blur?: boolean; fullPage?: boolean },
): Promise<void> {
  const baseDir = process.env.TOMO_E2E_SCREENSHOT_DIR?.trim();
  if (!baseDir) return;
  const targetDir = path.join(baseDir, subDir);
  fs.mkdirSync(targetDir, { recursive: true });
  await page.mouse.move(0, 0);
  if (options?.blur !== false) {
    await page.evaluate(() => {
      (document.activeElement as HTMLElement | null)?.blur();
    });
  }
  await page.screenshot({
    path: path.join(targetDir, filename),
    fullPage: options?.fullPage ?? false,
    animations: 'disabled',
  });
}
