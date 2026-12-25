import { useEffect } from 'react';
import { AppStatusShell } from './components/AppStatusShell';
import { useAppStore } from './stores/appStore';

export function App() {
  const phase = useAppStore((s) => s.phase);
  const connectionState = useAppStore((s) => s.connectionState);
  const bootstrap = useAppStore((s) => s.bootstrap);
  const errorMessage = useAppStore((s) => s.errorMessage);
  const style = useAppStore((s) => s.style);
  const colorScheme = useAppStore((s) => s.colorScheme);
  const isRefreshingTheme = useAppStore((s) => s.isRefreshingTheme);
  const startBootstrap = useAppStore((s) => s.startBootstrap);
  const refreshSystemTheme = useAppStore((s) => s.refreshSystemTheme);
  const toggleColorScheme = useAppStore((s) => s.toggleColorScheme);

  useEffect(() => {
    void startBootstrap();
  }, [startBootstrap]);

  return (
    <AppStatusShell
      phase={phase}
      connectionState={connectionState}
      bootstrap={bootstrap}
      errorMessage={errorMessage}
      style={style}
      colorScheme={colorScheme}
      isRefreshingTheme={isRefreshingTheme}
      onToggleColorScheme={toggleColorScheme}
      onRefreshTheme={() => {
        void refreshSystemTheme();
      }}
      onRetry={() => {
        void startBootstrap();
      }}
    />
  );
}
