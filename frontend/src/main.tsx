import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles/tokens.css';
import './styles/themes/tomo.css';
import './styles/themes/fluent.css';
import './styles/themes/gtk.css';
import './styles/themes/qt.css';
import './styles/base.css';
import './styles/shell.css';
import './styles/overlays.css';
import './styles/tree.css';
import './styles/forced-colors.css';

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Elemento #root não encontrado.');
}

createRoot(rootEl).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
