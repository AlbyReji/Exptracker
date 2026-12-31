import { AlertTriangle, X } from 'lucide-react';
import Modal from './Modal';

export default function ConfirmModal({
  isOpen,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
}) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onCancel}
      labelledBy="confirm-modal-title"
      size="sm"
      busy={busy}
    >
      <div className="modal-header">
        <div className="modal-title-group">
          <AlertTriangle size={20} className={danger ? 'text-danger' : 'text-amber'} />
          <h2 id="confirm-modal-title">{title}</h2>
        </div>
        <button type="button" className="btn-icon" onClick={onCancel} aria-label="Close" disabled={busy}>
          <X size={18} />
        </button>
      </div>

      <div className="modal-body">
        <p className="confirm-message">{message}</p>
        <div className="form-actions">
          <button type="button" className="btn-secondary" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={danger ? 'btn-danger' : 'btn-primary'}
            onClick={onConfirm}
            disabled={busy}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}
