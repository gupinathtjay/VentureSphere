import { useEffect, useState } from 'react';
import { Briefcase, Package } from 'lucide-react';
import { sanitizeExternalUrl } from '../lib/validation.ts';

interface ResilientImageProps {
  src?: string | null;
  alt: string;
  className?: string;
  fallbackKind?: 'product' | 'startup' | 'avatar';
  label?: string;
  eager?: boolean;
}

export function ResilientImage({
  src,
  alt,
  className = 'w-full h-full object-cover',
  fallbackKind = 'product',
  label,
  eager = false,
}: ResilientImageProps) {
  const [failed, setFailed] = useState(false);
  const safeSrc = sanitizeExternalUrl(src);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!safeSrc || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#111827] via-[#151D2E] to-[#1b2438] text-[#94A3B8] select-none p-4 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        {fallbackKind === 'startup' ? (
          <Briefcase className="w-7 h-7 text-[#6654F1]/80 mb-2" />
        ) : (
          <Package className="w-7 h-7 text-[#3478F6]/80 mb-2" />
        )}
        <span className="text-xs font-medium text-[#94A3B8] line-clamp-2 max-w-[180px]">
          {label || alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={safeSrc}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
