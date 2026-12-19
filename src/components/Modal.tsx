import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  variant?: 'modal' | 'drawer';
  children: React.ReactNode;
}

const SIZE_CLASSES: Record<NonNullable<ModalProps['size']>, string> = {
  sm: 'max-w-md',
  md: 'max-w-xl',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
};

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  size = 'md',
  variant = 'modal',
  children,
}: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  if (variant === 'drawer') {
    return (
      <div
        className="fixed inset-0 z-50 flex justify-end bg-[#14201C]/40 backdrop-blur-[2px]"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={onClose}
      >
        <div
          className={`relative w-full ${SIZE_CLASSES[size]} bg-white h-full border-l border-[#E2E6E3] flex flex-col shadow-xl`}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="no-print flex items-start justify-between gap-4 px-6 py-5 border-b border-[#E2E6E3] shrink-0">
            <div className="min-w-0">
              <h2 className="font-display text-2xl font-semibold text-[#14201C] truncate">
                {title}
              </h2>
              {subtitle && <p className="text-xs text-[#52615B] mt-0.5 truncate">{subtitle}</p>}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-[#52615B] hover:bg-[#F1F3F1] hover:text-[#14201C] transition-colors cursor-pointer shrink-0"
              aria-label="Close panel"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#14201C]/45 backdrop-blur-[2px] p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        className={`relative w-full ${SIZE_CLASSES[size]} bg-white border border-[#E2E6E3] rounded-xl max-h-[92vh] flex flex-col shadow-xl my-auto`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="no-print flex items-start justify-between gap-4 px-6 py-4 border-b border-[#E2E6E3] shrink-0">
          <div className="min-w-0">
            <h2 className="font-display text-2xl font-semibold text-[#14201C] leading-tight">
              {title}
            </h2>
            {subtitle && <p className="text-xs text-[#52615B] mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-[#52615B] hover:bg-[#F1F3F1] hover:text-[#14201C] transition-colors cursor-pointer shrink-0"
            aria-label="Close dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
      </div>
    </div>
  );
}
