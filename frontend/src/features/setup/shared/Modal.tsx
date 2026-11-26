import { useEffect, type CSSProperties, type ReactNode } from 'react';

// A general sheet for service forms. Esc or the backdrop closes it; the body
// never unmounts while open, so typing is never interrupted by a re-render.
// `icon`, `subtitle` and `style` let the service sheet carry its own brand
// colour without every caller re-implementing the header.
export function Modal({ open, title, subtitle, icon, onClose, children, style }: {
  open: boolean;
  title: string;
  subtitle?: string;
  icon?: string;
  onClose: () => void;
  children: ReactNode;
  style?: CSSProperties;
}) {
  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="app-modal" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className="app-modal-box service-modal-box" style={style} onClick={(event) => event.stopPropagation()}>
        <div className="service-modal-head">
          {icon && <span className="service-modal-logo"><img src={icon} alt="" /></span>}
          <div className="service-modal-titles">
            <h3>{title}</h3>
            {subtitle && <p>{subtitle}</p>}
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}

// Inline confirm modal (the old showConfirmModal pattern): never a browser
// confirm(). Escape cancels.
export function ConfirmModal({ open, title, body, confirmLabel, cancelLabel, danger, onConfirm, onCancel }: {
  open: boolean;
  title: string;
  body: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onCancel();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onCancel]);

  if (!open) return null;
  return (
    <div className="app-modal" role="dialog" aria-modal="true" aria-label={title}>
      <div className="app-modal-box">
        <h3>{title}</h3>
        <p>{body}</p>
        <div className="app-modal-actions">
          <button type="button" className="setup-secondary" onClick={onCancel}>
            {cancelLabel ?? 'Cancel'}
          </button>
          <button type="button" className={danger ? 'btn-danger' : 'setup-primary'} onClick={onConfirm}>
            {confirmLabel ?? 'Confirm'}
          </button>
        </div>
      </div>
    </div>
  );
}
