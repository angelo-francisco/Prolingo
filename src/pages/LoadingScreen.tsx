import { PrologOwl } from '@/src/lib/prolog-owl';
import { APP_CONFIG } from '@/src/config/env';

export function LoadingScreen() {
  return (
    <div className="env-auth min-h-screen w-full flex flex-col items-center justify-center p-6 text-center gap-6 overflow-hidden">
      <div className="flex flex-col items-center">
        <PrologOwl
          state="run"
          size={144}
          speed={1.25}
          message="A preparar tudo..."
        />
      </div>

      <div className="space-y-1.5">
        <h1 className="font-display text-4xl font-bold text-primary tracking-tight">
          {APP_CONFIG.appName}
        </h1>
        <p className="text-sm font-semibold text-muted">{APP_CONFIG.tagline}</p>
      </div>
    </div>
  );
}
