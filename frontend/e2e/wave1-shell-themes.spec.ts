import { expect, test } from '@playwright/test';
import { snap, startRealServer } from './helpers';

const STYLES = ['tomo', 'fluent', 'gtk', 'qt'] as const;
const SCHEMES = ['light', 'dark'] as const;

test.describe('Wave 1 — Shell multi-tema, Boas-vindas e Configurações', () => {
  test('troca ao vivo de 4 temas × claro/escuro com persistência, painéis, menu e todas as seções de Configurações', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const srv = await startRealServer();
    try {
      await page.goto(srv.authUrl, { waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId('welcome-view')).toBeVisible();
      await expect(page.getByTestId('connection-badge')).toHaveText('Conectado');

      // 1-8: Todos os 4 temas × claro/escuro na tela de Boas-vindas
      let shotIndex = 1;
      for (const style of STYLES) {
        for (const scheme of SCHEMES) {
          await page.getByTestId(`quick-style-${style}`).click();
          await page.getByTestId(`quick-theme-${scheme}`).click();
          await expect(page.locator('html')).toHaveAttribute('data-style', style);
          await expect(page.locator('html')).toHaveAttribute('data-color-scheme', scheme);
          const idx = String(shotIndex++).padStart(2, '0');
          await snap(page, 'wave1', `${idx}_welcome_${style}_${scheme}.png`);
        }
      }

      // Persiste tema selecionado (qt/dark) após recarregar
      await page.reload({ waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId('welcome-view')).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute('data-style', 'qt');
      await expect(page.locator('html')).toHaveAttribute('data-color-scheme', 'dark');

      // Volta para Tomo claro para capturas de layout/overlays
      await page.getByTestId('quick-style-tomo').click();
      await page.getByTestId('quick-theme-light').click();
      await expect(page.locator('html')).toHaveAttribute('data-style', 'tomo');
      await expect(page.locator('html')).toHaveAttribute('data-color-scheme', 'light');

      // 9: Menu do app aberto
      await page.getByTestId('app-menu-trigger').click();
      await expect(page.getByTestId('app-menu-content')).toBeVisible();
      await snap(page, 'wave1', '09_app_menu_open.png', { blur: false });
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('app-menu-content')).toBeHidden();

      // 10: Área de trabalho vazia com painéis expandidos (Arquivos + Estrutura)
      await page.getByTestId('welcome-preview-workspace').click();
      await expect(page.getByTestId('empty-workspace-view')).toBeVisible();
      await expect(page.getByTestId('sidebar-panel')).toBeVisible();
      await expect(page.getByTestId('right-panel')).toBeVisible();
      await snap(page, 'wave1', '10_workspace_empty_panels.png');

      // 11: Busca + Backlinks + painel esquerdo redimensionado por teclado
      await page.getByTestId('sidebar-tab-search').click();
      await page.getByTestId('right-tab-backlinks').click();
      const leftSep = page.getByRole('separator', { name: 'Redimensionar painel esquerdo' });
      await leftSep.focus();
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('ArrowRight');
      await expect(leftSep).toHaveAttribute('aria-valuenow', '304');
      await snap(page, 'wave1', '11_workspace_search_backlinks.png');

      // 12: Painéis colapsados via atalhos Ctrl+\ e Ctrl+Shift+\
      await page.getByTestId('toggle-sidebar-btn').click();
      await page.getByTestId('toggle-right-panel-btn').click();
      await expect(page.getByTestId('sidebar-panel')).toBeHidden();
      await expect(page.getByTestId('right-panel')).toBeHidden();
      await snap(page, 'wave1', '12_workspace_panels_collapsed.png');

      // Reabre painéis e volta para Boas-vindas
      await page.getByTestId('toggle-sidebar-btn').click();
      await page.getByTestId('toggle-right-panel-btn').click();

      // 13-17: Todas as 5 seções do SettingsDialog (valida que cada painel ocupa a coluna direita)
      await page.getByTestId('open-settings-btn').click();
      await expect(page.getByTestId('settings-dialog')).toBeVisible();
      const navBox = await page
        .getByRole('tablist', { name: 'Seções de configuração' })
        .boundingBox();
      expect(navBox).not.toBeNull();
      const assertRightColumn = async (panelTestId: string) => {
        const panel = page.getByTestId(panelTestId);
        await expect(panel).toBeVisible();
        const box = await panel.boundingBox();
        expect(box).not.toBeNull();
        expect(box!.x).toBeGreaterThanOrEqual(navBox!.x + navBox!.width - 1);
        expect(box!.y).toBeLessThanOrEqual(navBox!.y + 2);
      };

      await assertRightColumn('settings-panel-appearance');
      await snap(page, 'wave1', '13_settings_appearance.png');

      await page.getByTestId('settings-nav-editor').click();
      await assertRightColumn('settings-panel-editor');
      await snap(page, 'wave1', '14_settings_editor.png');

      await page.getByTestId('settings-nav-files').click();
      await assertRightColumn('settings-panel-files');
      await snap(page, 'wave1', '15_settings_files.png');

      await page.getByTestId('settings-nav-shortcuts').click();
      await assertRightColumn('settings-panel-shortcuts');
      await snap(page, 'wave1', '16_settings_shortcuts.png');

      await page.getByTestId('settings-nav-about').click();
      await assertRightColumn('settings-panel-about');
      await snap(page, 'wave1', '17_settings_about.png');

      // 18: Confirmação de Restaurar padrões
      await page.getByTestId('settings-nav-appearance').click();
      await page.getByTestId('settings-style-gtk').click();
      await page.getByTestId('settings-reset-btn').click();
      await expect(page.getByTestId('reset-confirm-dialog')).toBeVisible();
      await snap(page, 'wave1', '18_settings_reset_confirm.png');

      // 19: Toast após restaurar padrões
      await page.getByTestId('reset-confirm-btn').click();
      await expect(page.getByTestId('toast-success')).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute('data-style', 'tomo');
      await snap(page, 'wave1', '19_toast_after_reset.png');
    } finally {
      await srv.stop();
    }
  });
});
