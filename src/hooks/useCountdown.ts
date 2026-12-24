import { useEffect, useState } from 'react';

function formatParts(msRemaining: number) {
  const safeMs = Math.max(0, msRemaining);
  const totalSeconds = Math.floor(safeMs / 1000);
  const days = Math.floor(totalSeconds / 86_400);
  const hours = Math.floor((totalSeconds % 86_400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const pad = (n: number) => String(n).padStart(2, '0');

  if (days > 0) {
    return `${days}d ${hours}h ${pad(minutes)}m`;
  }
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

export function useCountdown(targetIso: string | undefined): string {
  const [label, setLabel] = useState(() => {
    if (!targetIso) return '00:00:00';
    return formatParts(Date.parse(targetIso) - Date.now());
  });

  useEffect(() => {
    if (!targetIso) return;
    const update = () => {
      setLabel(formatParts(Date.parse(targetIso) - Date.now()));
    };
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, [targetIso]);

  return label;
}
