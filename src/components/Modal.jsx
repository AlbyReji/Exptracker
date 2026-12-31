import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

export default function Modal({
  isOpen,
  onClose,
  labelledBy,
  size = 'default', // 'default' | 'sm' | 'wide'
  busy = false,
  children,
}) {
  const cardRef = useRef(null);
  const previousFocusRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const busyRef = useRef(busy);

  useEffect(() => {
    onCloseRef.current = onClose;
    busyRef.current = busy;
  }, [onClose, busy]);

  useEffect(() => {
    if (!isOpen) return undefined;

    previousFocusRef.current = document.activeElement;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const appShell = document.querySelector('.app-layout');
    if (appShell) {
      appShell.setAttribute('aria-hidden', 'true');
      appShell.setAttribute('inert', '');
    }

    const card = cardRef.current;
    if (card) {
      const focusables = card.querySelectorAll(FOCUSABLE_SELECTOR);
      const target =
        Array.from(focusables).find(
          (el) => el.tagName !== 'BUTTON' || !el.classList.contains('btn-icon')
        ) ||
        focusables[0] ||
        card;
      target.focus();
    }

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (!busyRef.current && onCloseRef.current) {
          e.preventDefault();
          onCloseRef.current();
        }
        return;
      }

      if (e.key === 'Tab' && card) {
        const focusables = Array.from(card.querySelectorAll(FOCUSABLE_SELECTOR)).filter(
          (el) => el.offsetParent !== null || el === document.activeElement
        );
        if (focusables.length === 0) {
          e.preventDefault();
          card.focus();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];

        if (e.shiftKey) {
          if (document.activeElement === first || !card.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last || !card.contains(document.activeElement)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
      if (appShell) {
        appShell.removeAttribute('aria-hidden');
        appShell.removeAttribute('inert');
      }
      if (previousFocusRef.current && typeof previousFocusRef.current.focus === 'function') {
        previousFocusRef.current.focus();
      }
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const sizeClass =
    size === 'sm' ? 'modal-card-sm' : size === 'wide' ? 'modal-card-wide' : '';

  return createPortal(
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy && onClose) {
          onClose();
        }
      }}
    >
      <div className={`modal-card ${sizeClass}`} ref={cardRef} tabIndex={-1}>
        {children}
      </div>
    </div>,
    document.body
  );
}
