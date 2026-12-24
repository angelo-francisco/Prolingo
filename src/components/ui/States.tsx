import { AlertCircle, RefreshCw } from 'lucide-react';
import { PrologOwl } from '@/src/lib/prolog-owl';
import { OwlMascot } from './OwlMascot';
import { Button } from './Button';

export function LoadingState({ message = 'A carregar...' }: { message?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-20 px-6 text-center gap-5 overflow-hidden">
      <div className="w-64 flex flex-col items-center">
        <PrologOwl
          state="walk"
          size={112}
          speed={1.3}
          message=""
          showShadow={true}
          className="loading-owl-patrol"
        />
        <div aria-hidden="true" className="w-52 h-0.5 rounded-full bg-border-hairline -mt-1" />
      </div>
      <p className="text-sm font-semibold text-muted">{message}</p>
    </div>
  );
}

export function ErrorState({
  title = 'Algo correu mal',
  message = 'Não foi possível carregar os dados neste momento.',
  onRetry,
}: {
  title?: string;
  message?: string;
  onRetry?: () => void;
}) {
  return (
    <div className="bg-surface rounded-3xl shadow-soft p-8 flex flex-col items-center text-center gap-4 max-w-md mx-auto">
      <div className="w-12 h-12 rounded-full bg-error-soft text-error flex items-center justify-center">
        <AlertCircle className="w-6 h-6" />
      </div>
      <div className="space-y-1">
        <h3 className="font-display text-xl font-semibold text-ink">{title}</h3>
        <p className="text-sm text-muted">{message}</p>
      </div>
      {onRetry && (
        <Button variant="primary" size="sm" onClick={onRetry}>
          <RefreshCw className="w-4 h-4" />
          Tentar novamente
        </Button>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  message,
  actionLabel,
  onAction,
}: {
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="bg-surface rounded-3xl shadow-soft p-8 flex flex-col items-center text-center gap-4">
      <OwlMascot size="lg" className="shadow-soft" />
      <div className="space-y-1 max-w-sm">
        <h3 className="font-display text-xl font-semibold text-ink">{title}</h3>
        <p className="text-sm text-muted">{message}</p>
      </div>
      {actionLabel && onAction && (
        <Button variant="primary" size="md" onClick={onAction}>
          {actionLabel}
        </Button>
      )}
    </div>
  );
}
