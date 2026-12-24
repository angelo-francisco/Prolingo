import { useState } from 'react';
import { AVATAR_ASSETS } from '@/src/theme/tokens';

interface OwlMascotProps {
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  alt?: string;
}

const SIZE_CLASSES: Record<NonNullable<OwlMascotProps['size']>, string> = {
  xs: 'w-6 h-6',
  sm: 'w-9 h-9',
  md: 'w-12 h-12',
  lg: 'w-20 h-20',
  xl: 'w-28 h-28',
};

export function OwlMascot({
  size = 'md',
  className = '',
  alt = 'Coruja Prolingo',
}: OwlMascotProps) {
  const [failed, setFailed] = useState(false);

  return (
    <div
      className={`${SIZE_CLASSES[size]} rounded-full bg-surface-butter overflow-hidden shrink-0 flex items-center justify-center ${className}`}
    >
      {failed ? (
        <svg
          viewBox="0 0 64 64"
          className="w-full h-full p-1"
          aria-label={alt}
          role="img"
        >
          <circle cx="32" cy="34" r="22" fill="#E85B20" />
          <ellipse cx="32" cy="40" rx="14" ry="12" fill="#FFFFFF" />
          <circle cx="24" cy="27" r="7" fill="#FFFFFF" />
          <circle cx="40" cy="27" r="7" fill="#FFFFFF" />
          <circle cx="24" cy="27" r="3" fill="#171923" />
          <circle cx="40" cy="27" r="3" fill="#171923" />
          <polygon points="29,33 35,33 32,39" fill="#F59E0B" />
        </svg>
      ) : (
        <img
          src={AVATAR_ASSETS.owl}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover"
        />
      )}
    </div>
  );
}
