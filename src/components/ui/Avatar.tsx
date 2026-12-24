import { useEffect, useState } from 'react';
import { AVATAR_ASSETS } from '@/src/theme/tokens';
import type { AvatarKey } from '@/src/types/domain';

interface AvatarProps {
  avatarKey: AvatarKey;
  photoURL?: string;
  name: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  sm: 'w-8 h-8 text-xs',
  md: 'w-10 h-10 text-sm',
  lg: 'w-12 h-12 text-base',
  xl: 'w-24 h-24 text-2xl',
};

function toSafeHttpsPhotoUrl(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > 600) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' ? trimmed : null;
  } catch {
    return null;
  }
}

export function Avatar({ avatarKey, photoURL, name, size = 'md', className = '' }: AvatarProps) {
  const [failed, setFailed] = useState(false);

  const safeExternalUrl = toSafeHttpsPhotoUrl(photoURL);
  const src =
    avatarKey === 'google' && safeExternalUrl
      ? safeExternalUrl
      : AVATAR_ASSETS[avatarKey === 'google' ? 'owl' : avatarKey] ?? AVATAR_ASSETS.lucas;

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const initials = name
    .replace('@', '')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <div
      className={`${SIZE_CLASSES[size]} rounded-full bg-primary-soft text-primary-soft-ink font-display font-bold overflow-hidden shrink-0 flex items-center justify-center ${className}`}
    >
      {failed ? (
        <span aria-hidden="true">{initials || 'P'}</span>
      ) : (
        <img
          src={src}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover"
        />
      )}
    </div>
  );
}
