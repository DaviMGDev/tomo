import { useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import * as RadioGroup from '@radix-ui/react-radio-group';
import * as Slider from '@radix-ui/react-slider';
import * as Switch from '@radix-ui/react-switch';
import * as Tabs from '@radix-ui/react-tabs';
import {
  FileCode2,
  FolderOpen,
  Info,
  Keyboard,
  Palette,
  RotateCcw,
  ScrollText,
  Sliders,
  X,
} from 'lucide-react';
import { ptBR } from '../i18n/pt-BR';
import { api } from '../services/api';
import { formatServiceError } from '../services/errors';
import type {
  ReadingWidth,
  SettingsSection,
  TabSize,
  ThemeMode,
  UnresolvedLinkAction,
  VisualStyle,
} from '../services/transport';
import { useSettingsStore } from '../stores/settingsStore';
import { useToastsStore } from '../stores/toastsStore';
import { useUIStore } from '../stores/uiStore';
import { useWorkspaceStore } from '../stores/workspaceStore';

const NAV_ITEMS: { id: SettingsSection; label: string; icon: React.ReactNode }[] = [
  {
    id: 'appearance',
    label: ptBR.settings.sections.appearance,
    icon: <Palette size={15} aria-hidden="true" />,
  },
  {
    id: 'editor',
    label: ptBR.settings.sections.editor,
    icon: <FileCode2 size={15} aria-hidden="true" />,
  },
  {
    id: 'files',
    label: ptBR.settings.sections.files,
    icon: <FolderOpen size={15} aria-hidden="true" />,
  },
  {
    id: 'shortcuts',
    label: ptBR.settings.sections.shortcuts,
    icon: <Keyboard size={15} aria-hidden="true" />,
  },
  { id: 'about', label: ptBR.settings.sections.about, icon: <Info size={15} aria-hidden="true" /> },
];

const STYLE_OPTIONS: VisualStyle[] = ['tomo', 'auto', 'fluent', 'gtk', 'qt'];
const THEME_OPTIONS: ThemeMode[] = ['light', 'dark', 'system'];
const READING_WIDTH_OPTIONS: ReadingWidth[] = ['720', '900', 'full'];
const TAB_SIZE_OPTIONS: TabSize[] = ['2', '4', 'tab'];
const UNRESOLVED_OPTIONS: UnresolvedLinkAction[] = ['sameFolder', 'root', 'ask'];

function SettingSwitch({
  id,
  checked,
  label,
  hint,
  onCheckedChange,
  disabled,
}: {
  id: string;
  checked: boolean;
  label: string;
  hint: string;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="tomo-setting-row">
      <div className="tomo-setting-info">
        <label htmlFor={id} className="tomo-setting-label">
          {label}
        </label>
        <span className="tomo-setting-hint">{hint}</span>
      </div>
      <Switch.Root
        id={id}
        className="tomo-switch"
        checked={checked}
        disabled={disabled}
        onCheckedChange={onCheckedChange}
      >
        <Switch.Thumb className="tomo-switch-thumb" />
      </Switch.Root>
    </div>
  );
}

function SettingSlider({
  label,
  hint,
  value,
  min,
  max,
  step,
  suffix,
  disabled,
  testId,
  onChange,
}: {
  label: string;
  hint: string;
  value: number;
  min: number;
  max: number;
  step: number;
  suffix: string;
  disabled?: boolean;
  testId?: string;
  onChange: (value: number) => void;
}) {
  const [draftValue, setDraftValue] = useState<number | null>(null);
  const shown = draftValue ?? value;

  return (
    <div className="tomo-setting-row">
      <div className="tomo-setting-info">
        <span className="tomo-setting-label">{label}</span>
        <span className="tomo-setting-hint">{hint}</span>
      </div>
      <div className="tomo-slider-wrap">
        <Slider.Root
          className="tomo-slider"
          min={min}
          max={max}
          step={step}
          value={[shown]}
          disabled={disabled}
          onValueChange={(vals) => {
            if (typeof vals[0] === 'number') setDraftValue(vals[0]);
          }}
          onValueCommit={(vals) => {
            setDraftValue(null);
            if (typeof vals[0] === 'number') onChange(vals[0]);
          }}
          data-testid={testId}
        >
          <Slider.Track className="tomo-slider-track">
            <Slider.Range className="tomo-slider-range" />
          </Slider.Track>
          <Slider.Thumb className="tomo-slider-thumb" aria-label={label} />
        </Slider.Root>
        <span className="tomo-slider-value">
          {shown} {suffix}
        </span>
      </div>
    </div>
  );
}

export function SettingsDialog() {
  const open = useUIStore((s) => s.settingsOpen);
  const section = useUIStore((s) => s.settingsSection);
  const setSection = useUIStore((s) => s.setSettingsSection);
  const closeSettings = useUIStore((s) => s.closeSettings);

  const config = useSettingsStore((s) => s.config);
  const effective = useSettingsStore((s) => s.effective);
  const updateConfig = useSettingsStore((s) => s.updateConfig);
  const resetDefaults = useSettingsStore((s) => s.resetDefaults);

  const bootstrap = useWorkspaceStore((s) => s.bootstrap);
  const addToast = useToastsStore((s) => s.addToast);

  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  const handleOpenDataDir = async () => {
    const res = await api.openAppDataFolder();
    if (!res.ok) {
      addToast({ variant: 'warning', message: formatServiceError(res.error) });
      return;
    }
    addToast({ variant: 'info', message: ptBR.toasts.folderOpened });
  };

  const handleOpenLogsDir = async () => {
    const res = await api.openLogsFolder();
    if (!res.ok) {
      addToast({ variant: 'warning', message: formatServiceError(res.error) });
      return;
    }
    addToast({ variant: 'info', message: ptBR.toasts.folderOpened });
  };

  const handleConfirmReset = async () => {
    const ok = await resetDefaults();
    if (ok) {
      setResetConfirmOpen(false);
    }
  };

  const build = bootstrap?.build;
  const dirs = bootstrap?.paths;
  const showDefaultApps = bootstrap?.capabilities.defaultAppsSettings === true;

  return (
    <>
      <Dialog.Root open={open} onOpenChange={(next) => (!next ? closeSettings() : undefined)}>
        <Dialog.Portal>
          <Dialog.Overlay className="tomo-dialog-overlay" />
          <Dialog.Content className="tomo-dialog-content" data-testid="settings-dialog">
            <div className="tomo-dialog-header">
              <div>
                <Dialog.Title className="tomo-dialog-title">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                    <Sliders size={16} aria-hidden="true" />
                    <span>{ptBR.settings.title}</span>
                  </span>
                </Dialog.Title>
                <Dialog.Description
                  className="tomo-dialog-desc"
                  style={{ fontSize: 'var(--tomo-text-caption)' }}
                >
                  {ptBR.settings.description}
                </Dialog.Description>
              </div>
              <Dialog.Close asChild>
                <button
                  type="button"
                  className="tomo-icon-btn"
                  aria-label={ptBR.settings.close}
                  data-testid="settings-close-btn"
                >
                  <X size={16} aria-hidden="true" />
                </button>
              </Dialog.Close>
            </div>

            <Tabs.Root
              value={section}
              onValueChange={(val) => setSection(val as SettingsSection)}
              orientation="vertical"
              className="tomo-settings-body"
            >
              <Tabs.List className="tomo-settings-nav" aria-label={ptBR.settings.navLabel}>
                {NAV_ITEMS.map((item) => (
                  <Tabs.Trigger
                    key={item.id}
                    value={item.id}
                    className="tomo-settings-nav-item"
                    data-testid={`settings-nav-${item.id}`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </Tabs.Trigger>
                ))}
              </Tabs.List>

              <Tabs.Content
                value="appearance"
                className="tomo-settings-panel"
                data-testid="settings-panel-appearance"
              >
                <h2 className="tomo-settings-heading">{ptBR.settings.appearance.heading}</h2>

                <div className="tomo-setting-row tomo-setting-row--stacked">
                  <div className="tomo-setting-info">
                    <span className="tomo-setting-label">
                      {ptBR.settings.appearance.styleLabel}
                    </span>
                    <span className="tomo-setting-hint">{ptBR.settings.appearance.styleHint}</span>
                  </div>
                  <div
                    className="tomo-segmented"
                    role="group"
                    aria-label={ptBR.settings.appearance.styleLabel}
                  >
                    {STYLE_OPTIONS.map((style) => (
                      <button
                        key={style}
                        type="button"
                        className="tomo-segmented-btn"
                        aria-pressed={config.appearance.style === style}
                        data-testid={`settings-style-${style}`}
                        onClick={() => void updateConfig({ appearance: { style } })}
                      >
                        {ptBR.styles[style]}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="tomo-setting-row">
                  <div className="tomo-setting-info">
                    <span className="tomo-setting-label">
                      {ptBR.settings.appearance.themeLabel}
                    </span>
                    <span className="tomo-setting-hint">{ptBR.settings.appearance.themeHint}</span>
                  </div>
                  <div
                    className="tomo-segmented"
                    role="group"
                    aria-label={ptBR.settings.appearance.themeLabel}
                  >
                    {THEME_OPTIONS.map((theme) => (
                      <button
                        key={theme}
                        type="button"
                        className="tomo-segmented-btn"
                        aria-pressed={config.appearance.theme === theme}
                        data-testid={`settings-theme-${theme}`}
                        onClick={() => void updateConfig({ appearance: { theme } })}
                      >
                        {ptBR.themes[theme]}
                      </button>
                    ))}
                  </div>
                </div>

                <SettingSwitch
                  id="adapt-system-colors"
                  checked={config.appearance.adaptSystemColors}
                  label={ptBR.settings.appearance.adaptColorsLabel}
                  hint={
                    effective.usedFallback
                      ? ptBR.settings.appearance.adaptFallbackNotice
                      : ptBR.settings.appearance.adaptColorsHint
                  }
                  onCheckedChange={(adaptSystemColors) =>
                    void updateConfig({ appearance: { adaptSystemColors } })
                  }
                />

                <div className="tomo-setting-row">
                  <div className="tomo-setting-info">
                    <span className="tomo-setting-label">
                      {ptBR.settings.appearance.readingWidthLabel}
                    </span>
                    <span className="tomo-setting-hint">
                      {ptBR.settings.appearance.readingWidthHint}
                    </span>
                  </div>
                  <div
                    className="tomo-segmented"
                    role="group"
                    aria-label={ptBR.settings.appearance.readingWidthLabel}
                  >
                    {READING_WIDTH_OPTIONS.map((width) => (
                      <button
                        key={width}
                        type="button"
                        className="tomo-segmented-btn"
                        aria-pressed={config.appearance.readingWidth === width}
                        data-testid={`settings-width-${width}`}
                        onClick={() => void updateConfig({ appearance: { readingWidth: width } })}
                      >
                        {ptBR.readingWidths[width]}
                      </button>
                    ))}
                  </div>
                </div>

                <SettingSlider
                  label={ptBR.settings.appearance.readingFontLabel}
                  hint={ptBR.settings.appearance.readingFontHint}
                  value={config.appearance.readingFontSize}
                  min={14}
                  max={22}
                  step={1}
                  suffix="px"
                  testId="slider-reading-font"
                  onChange={(readingFontSize) =>
                    void updateConfig({ appearance: { readingFontSize } })
                  }
                />

                <SettingSlider
                  label={ptBR.settings.appearance.editorFontLabel}
                  hint={ptBR.settings.appearance.editorFontHint}
                  value={config.appearance.editorFontSize}
                  min={12}
                  max={20}
                  step={1}
                  suffix="px"
                  testId="slider-editor-font"
                  onChange={(editorFontSize) =>
                    void updateConfig({ appearance: { editorFontSize } })
                  }
                />

                <SettingSlider
                  label={ptBR.settings.appearance.zoomLabel}
                  hint={ptBR.settings.appearance.zoomHint}
                  value={config.appearance.uiZoom}
                  min={80}
                  max={200}
                  step={10}
                  suffix="%"
                  testId="slider-ui-zoom"
                  onChange={(uiZoom) => void updateConfig({ appearance: { uiZoom } })}
                />

                <div className="tomo-setting-row">
                  <div className="tomo-setting-info">
                    <span className="tomo-setting-label">
                      {ptBR.settings.appearance.languageLabel}
                    </span>
                    <span className="tomo-setting-hint">
                      {ptBR.settings.appearance.languageHint}
                    </span>
                  </div>
                  <span className="tomo-badge">{ptBR.settings.appearance.languageValue}</span>
                </div>

                <div className="tomo-setting-row" style={{ borderBlockEnd: 0 }}>
                  <div className="tomo-setting-info">
                    <span className="tomo-setting-label">
                      {ptBR.settings.appearance.resetButton}
                    </span>
                    <span className="tomo-setting-hint">{ptBR.settings.appearance.resetHint}</span>
                  </div>
                  <button
                    type="button"
                    className="tomo-button"
                    data-testid="settings-reset-btn"
                    onClick={() => setResetConfirmOpen(true)}
                  >
                    <RotateCcw size={14} aria-hidden="true" />
                    <span>{ptBR.settings.appearance.resetButton}</span>
                  </button>
                </div>
              </Tabs.Content>

              <Tabs.Content
                value="editor"
                className="tomo-settings-panel"
                data-testid="settings-panel-editor"
              >
                <h2 className="tomo-settings-heading">{ptBR.settings.editor.heading}</h2>

                <SettingSwitch
                  id="editor-autosave"
                  checked={config.editor.autosave}
                  label={ptBR.settings.editor.autosaveLabel}
                  hint={ptBR.settings.editor.autosaveHint}
                  onCheckedChange={(autosave) => void updateConfig({ editor: { autosave } })}
                />

                <SettingSlider
                  label={ptBR.settings.editor.autosaveDelayLabel}
                  hint={ptBR.settings.editor.autosaveDelayHint}
                  value={config.editor.autosaveDelayMs}
                  min={300}
                  max={5000}
                  step={100}
                  suffix="ms"
                  disabled={!config.editor.autosave}
                  testId="slider-autosave-delay"
                  onChange={(autosaveDelayMs) => void updateConfig({ editor: { autosaveDelayMs } })}
                />

                <div className="tomo-setting-row">
                  <div className="tomo-setting-info">
                    <span className="tomo-setting-label">{ptBR.settings.editor.tabSizeLabel}</span>
                    <span className="tomo-setting-hint">{ptBR.settings.editor.tabSizeHint}</span>
                  </div>
                  <div
                    className="tomo-segmented"
                    role="group"
                    aria-label={ptBR.settings.editor.tabSizeLabel}
                  >
                    {TAB_SIZE_OPTIONS.map((tabSize) => (
                      <button
                        key={tabSize}
                        type="button"
                        className="tomo-segmented-btn"
                        aria-pressed={config.editor.tabSize === tabSize}
                        onClick={() => void updateConfig({ editor: { tabSize } })}
                      >
                        {ptBR.tabSizes[tabSize]}
                      </button>
                    ))}
                  </div>
                </div>

                <SettingSwitch
                  id="editor-line-wrap"
                  checked={config.editor.lineWrap}
                  label={ptBR.settings.editor.lineWrapLabel}
                  hint={ptBR.settings.editor.lineWrapHint}
                  onCheckedChange={(lineWrap) => void updateConfig({ editor: { lineWrap } })}
                />

                <SettingSwitch
                  id="editor-line-numbers"
                  checked={config.editor.lineNumbers}
                  label={ptBR.settings.editor.lineNumbersLabel}
                  hint={ptBR.settings.editor.lineNumbersHint}
                  onCheckedChange={(lineNumbers) => void updateConfig({ editor: { lineNumbers } })}
                />

                <SettingSwitch
                  id="editor-vim-mode"
                  checked={config.editor.vimMode}
                  label={ptBR.settings.editor.vimModeLabel}
                  hint={ptBR.settings.editor.vimModeHint}
                  onCheckedChange={(vimMode) => void updateConfig({ editor: { vimMode } })}
                />

                <SettingSwitch
                  id="editor-spellcheck"
                  checked={config.editor.spellcheck}
                  label={ptBR.settings.editor.spellcheckLabel}
                  hint={ptBR.settings.editor.spellcheckHint}
                  onCheckedChange={(spellcheck) => void updateConfig({ editor: { spellcheck } })}
                />
              </Tabs.Content>

              <Tabs.Content
                value="files"
                className="tomo-settings-panel"
                data-testid="settings-panel-files"
              >
                <h2 className="tomo-settings-heading">{ptBR.settings.files.heading}</h2>

                <div className="tomo-setting-row tomo-setting-row--stacked">
                  <div className="tomo-setting-info">
                    <span className="tomo-setting-label">
                      {ptBR.settings.files.unresolvedLabel}
                    </span>
                    <span className="tomo-setting-hint">{ptBR.settings.files.unresolvedHint}</span>
                  </div>
                  <RadioGroup.Root
                    className="tomo-radio-group"
                    value={config.files.unresolvedLinkAction}
                    onValueChange={(value) =>
                      void updateConfig({
                        files: { unresolvedLinkAction: value as UnresolvedLinkAction },
                      })
                    }
                    aria-label={ptBR.settings.files.unresolvedLabel}
                  >
                    {UNRESOLVED_OPTIONS.map((opt) => (
                      <div key={opt} className="tomo-radio-row">
                        <RadioGroup.Item
                          value={opt}
                          id={`unresolved-${opt}`}
                          className="tomo-radio-item"
                        >
                          <RadioGroup.Indicator className="tomo-radio-indicator" />
                        </RadioGroup.Item>
                        <label
                          htmlFor={`unresolved-${opt}`}
                          className="tomo-setting-label"
                          style={{ fontWeight: 400 }}
                        >
                          {ptBR.unresolvedActions[opt]}
                        </label>
                      </div>
                    ))}
                  </RadioGroup.Root>
                </div>

                <SettingSwitch
                  id="files-restore-session"
                  checked={config.files.restoreSession}
                  label={ptBR.settings.files.restoreSessionLabel}
                  hint={ptBR.settings.files.restoreSessionHint}
                  onCheckedChange={(restoreSession) =>
                    void updateConfig({ files: { restoreSession } })
                  }
                />

                <SettingSwitch
                  id="files-confirm-delete"
                  checked={config.files.confirmDelete}
                  label={ptBR.settings.files.confirmDeleteLabel}
                  hint={ptBR.settings.files.confirmDeleteHint}
                  onCheckedChange={(confirmDelete) =>
                    void updateConfig({ files: { confirmDelete } })
                  }
                />

                <div
                  className="tomo-setting-row"
                  style={{ borderBlockEnd: showDefaultApps ? undefined : 0 }}
                >
                  <div className="tomo-setting-info">
                    <span className="tomo-setting-label">
                      {ptBR.settings.files.openDataDirButton}
                    </span>
                    <span className="tomo-setting-hint">{ptBR.settings.files.openDataDirHint}</span>
                  </div>
                  <button
                    type="button"
                    className="tomo-button"
                    onClick={() => void handleOpenDataDir()}
                  >
                    <FolderOpen size={14} aria-hidden="true" />
                    <span>{ptBR.settings.files.openDataDirButton}</span>
                  </button>
                </div>

                {showDefaultApps ? (
                  <div className="tomo-setting-row" style={{ borderBlockEnd: 0 }}>
                    <div className="tomo-setting-info">
                      <span className="tomo-setting-label">
                        {ptBR.settings.files.defaultAppsButton}
                      </span>
                      <span className="tomo-setting-hint">
                        {ptBR.settings.files.defaultAppsHint}
                      </span>
                    </div>
                    <button type="button" className="tomo-button">
                      {ptBR.settings.files.defaultAppsButton}
                    </button>
                  </div>
                ) : null}
              </Tabs.Content>

              <Tabs.Content
                value="shortcuts"
                className="tomo-settings-panel"
                data-testid="settings-panel-shortcuts"
              >
                <h2 className="tomo-settings-heading">{ptBR.settings.shortcuts.heading}</h2>
                <p className="tomo-setting-hint" style={{ margin: 0 }}>
                  {ptBR.settings.shortcuts.subtitle}
                </p>

                {ptBR.settings.shortcuts.groups.map((group) => (
                  <div key={group.id} className="tomo-table-wrap">
                    <table className="tomo-table">
                      <caption>{group.title}</caption>
                      <thead>
                        <tr>
                          <th scope="col" style={{ inlineSize: '42%' }}>
                            {ptBR.settings.shortcuts.keyColumn}
                          </th>
                          <th scope="col">{ptBR.settings.shortcuts.actionColumn}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {group.items.map((item) => (
                          <tr key={`${group.id}-${item.keys}`}>
                            <td>
                              <kbd className="tomo-kbd">{item.keys}</kbd>
                            </td>
                            <td>{item.action}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}
              </Tabs.Content>

              <Tabs.Content
                value="about"
                className="tomo-settings-panel"
                data-testid="settings-panel-about"
              >
                <h2 className="tomo-settings-heading">{ptBR.settings.about.heading}</h2>
                <p className="tomo-panel-empty-desc">{ptBR.app.provisionalNote}</p>

                <dl className="tomo-dl">
                  <div className="tomo-dl-row">
                    <dt>{ptBR.settings.about.version}</dt>
                    <dd className="tomo-mono">{build?.version ?? 'dev'}</dd>
                  </div>
                  <div className="tomo-dl-row">
                    <dt>{ptBR.settings.about.commit}</dt>
                    <dd className="tomo-mono">{build?.commit ?? '—'}</dd>
                  </div>
                  <div className="tomo-dl-row">
                    <dt>{ptBR.settings.about.buildDate}</dt>
                    <dd className="tomo-mono">{build?.buildDate ?? '—'}</dd>
                  </div>
                  <div className="tomo-dl-row">
                    <dt>{ptBR.settings.about.runtimeMode}</dt>
                    <dd>
                      {bootstrap?.runtime === 'desktop'
                        ? ptBR.settings.about.runtimeDesktop
                        : ptBR.settings.about.runtimeWeb}
                    </dd>
                  </div>
                  <div className="tomo-dl-row">
                    <dt>{ptBR.settings.about.platform}</dt>
                    <dd className="tomo-mono">{build?.platform ?? '—'}</dd>
                  </div>
                  <div className="tomo-dl-row">
                    <dt>{ptBR.settings.about.webview}</dt>
                    <dd className="tomo-mono">
                      {build?.webview ||
                        (typeof navigator !== 'undefined' ? navigator.userAgent : '—')}
                    </dd>
                  </div>
                  <div className="tomo-dl-row">
                    <dt>{ptBR.settings.about.license}</dt>
                    <dd>{build?.license ?? 'Indefinida (D-02)'}</dd>
                  </div>
                  <div className="tomo-dl-row">
                    <dt>{ptBR.settings.about.dataDir}</dt>
                    <dd className="tomo-mono">{dirs?.dataDir ?? '—'}</dd>
                  </div>
                  <div className="tomo-dl-row">
                    <dt>{ptBR.settings.about.logsDir}</dt>
                    <dd className="tomo-mono">{dirs?.logsDir ?? '—'}</dd>
                  </div>
                </dl>

                <div>
                  <button
                    type="button"
                    className="tomo-button"
                    onClick={() => void handleOpenLogsDir()}
                  >
                    <ScrollText size={14} aria-hidden="true" />
                    <span>{ptBR.settings.about.openLogsButton}</span>
                  </button>
                </div>

                <div>
                  <h3 className="tomo-setting-label" style={{ margin: '0 0 var(--tomo-space-2)' }}>
                    {ptBR.settings.about.licensesTitle}
                  </h3>
                  <pre className="tomo-licenses-box">{ptBR.settings.about.licensesText}</pre>
                </div>
              </Tabs.Content>
            </Tabs.Root>

            <div className="tomo-dialog-footer">
              <Dialog.Close asChild>
                <button
                  type="button"
                  className="tomo-button tomo-button--primary"
                  data-testid="settings-done-btn"
                >
                  {ptBR.settings.done}
                </button>
              </Dialog.Close>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <Dialog.Root open={resetConfirmOpen} onOpenChange={setResetConfirmOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="tomo-dialog-overlay" style={{ zIndex: 95 }} />
          <Dialog.Content
            className="tomo-dialog-content tomo-dialog-content--compact"
            style={{ zIndex: 96 }}
            data-testid="reset-confirm-dialog"
          >
            <Dialog.Title className="tomo-dialog-title">
              {ptBR.settings.resetConfirm.title}
            </Dialog.Title>
            <Dialog.Description className="tomo-dialog-desc">
              {ptBR.settings.resetConfirm.description}
            </Dialog.Description>
            <div className="tomo-dialog-footer tomo-dialog-footer--compact">
              <Dialog.Close asChild>
                <button type="button" className="tomo-button" data-testid="reset-cancel-btn">
                  {ptBR.settings.resetConfirm.cancel}
                </button>
              </Dialog.Close>
              <button
                type="button"
                className="tomo-button tomo-danger-btn"
                data-testid="reset-confirm-btn"
                onClick={() => void handleConfirmReset()}
              >
                {ptBR.settings.resetConfirm.confirm}
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
