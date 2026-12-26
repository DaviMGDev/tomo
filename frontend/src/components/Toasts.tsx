import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { ptBR } from '../i18n/pt-BR';
import { type ToastVariant, useToastsStore } from '../stores/toastsStore';

function ToastIcon({ variant }: { variant: ToastVariant }) {
  switch (variant) {
    case 'success':
      return <CheckCircle2 size={16} aria-hidden="true" style={{ color: 'var(--tomo-success)' }} />;
    case 'warning':
      return (
        <AlertTriangle size={16} aria-hidden="true" style={{ color: 'var(--tomo-warning)' }} />
      );
    case 'danger':
      return <XCircle size={16} aria-hidden="true" style={{ color: 'var(--tomo-danger)' }} />;
    default:
      return <Info size={16} aria-hidden="true" style={{ color: 'var(--tomo-accent)' }} />;
  }
}

export function Toasts() {
  const toasts = useToastsStore((s) => s.toasts);
  const dismissToast = useToastsStore((s) => s.dismissToast);

  return (
    <div className="tomo-toasts" data-testid="toasts-region">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role={toast.variant === 'danger' ? 'alert' : 'status'}
          aria-live={toast.variant === 'danger' ? 'assertive' : 'polite'}
          className={`tomo-toast tomo-toast--${toast.variant}`}
          data-testid={`toast-${toast.variant}`}
        >
          <div className="tomo-toast-body">
            <span style={{ flexShrink: 0, marginTop: '2px' }}>
              <ToastIcon variant={toast.variant} />
            </span>
            <div>
              <p className="tomo-toast-msg">{toast.message}</p>
              {toast.actionLabel && toast.onAction ? (
                <button
                  type="button"
                  className="tomo-status-btn"
                  style={{ marginTop: '4px', paddingInline: 0, color: 'var(--tomo-accent)' }}
                  onClick={() => {
                    toast.onAction?.();
                    dismissToast(toast.id);
                  }}
                >
                  {toast.actionLabel}
                </button>
              ) : null}
            </div>
          </div>
          <button
            type="button"
            className="tomo-icon-btn"
            aria-label={ptBR.toasts.dismiss}
            onClick={() => dismissToast(toast.id)}
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      ))}
    </div>
  );
}
