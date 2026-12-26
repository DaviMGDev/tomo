import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { expect, test } from '@playwright/test';
import { snap, startRealServer } from './helpers';

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i]!;
    for (let k = 0; k < 8; k += 1) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

// Gera um PNG RGBA 240×140 colorido com bordas/cantos transparentes para comprovar
// decodificação real e grade xadrez de transparência via /assets/<rootKey>/.
function writeSamplePNG(filePath: string): void {
  const width = 240;
  const height = 140;
  const raw = Buffer.alloc((width * 4 + 1) * height);

  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0; // filter: None
    for (let x = 0; x < width; x += 1) {
      const px = rowStart + 1 + x * 4;
      const inOuterBorder = x < 16 || x >= width - 16 || y < 14 || y >= height - 14;
      const inCornerCut =
        (x < 34 && y < 30) ||
        (x >= width - 34 && y < 30) ||
        (x < 34 && y >= height - 30) ||
        (x >= width - 34 && y >= height - 30);

      if (inOuterBorder || inCornerCut) {
        // Transparente para destacar o fundo xadrez.
        raw[px] = 0;
        raw[px + 1] = 0;
        raw[px + 2] = 0;
        raw[px + 3] = 0;
      } else if (x < 96) {
        // Bloco azul-índigo
        raw[px] = 59;
        raw[px + 1] = 111;
        raw[px + 2] = 224;
        raw[px + 3] = 255;
      } else if (x < 162) {
        // Bloco verde-azulado
        raw[px] = 28;
        raw[px + 1] = 166;
        raw[px + 2] = 158;
        raw[px + 3] = 255;
      } else {
        // Bloco âmbar
        raw[px] = 235;
        raw[px + 1] = 163;
        raw[px + 2] = 52;
        raw[px + 3] = 255;
      }

      // Faixa diagonal branca translúcida para efeito visual de diagrama.
      if (!inOuterBorder && !inCornerCut && Math.abs(y - (height - x * 0.52)) < 6) {
        raw[px] = 255;
        raw[px + 1] = 255;
        raw[px + 2] = 255;
        raw[px + 3] = 230;
      }
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type: RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const idat = zlib.deflateSync(raw);
  const png = Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
  fs.writeFileSync(filePath, png);
}

test.describe('Wave 2 — Pasta/Arquivo, PathGuard, Árvore, Lixeira, Watcher e Logs', () => {
  test('fluxo completo de abertura, árvore, CRUD, rename, mover, Lixeira, watcher SSE, imagem local e logs', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const srv = await startRealServer();
    const consoleErrors: string[] = [];
    const externalRequests: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('request', (req) => {
      const url = req.url();
      if (url.startsWith('http://') || url.startsWith('https://')) {
        if (!url.startsWith(srv.baseUrl)) {
          externalRequests.push(url);
        }
      }
    });

    const fixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tomo-w2-ws-'));
    const emptyRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tomo-w2-empty-'));
    try {
      // Prepara pasta de notas com subpasta, imagem e pastas ignoradas
      fs.mkdirSync(path.join(fixtureRoot, 'Projetos'), { recursive: true });
      fs.mkdirSync(path.join(fixtureRoot, '.git'), { recursive: true });
      fs.mkdirSync(path.join(fixtureRoot, 'node_modules', 'pkg'), { recursive: true });
      fs.writeFileSync(path.join(fixtureRoot, 'Alpha.md'), '# Alpha\n');
      fs.writeFileSync(path.join(fixtureRoot, 'Beta.md'), '# Beta\n');
      fs.writeFileSync(path.join(fixtureRoot, 'Projetos', 'Guia 2.md'), '# Guia 2\n');
      fs.writeFileSync(path.join(fixtureRoot, 'Projetos', 'Guia 10.md'), '# Guia 10\n');
      fs.writeFileSync(path.join(fixtureRoot, '.git', 'secret.md'), 'oculto');
      fs.writeFileSync(path.join(fixtureRoot, 'node_modules', 'pkg', 'index.md'), 'oculto');
      writeSamplePNG(path.join(fixtureRoot, 'diagrama.png'));

      await page.goto(srv.authUrl, { waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId('welcome-view')).toBeVisible();

      // 01: FolderPickerDialog em modo pasta
      await page.getByTestId('welcome-open-folder').click();
      await expect(page.getByTestId('folder-picker-dialog')).toBeVisible();
      await page.getByTestId('picker-path-input').fill(fixtureRoot);
      await page.getByTestId('picker-go-btn').click();
      await expect(page.getByTestId('picker-entry-Projetos')).toBeVisible();
      await snap(page, 'wave2', '01_folder_picker_dialog.png', { blur: false });

      // 02: FolderPickerDialog em modo arquivo
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('folder-picker-dialog')).toBeHidden();
      await page.getByTestId('welcome-open-file').click();
      await expect(page.getByTestId('folder-picker-dialog')).toBeVisible();
      await page.getByTestId('picker-path-input').fill(fixtureRoot);
      await page.getByTestId('picker-go-btn').click();
      await page.getByTestId('picker-entry-Alpha.md').click();
      await snap(page, 'wave2', '02_file_picker_dialog.png', { blur: false });

      // Abre a pasta principal pelo picker
      await page.keyboard.press('Escape');
      await page.getByTestId('welcome-open-folder').click();
      await page.getByTestId('picker-path-input').fill(fixtureRoot);
      await page.getByTestId('picker-go-btn').click();
      await expect(page.getByTestId('picker-entry-Alpha.md')).toBeVisible();
      await page.getByTestId('picker-confirm-btn').click();

      await expect(page.getByTestId('file-tree')).toBeVisible();
      // .git e node_modules nunca aparecem na árvore
      await expect(page.getByTestId('tree-item-.git')).toHaveCount(0);
      await expect(page.getByTestId('tree-item-node_modules')).toHaveCount(0);

      // 03: Árvore expandida com ordenação natural (Guia 2 antes de Guia 10)
      await page.getByTestId('tree-item-Projetos').click();
      await expect(page.getByTestId('tree-item-Projetos/Guia 2.md')).toBeVisible();
      await expect(page.getByTestId('tree-item-Projetos/Guia 10.md')).toBeVisible();
      await snap(page, 'wave2', '03_workspace_tree_expanded.png');

      // 04: Pasta vazia amigável
      await page.getByTestId('app-menu-trigger').click();
      await page.getByTestId('menu-open-folder').click();
      await page.getByTestId('picker-path-input').fill(emptyRoot);
      await page.getByTestId('picker-go-btn').click();
      await page.getByTestId('picker-confirm-btn').click();
      await expect(page.getByTestId('tree-empty-folder')).toBeVisible();
      await snap(page, 'wave2', '04_tree_empty_folder.png');

      // Volta para a pasta principal
      await page.getByTestId('app-menu-trigger').click();
      await page.getByTestId('menu-open-folder').click();
      await page.getByTestId('picker-path-input').fill(fixtureRoot);
      await page.getByTestId('picker-go-btn').click();
      await page.getByTestId('picker-confirm-btn').click();
      await expect(page.getByTestId('tree-item-Beta.md')).toBeVisible();
      await page.getByTestId('tree-item-Projetos').click();
      await expect(page.getByTestId('tree-item-Projetos/Guia 2.md')).toBeVisible();

      // 05: Menu de contexto da árvore
      await page.getByTestId('tree-item-Beta.md').hover();
      await page.getByTestId('tree-more-Beta.md').click();
      await expect(page.getByTestId('tree-context-menu')).toBeVisible();
      await snap(page, 'wave2', '05_tree_context_menu.png', { blur: false });
      await page.keyboard.press('Escape');

      // 06: Criar nova nota e nova pasta
      await page.getByTestId('tree-new-note-btn').click();
      const noteInput = page.getByTestId('tree-rename-input');
      await expect(noteInput).toBeVisible();
      await page.keyboard.press('Enter');
      await expect(page.getByTestId('tree-item-Nota sem título.md')).toBeVisible();

      await page.getByTestId('tree-new-folder-btn').click();
      const folderInput = page.getByTestId('tree-rename-input');
      await expect(folderInput).toBeVisible();
      await folderInput.fill('Arquivo');
      await page.keyboard.press('Enter');
      await expect(page.getByTestId('tree-item-Arquivo')).toBeVisible();
      await snap(page, 'wave2', '06_tree_create_note_and_folder.png');

      // 07: Rename inline
      await page.getByTestId('tree-item-Nota sem título.md').hover();
      await page.getByTestId('tree-more-Nota sem título.md').click();
      await page.getByTestId('tree-menu-rename').click();
      await expect(page.getByTestId('tree-rename-input')).toBeVisible();
      await snap(page, 'wave2', '07_tree_inline_rename.png', { blur: false });

      // 08: Erro de colisão ao renomear
      await page.getByTestId('tree-rename-input').fill('Alpha.md');
      await page.keyboard.press('Enter');
      await expect(page.getByTestId('tree-rename-error')).toBeVisible();
      await snap(page, 'wave2', '08_tree_rename_collision_error.png', { blur: false });
      await page.keyboard.press('Escape');

      // 09: MoveFileDialog
      await page.getByTestId('tree-item-Nota sem título.md').hover();
      await page.getByTestId('tree-more-Nota sem título.md').click();
      await page.getByTestId('tree-menu-move').click();
      await expect(page.getByTestId('move-file-dialog')).toBeVisible();
      await page.getByTestId('move-dest-Arquivo').click();
      await snap(page, 'wave2', '09_move_file_dialog.png', { blur: false });
      await page.getByTestId('move-confirm-btn').click();
      await expect(page.getByTestId('tree-item-Arquivo/Nota sem título.md')).toBeVisible();

      // 10 & 11: ConfirmTrashDialog e toast após mover para a Lixeira isolada
      await page.getByTestId('tree-item-Beta.md').hover();
      await page.getByTestId('tree-more-Beta.md').click();
      await page.getByTestId('tree-menu-trash').click();
      await expect(page.getByTestId('confirm-trash-dialog')).toBeVisible();
      await snap(page, 'wave2', '10_confirm_trash_dialog.png', { blur: false });
      await page.getByTestId('confirm-trash-btn').click();
      await expect(page.getByTestId('tree-item-Beta.md')).toHaveCount(0);
      await expect(page.getByTestId('toast-info').first()).toBeVisible();
      await snap(page, 'wave2', '11_after_trash_toast.png');

      // Verifica FreeDesktop Trash em xdgDataHome isolado
      if (process.platform !== 'win32') {
        const trashFiles = path.join(srv.xdgDataHome, 'Trash', 'files');
        const trashInfo = path.join(srv.xdgDataHome, 'Trash', 'info');
        expect(fs.readdirSync(trashFiles).some((f) => f.includes('Beta.md'))).toBe(true);
        expect(fs.readdirSync(trashInfo).some((f) => f.endsWith('.trashinfo'))).toBe(true);
      }

      // 12: Watcher SSE ao vivo (cria arquivo externamente sem recarregar)
      fs.writeFileSync(path.join(fixtureRoot, 'Externa-SSE.md'), '# criada fora do Tomo\n');
      await expect(page.getByTestId('tree-item-Externa-SSE.md')).toBeVisible({ timeout: 5000 });
      await snap(page, 'wave2', '12_watcher_external_change.png');

      // 13: Pré-visualização de imagem local via /assets/<rootKey>/diagrama.png + traversal 404
      await page.getByTestId('tree-item-diagrama.png').click();
      const img = page.getByTestId('local-image-preview');
      await expect(img).toBeVisible();
      const assetSrc = await img.getAttribute('src');
      expect(assetSrc).toMatch(/^\/assets\/[0-9a-f]+\/diagrama\.png$/);
      const natWidth = await expect
        .poll(() => img.evaluate((el: HTMLImageElement) => (el.complete ? el.naturalWidth : -1)))
        .toBe(240)
        .then(() => 240);
      expect(natWidth).toBe(240);
      await snap(page, 'wave2', '13_local_image_asset_preview.png');

      // Path traversal via contexto de requisição do Playwright (mantém console da página limpo)
      const rk = assetSrc!.split('/')[2]!;
      const travResp = await page
        .context()
        .request.get(`${srv.baseUrl}/assets/${rk}/%2e%2e/secret.png`);
      expect(travResp.status()).toBe(404);

      // 17: Árvore no tema GTK escuro
      await page.getByTestId('open-settings-btn').click();
      await page.getByTestId('settings-style-gtk').click();
      await page.getByTestId('settings-theme-dark').click();
      await page.keyboard.press('Escape');
      await expect(page.locator('html')).toHaveAttribute('data-style', 'gtk');
      await expect(page.locator('html')).toHaveAttribute('data-color-scheme', 'dark');
      await snap(page, 'wave2', '17_workspace_tree_dark_gtk.png');

      // Volta para tema padrão Tomo claro
      await page.getByTestId('open-settings-btn').click();
      await page.getByTestId('settings-style-tomo').click();
      await page.getByTestId('settings-theme-light').click();
      await page.keyboard.press('Escape');

      // 16: Boas-vindas com recentes + erro de item ausente e botão Esquecer
      await page.getByTestId('app-menu-trigger').click();
      await page.getByTestId('menu-close-folder').click();
      await expect(page.getByTestId('welcome-view')).toBeVisible();
      // Remove emptyRoot para provocar erro tolerante ao clicar em recente ausente
      fs.rmSync(emptyRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      await page.getByText(path.basename(emptyRoot)).first().click();
      await expect(page.getByTestId('welcome-error-banner')).toBeVisible();
      await snap(page, 'wave2', '16_welcome_with_recents_and_error_banner.png');

      // Verifica log rotativo sem vazar token efêmero (Linux e Windows)
      const appDirName = process.platform === 'win32' ? 'Tomo' : 'tomo';
      const logFile = path.join(srv.dataDir, appDirName, 'logs', 'tomo.log');
      expect(fs.existsSync(logFile)).toBe(true);
      const logText = fs.readFileSync(logFile, 'utf8');
      expect(logText.length).toBeGreaterThan(0);
      expect(logText).not.toContain(srv.token);

      expect(externalRequests).toEqual([]);
      expect(consoleErrors).toEqual([]);
    } finally {
      await srv.stop();
      fs.rmSync(fixtureRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      fs.rmSync(emptyRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
  });

  test('CLI auto-open de pasta e modo arquivo único com pasta pai insegura', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const cliFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'tomo-w2-cli-'));
    fs.writeFileSync(path.join(cliFolder, 'Inicio.md'), '# CLI\n');
    fs.writeFileSync(path.join(cliFolder, 'Notas.md'), '# Notas\n');

    // 15: CLI auto-open de pasta
    const srvCLI = await startRealServer([cliFolder]);
    try {
      await page.goto(srvCLI.authUrl, { waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId('file-tree')).toBeVisible();
      await expect(page.getByTestId('tree-item-Inicio.md')).toBeVisible();
      await snap(page, 'wave2', '15_cli_auto_open_folder.png');
    } finally {
      await srvCLI.stop();
      fs.rmSync(cliFolder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }

    // 14: Modo arquivo único em pasta pai insegura ($HOME / %USERPROFILE%)
    const srvSingle = await startRealServer(({ homeDir }) => {
      const unsafeFile = path.join(homeDir, 'nota-solta.md');
      fs.writeFileSync(unsafeFile, '# Nota avulsa\n');
      return [unsafeFile];
    });
    try {
      await page.goto(srvSingle.authUrl, { waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId('single-file-banner')).toBeVisible();
      await expect(page.getByTestId('sidebar-panel')).toHaveCount(0);
      await expect(page.getByTestId('right-panel')).toHaveCount(0);
      await snap(page, 'wave2', '14_single_file_mode_unsafe_parent.png');
    } finally {
      await srvSingle.stop();
    }
  });
});
