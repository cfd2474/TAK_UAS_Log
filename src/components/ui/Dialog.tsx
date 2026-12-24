import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface DialogProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** Tailwind max-width class. */
  width?: string;
}

/** A small window over the whole app, including other windows. */
export function Dialog({ title, onClose, children, width = 'max-w-sm' }: DialogProps) {
  return createPortal(
    <div
      className="fixed inset-0 z-[10000] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm mobile-safe-container"
      onClick={(e) => { e.stopPropagation(); onClose(); }}
      onKeyDown={(e) => {
        // Keep keys away from the flight list and any window underneath.
        e.stopPropagation();
        if (e.key === 'Escape') onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className={`w-full ${width} max-h-full flex flex-col bg-drone-secondary border border-gray-700 rounded-xl shadow-2xl p-4 gap-3`}
      >
        <h2 className="text-base font-semibold text-white">{title}</h2>
        {children}
      </div>
    </div>,
    document.body,
  );
}
