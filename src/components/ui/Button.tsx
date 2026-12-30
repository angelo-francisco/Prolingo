import type { ButtonHTMLAttributes, ReactNode } from 'react';

type ButtonVariant = 'primary' | 'dark' | 'surface' | 'soft' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  /** Enable tactile hover/press transitions. Defaults to true. */
  animated?: boolean;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: 'bg-primary text-white btn-tactile-primary hover:bg-primary-hover',
  dark: 'bg-ink text-white btn-tactile-dark',
  surface: 'bg-surface text-ink btn-tactile-surface',
  soft: 'bg-primary-soft text-primary-soft-ink hover:opacity-90 transition-opacity',
  ghost: 'bg-transparent text-muted hover:text-ink hover:bg-surface-subtle transition-colors',
  danger: 'bg-error-soft text-error hover:opacity-90 transition-opacity',
};

const STATIC_VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: 'bg-primary text-white hover:bg-primary-hover',
  dark: 'bg-ink text-white',
  surface: 'bg-surface text-ink shadow-soft',
  soft: 'bg-primary-soft text-primary-soft-ink hover:opacity-90',
  ghost: 'bg-transparent text-muted hover:text-ink hover:bg-surface-subtle',
  danger: 'bg-error-soft text-error hover:opacity-90',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'px-3.5 py-2 text-xs',
  md: 'px-5 py-2.5 text-sm',
  lg: 'px-6 py-3.5 text-sm',
};

export function Button({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  animated = true,
  className = '',
  type = 'button',
  children,
  ...props
}: ButtonProps) {
  const variantClass = animated ? VARIANT_CLASSES[variant] : STATIC_VARIANT_CLASSES[variant];
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-2 rounded-full font-bold whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-ground disabled:opacity-50 ${variantClass} ${SIZE_CLASSES[size]} ${fullWidth ? 'w-full' : ''} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
