interface ProgressBarProps {
  value: number;
  max: number;
  tone?: 'primary' | 'success' | 'warning';
  height?: 'thin' | 'md';
  ariaLabel: string;
  /** Enable smooth progress fill transition. Defaults to true. */
  animated?: boolean;
}

const TONE_CLASSES = {
  primary: 'bg-primary',
  success: 'bg-success',
  warning: 'bg-amber-500',
};

export function ProgressBar({
  value,
  max,
  tone = 'primary',
  height = 'thin',
  ariaLabel,
  animated = true,
}: ProgressBarProps) {
  const safeMax = max <= 0 ? 1 : max;
  const pct = Math.max(0, Math.min(100, Math.round((value / safeMax) * 100)));

  return (
    <div
      role="progressbar"
      aria-label={ariaLabel}
      aria-valuenow={Math.min(value, safeMax)}
      aria-valuemin={0}
      aria-valuemax={safeMax}
      className={`w-full rounded-full bg-surface-subtle overflow-hidden ${height === 'thin' ? 'h-1.5' : 'h-2.5'}`}
    >
      <div
        className={`h-full rounded-full origin-left ${animated ? 'transition-transform duration-300 ease-out' : ''} ${TONE_CLASSES[tone]}`}
        style={{ transform: `scaleX(${pct / 100})` }}
      />
    </div>
  );
}
