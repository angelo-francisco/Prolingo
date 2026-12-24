import { PrologOwl } from '@/src/lib/prolog-owl';
import { APP_CONFIG } from '@/src/config/env';

export function LoadingScreen() {
  return (
    <div className="env-auth min-h-screen w-full flex flex-col items-center justify-center p-6 text-center gap-6 overflow-hidden">
      <div className="w-72 flex flex-col items-center">
        <PrologOwl
          state="walk"
          size={140}
          speed={1.35}
          message="A preparar tudo..."
          className="loading-owl-patrol"
        />
        <div
          aria-hidden="true"
          className="w-60 h-0.5 rounded-full bg-border-hairline -mt-1"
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
