import { useEffect, useState } from 'react';
import { Package } from 'lucide-react';
import { sanitizeImageUrl } from '../lib/validation';

interface SafeImageProps {
  src?: string | null;
  alt: string;
  className?: string;
  fallbackText?: string;
  mode?: 'avatar' | 'product' | 'logo';
}

export function SafeImage({
  src,
  alt,
  className = 'w-10 h-10 rounded-lg object-cover',
  fallbackText,
  mode = 'product',
}: SafeImageProps) {
  const safe = sanitizeImageUrl(src);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [safe]);

  if (!safe || failed) {
    const initials = (fallbackText || alt || 'CP')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((s) => s[0]?.toUpperCase() || '')
      .join('');

    return (
      <div
        className={`${className} flex items-center justify-center shrink-0 select-none ${
          mode === 'avatar'
            ? 'bg-[#E9EFEA] text-[#0E4B3A] font-semibold text-xs border border-[#DCE4DE]'
            : mode === 'logo'
              ? 'bg-[#0E4B3A] text-[#F7F5EE] font-display font-semibold text-lg'
              : 'bg-[#F1F3F1] text-[#6B7A74] border border-[#E2E6E3]'
        }`}
        aria-label={alt}
      >
        {mode === 'product' ? <Package className="w-4 h-4" /> : initials || 'CP'}
      </div>
    );
  }

  return (
    <img
      src={safe}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${className} shrink-0`}
    />
  );
}
