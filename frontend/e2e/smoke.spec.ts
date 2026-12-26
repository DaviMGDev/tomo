import { expect, test } from '@playwright/test';
import { redactTokens, startRealServer } from './helpers';

test.describe('tomo-server real E2E (Etapa 1)', () => {
  test('boot autenticado, cookies seguros, SSE ao vivo, Boas-vindas e zero rede externa (AC-24, AC-25)', async ({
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

      await expect(page.getByTestId('welcome-view')).toBeVisible();
      await expect(page.getByTestId('connection-badge')).toHaveText('Conectado');
      await expect(page.getByTestId('window-controls')).toHaveCount(0);

      // Valida isolamento de diretórios gerenciados na seção Sobre.
      await page.getByTestId('open-settings-btn').click();
      await page.getByTestId('settings-nav-about').click();
      const aboutPanel = page.getByTestId('settings-panel-about');
      const aboutText = await aboutPanel.textContent();
      expect(aboutText).toContain(srv.tempRoot);
      expect(aboutText).toContain('Web — servidor local');
      await page.getByTestId('settings-done-btn').click();

      // Valida segurança (AC-25).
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
