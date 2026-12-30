import type { HTMLAttributes, ReactNode } from 'react';
import {
  getExitDurationMs,
  getMotionClass,
  useAnimatedPresence,
  type MotionPreset,
} from '@/src/lib/motion';

export interface AnimatedPresenceProps extends HTMLAttributes<HTMLDivElement> {
  open: boolean;
  preset?: MotionPreset;
  /** Enable enter/exit animation. Defaults to true. */
  animated?: boolean;
  children: ReactNode;
}

/**
 * Reusable wrapper that plays smooth GPU-accelerated enter and exit animations
 * before unmounting. Set `animated={false}` for instant show/hide.
 */
export function AnimatedPresence({
  open,
  preset = 'pop',
  animated = true,
  className = '',
  children,
  ...props
}: AnimatedPresenceProps) {
  const exitMs = getExitDurationMs(preset, animated);
  const { shouldRender, state } = useAnimatedPresence(open, exitMs, animated);

  if (!shouldRender || state === 'closed') return null;

  const motionClass = getMotionClass(preset, state, animated);
  return (
    <div className={`${motionClass} ${className}`.trim()} {...props}>
      {children}
    </div>
  );
}

export interface DropdownPanelProps extends HTMLAttributes<HTMLDivElement> {
  open: boolean;
  placement?: 'top' | 'bottom';
  /** Enable enter/exit animation. Defaults to true. */
  animated?: boolean;
  children: ReactNode;
}

/**
 * Ready-made animated dropdown container anchored above (`placement="top"`) or
 * below (`placement="bottom"`) its trigger.
 */
export function DropdownPanel({
  open,
  placement = 'bottom',
  animated = true,
  className = '',
  role = 'menu',
  children,
  ...props
}: DropdownPanelProps) {
  const preset: MotionPreset = placement === 'top' ? 'dropdown-up' : 'dropdown-down';
  const positionClass =
    placement === 'top' ? 'bottom-full mb-2' : 'top-full mt-2';

  return (
    <AnimatedPresence
      open={open}
      preset={preset}
      animated={animated}
      role={role}
      className={`absolute ${positionClass} z-50 bg-surface rounded-2xl shadow-float border border-border-hairline p-1.5 flex flex-col gap-0.5 ${className}`.trim()}
      {...props}
    >
      {children}
    </AnimatedPresence>
  );
}

export interface AnimatedCardProps extends HTMLAttributes<HTMLDivElement> {
  /** Enable entrance and interactive hover lift animation. Defaults to true. */
  animated?: boolean;
  interactive?: boolean;
  delayMs?: number;
  children: ReactNode;
}

export function AnimatedCard({
  animated = true,
  interactive = false,
  delayMs = 0,
  className = '',
  style,
  children,
  ...props
}: AnimatedCardProps) {
  const motionClass = animated
    ? `animate-fade-up ${interactive ? 'card-interactive' : ''}`.trim()
    : '';
  const mergedStyle =
    animated && delayMs > 0 ? { ...style, animationDelay: `${delayMs}ms` } : style;

  return (
    <div
      className={`bg-surface rounded-3xl shadow-soft ${motionClass} ${className}`.trim()}
      style={mergedStyle}
      {...props}
    >
      {children}
    </div>
  );
}

export interface AnimatedSectionProps extends HTMLAttributes<HTMLElement> {
  /** Enable subtle entrance animation. Defaults to true. */
  animated?: boolean;
  delayMs?: number;
  children: ReactNode;
}

export function AnimatedSection({
  animated = true,
  delayMs = 0,
  className = '',
  style,
  children,
  ...props
}: AnimatedSectionProps) {
  const motionClass = animated ? 'animate-fade-up' : '';
  const mergedStyle =
    animated && delayMs > 0 ? { ...style, animationDelay: `${delayMs}ms` } : style;

  return (
    <section
      className={`${motionClass} ${className}`.trim()}
      style={mergedStyle}
      {...props}
    >
      {children}
    </section>
  );
}
