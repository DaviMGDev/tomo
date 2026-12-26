import { Component, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { ptBR } from '../i18n/pt-BR';

interface ErrorBoundaryProps {
  children: ReactNode;
  label?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  private handleReset = (): void => {
    this.setState({ hasError: false });
  };

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }
    return (
      <div className="tomo-panel-empty" role="alert" aria-label={this.props.label}>
        <AlertTriangle className="tomo-alert-icon" size={18} aria-hidden="true" />
        <h2 className="tomo-panel-empty-title">{ptBR.errorBoundary.title}</h2>
        <p className="tomo-panel-empty-desc">{ptBR.errorBoundary.description}</p>
        <button type="button" className="tomo-button" onClick={this.handleReset}>
          <RotateCcw size={14} aria-hidden="true" />
          <span>{ptBR.errorBoundary.retry}</span>
        </button>
      </div>
    );
  }
}
