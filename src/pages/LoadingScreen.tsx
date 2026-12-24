import { OwlMascot } from '@/src/components/ui/OwlMascot';
import { APP_CONFIG } from '@/src/config/env';

export function LoadingScreen() {
  return (
    <div className="env-auth min-h-screen w-full flex flex-col items-center justify-center p-6 text-center gap-6">
      <div className="w-28 h-28 rounded-full bg-surface-butter p-2 shadow-float animate-float-slow flex items-center justify-center">
        <OwlMascot size="xl" className="w-full h-full" />
      </div>
      <div className="space-y-2">
        <h1 className="font-display text-4xl font-bold text-primary tracking-tight">
          {APP_CONFIG.appName}
        </h1>
        <p className="text-sm font-semibold text-muted">{APP_CONFIG.tagline}</p>
      </div>
      <div className="w-40 h-1.5 rounded-full bg-surface-subtle overflow-hidden">
        <div className="h-full w-1/2 bg-primary rounded-full animate-pulse" />
      </div>
    </div>
  );
}
