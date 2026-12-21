'use client';

import { useEffect, useRef } from 'react';

interface ModalFrameProps {
  open: boolean;
  onClose: () => void;
  labelledBy: string;
  maxWidthClass?: string;
  children: React.ReactNode;
}

const openModalStack: symbol[] = [];

/**
 * Accessible modal shell providing:
 * - role="dialog", aria-modal="true", aria-labelledby
 * - LIFO Escape key dismissal (only the topmost open modal closes on Escape)
 * - Backdrop click dismissal
 * - Ref-counted body scroll lock across stacked modals
 */
export function ModalFrame({
  open,
  onClose,
  labelledBy,
  maxWidthClass = 'max-w-lg',
  children,
}: ModalFrameProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;

    const modalId = Symbol('modal');
    openModalStack.push(modalId);
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === 'Escape' &&
        openModalStack[openModalStack.length - 1] === modalId
      ) {
        e.preventDefault();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    // Move initial focus inside dialog if focus is outside
    const timer = setTimeout(() => {
      if (
        containerRef.current &&
        !containerRef.current.contains(document.activeElement)
      ) {
        containerRef.current.focus();
      }
    }, 0);

    return () => {
      clearTimeout(timer);
      const idx = openModalStack.lastIndexOf(modalId);
      if (idx >= 0) openModalStack.splice(idx, 1);
      if (openModalStack.length === 0) {
        document.body.style.overflow = '';
      }
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-sm animate-modal-backdrop sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        tabIndex={-1}
        className={`max-h-[90vh] w-full ${maxWidthClass} overflow-y-auto rounded-3xl surface-card p-5 shadow-2xl outline-none animate-modal-panel sm:p-6`}
      >
        {children}
      </div>
    </div>
  );
}
