const MS_PER_DAY = 24 * 60 * 60 * 1000;

function parseCalendarUtcDay(value: string): number | null {
  if (!value) return null;
  const trimmed = value.trim();
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (dateOnly) {
    const year = Number(dateOnly[1]);
    const month = Number(dateOnly[2]) - 1;
    const day = Number(dateOnly[3]);
    return Date.UTC(year, month, day);
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate());
}

/**
 * Formats a member join date into natural Portuguese relative text
 * (e.g., "Membro desde hoje", "Membro há 2 semanas", "Membro há 1 ano").
 */
export function formatMemberSince(joinedAt: string, now: Date = new Date()): string {
  const joinedUtc = parseCalendarUtcDay(joinedAt);
  if (joinedUtc === null) return 'Membro recente';

  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const diffDays = Math.max(0, Math.floor((todayUtc - joinedUtc) / MS_PER_DAY));

  if (diffDays === 0) return 'Membro desde hoje';
  if (diffDays === 1) return 'Membro desde ontem';
  if (diffDays < 7) return `Membro há ${diffDays} dias`;

  const weeks = Math.floor(diffDays / 7);
  if (diffDays < 30) {
    return weeks === 1 ? 'Membro há 1 semana' : `Membro há ${weeks} semanas`;
  }

  const months = Math.floor(diffDays / 30);
  if (diffDays < 365) {
    return months === 1 ? 'Membro há 1 mês' : `Membro há ${months} meses`;
  }

  const years = Math.floor(diffDays / 365);
  return years === 1 ? 'Membro há 1 ano' : `Membro há ${years} anos`;
}
