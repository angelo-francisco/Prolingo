import { useCallback, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Code2, HelpCircle, Play, Volume2, VolumeX } from 'lucide-react';
import {
  PLAYGROUND_MOODS,
  PROLOG_SHOWCASE_ITEMS,
  PrologOwl,
  getNextMoodIndex,
  type PrologQueryDemo,
  type PrologShowcaseItem,
} from '@/src/lib/prolog-owl';
import { isSoundMuted, playSound, setSoundMuted } from '@/src/lib/soundEffects';
import { TrialTransitionOverlay } from '@/src/components/landing/TrialTransitionOverlay';
import { APP_CONFIG } from '@/src/config/env';
import { ROUTES } from '@/src/types/navigation';

function PrologShowcaseRow({
  item,
  reversed,
}: {
  item: PrologShowcaseItem;
  reversed: boolean;
}) {
  const [selectedQuery, setSelectedQuery] = useState<PrologQueryDemo | null>(null);

  const activeOwlState = selectedQuery ? selectedQuery.owlState : item.initialOwlState;
  const activeOwlMessage = selectedQuery ? selectedQuery.owlMessage : item.initialOwlMessage;

  const handleSelectQuery = (query: PrologQueryDemo) => {
    setSelectedQuery(query);
    playSound(query.sound);
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-8 md:gap-12 items-center">
      <div
        className={`md:col-span-7 flex flex-col gap-5 ${
          reversed ? 'md:order-2' : 'md:order-1'
        }`}
      >
        <div className="space-y-2 text-left">
          <h3 className="font-display text-2xl sm:text-3xl font-semibold text-ink text-balance">
            {item.title}
          </h3>
          <p className="text-base font-medium text-muted leading-relaxed max-w-lg">
            {item.caption}
          </p>
        </div>

        <div className="editor-dark rounded-3xl p-5 sm:p-6 flex flex-col gap-4">
          <pre className="font-code text-sm sm:text-[15px] leading-relaxed text-slate-100 overflow-x-auto">
            <code>
              {item.code.map((line, index) => (
                <span key={`${item.id}-line-${index}`} className="block min-h-[1.25rem]">
                  {line}
                </span>
              ))}
            </code>
          </pre>

          <div className="border-t border-slate-700/70 pt-4 flex flex-col gap-2.5">
            {item.queries.map((query) => {
              const isActive = selectedQuery?.id === query.id;
              return (
                <button
                  key={query.id}
                  type="button"
                  onClick={() => handleSelectQuery(query)}
                  className={`w-full rounded-2xl px-4 py-3 text-left flex items-center justify-between gap-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                    isActive
                      ? 'bg-slate-800 text-white ring-1 ring-primary/70'
                      : 'bg-slate-800/50 text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  <span className="font-code text-sm truncate flex items-center gap-2.5">
                    <Play className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
                    <span className="truncate">{query.query}</span>
                  </span>

                  {isActive && (
                    <span
                      className={`font-code text-xs sm:text-sm font-semibold shrink-0 whitespace-nowrap flex items-center gap-1.5 ${
                        query.isTrue ? 'text-emerald-400' : 'text-amber-300'
                      }`}
                    >
                      {query.isTrue ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                      ) : (
                        <HelpCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                      )}
                      {query.result}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div
        className={`md:col-span-5 flex flex-col items-center justify-center py-4 ${
          reversed ? 'md:order-1' : 'md:order-2'
        }`}
      >
        <PrologOwl
          state={activeOwlState}
          size={196}
          speed={activeOwlState === 'investigate' ? 0.95 : 1}
          message={activeOwlMessage}
          onClick={() => {
            const currentIdx = selectedQuery
              ? item.queries.findIndex((q) => q.id === selectedQuery.id)
              : -1;
            const nextQuery = item.queries[getNextMoodIndex(currentIdx, item.queries.length)];
            handleSelectQuery(nextQuery);
          }}
        />
      </div>
    </div>
  );
}

export function LandingPage() {
  const navigate = useNavigate();
  const [heroMoodIdx, setHeroMoodIdx] = useState<number | null>(null);
  const [playgroundIdx, setPlaygroundIdx] = useState(1);
  const [muted, setMuted] = useState<boolean>(() => isSoundMuted());
  const [trialLaunching, setTrialLaunching] = useState(false);

  const heroOwlState = heroMoodIdx === null ? 'wave' : PLAYGROUND_MOODS[heroMoodIdx].state;
  const heroOwlMessage =
    heroMoodIdx === null ? 'Olá! Pronto para Prolog?' : PLAYGROUND_MOODS[heroMoodIdx].message;
  const activeMood = PLAYGROUND_MOODS[playgroundIdx];

  const handleHeroOwlClick = () => {
    const nextIdx =
      heroMoodIdx === null ? 1 : getNextMoodIndex(heroMoodIdx, PLAYGROUND_MOODS.length);
    setHeroMoodIdx(nextIdx);
    playSound(PLAYGROUND_MOODS[nextIdx].sound);
  };

  const handleSelectMood = (index: number) => {
    setPlaygroundIdx(index);
    playSound(PLAYGROUND_MOODS[index].sound);
  };

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    setSoundMuted(next);
    if (!next) {
      playSound('owl_chirp');
    }
  };

  const handleStartTrial = () => {
    if (trialLaunching) return;
    playSound('pair_match');
    setTrialLaunching(true);
  };

  const handleTrialTransitionComplete = useCallback(() => {
    navigate(`${ROUTES.trial}?autostart=1`);
  }, [navigate]);

  return (
    <div className="min-h-screen bg-ground text-ink flex flex-col">
      <TrialTransitionOverlay
        open={trialLaunching}
        onComplete={handleTrialTransitionComplete}
      />

      {/* 3-Zone Top Bar */}
      <header className="w-full sticky top-0 z-30 bg-ground/90 backdrop-blur-md border-b border-border-hairline">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3 sm:gap-8">
          <Link
            to={ROUTES.home}
            className="font-display text-2xl font-bold text-primary tracking-tight whitespace-nowrap shrink-0"
          >
            {APP_CONFIG.appName}
          </Link>

          <nav
            aria-label="Navegação principal"
            className="hidden sm:flex items-center gap-7 text-sm font-bold text-muted"
          >
            <a
              href="#brincar"
              className="hover:text-ink transition-colors whitespace-nowrap shrink-0"
            >
              Brincar
            </a>
            <a
              href="#prolog"
              className="hover:text-ink transition-colors whitespace-nowrap shrink-0"
            >
              Prolog
            </a>
            <a
              href="#comecar"
              className="hover:text-ink transition-colors whitespace-nowrap shrink-0"
            >
              Começar
            </a>
            <Link
              to={ROUTES.editor}
              className="hover:text-primary transition-colors whitespace-nowrap shrink-0"
            >
              Editor
            </Link>
          </nav>

          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={handleStartTrial}
              className="border-2 border-primary/85 text-primary hover:bg-primary-soft font-display font-semibold text-sm px-4 sm:px-5 py-2 rounded-2xl whitespace-nowrap shrink-0 inline-flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
            >
              Testar
            </button>
            <Link
              to={ROUTES.login}
              className="btn-tactile-primary bg-primary hover:bg-primary-hover text-white font-display font-semibold text-sm px-4 sm:px-5 py-2.5 rounded-2xl whitespace-nowrap shrink-0 inline-flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
            >
              Entrar
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Section */}
        <section className="max-w-5xl mx-auto px-6 pt-16 pb-24 sm:pt-24 sm:pb-32">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-12 items-center">
            <div className="md:col-span-7 flex flex-col items-center md:items-start text-center md:text-left gap-6">
              <h1 className="font-display text-[clamp(2.5rem,5vw,4rem)] leading-[1.08] font-bold text-ink tracking-tight text-balance">
                Aprende Prolog a brincar.
              </h1>
              <p className="text-lg font-medium text-muted leading-relaxed max-w-md text-pretty">
                Factos, regras e unificação em lições curtas ao lado do Inspector Coruja.
              </p>
              <div className="flex flex-wrap items-center justify-center md:justify-start gap-3">
                <Link
                  to={ROUTES.login}
                  className="btn-tactile-primary bg-primary hover:bg-primary-hover text-white font-display font-semibold text-base px-8 py-4 rounded-2xl whitespace-nowrap shrink-0 inline-flex items-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                >
                  Começar agora
                  <ArrowRight className="w-5 h-5 shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  to={ROUTES.editor}
                  className="border-2 border-border-hairline hover:border-primary/50 bg-surface text-ink hover:text-primary font-display font-semibold text-base px-6 py-4 rounded-2xl whitespace-nowrap shrink-0 inline-flex items-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                >
                  <Code2 className="w-5 h-5 shrink-0" aria-hidden="true" />
                  Abrir editor
                </Link>
              </div>
            </div>

            <div className="md:col-span-5 flex flex-col items-center justify-center">
              <PrologOwl
                state={heroOwlState}
                size={220}
                speed={heroOwlState === 'walk' ? 1.15 : 0.95}
                message={heroOwlMessage}
                onClick={handleHeroOwlClick}
              />
            </div>
          </div>
        </section>

        {/* Interactive Owl Playground */}
        <section id="brincar" className="scroll-mt-20 max-w-5xl mx-auto px-6 py-16 sm:py-24">
          <div className="text-center space-y-2 mb-10">
            <h2 className="font-display text-3xl sm:text-4xl font-bold text-ink tracking-tight text-balance">
              Brinca com o Inspector Coruja
            </h2>
            <p className="text-base font-medium text-muted">
              Escolhe uma reação para ver a animação e ouvir o som.
            </p>
          </div>

          <div className="bg-surface rounded-3xl shadow-soft p-8 sm:p-12 flex flex-col items-center gap-8">
            <div className="w-full flex items-center justify-end">
              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={muted ? 'Ativar som' : 'Silenciar som'}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold text-muted hover:text-ink hover:bg-surface-subtle transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                {muted ? (
                  <VolumeX className="w-4 h-4 shrink-0" aria-hidden="true" />
                ) : (
                  <Volume2 className="w-4 h-4 shrink-0 text-primary" aria-hidden="true" />
                )}
                <span>{muted ? 'Som desligado' : 'Som ligado'}</span>
              </button>
            </div>

            <div className="min-h-[260px] flex items-end justify-center">
              <PrologOwl
                state={activeMood.state}
                size={196}
                speed={activeMood.state === 'walk' || activeMood.state === 'run' ? 1.15 : 1}
                message={activeMood.message}
                onClick={() =>
                  handleSelectMood(getNextMoodIndex(playgroundIdx, PLAYGROUND_MOODS.length))
                }
              />
            </div>

            <div
              role="group"
              aria-label="Reações do Inspector Coruja"
              className="flex flex-wrap items-center justify-center gap-2.5 max-w-4xl"
            >
              {PLAYGROUND_MOODS.map((mood, index) => {
                const isSelected = index === playgroundIdx;
                return (
                  <button
                    key={mood.id}
                    type="button"
                    onClick={() => handleSelectMood(index)}
                    aria-pressed={isSelected}
                    className={`px-4 py-2.5 rounded-2xl text-sm font-bold whitespace-nowrap shrink-0 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${
                      isSelected
                        ? 'bg-primary text-white shadow-soft'
                        : 'bg-surface-subtle text-ink hover:bg-primary-soft hover:text-primary-soft-ink'
                    }`}
                  >
                    {mood.label}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Prolog Snippets with Inspector Owl */}
        <section id="prolog" className="scroll-mt-20 max-w-5xl mx-auto px-6 py-16 sm:py-24">
          <div className="text-center space-y-2 mb-16">
            <h2 className="font-display text-3xl sm:text-4xl font-bold text-ink tracking-tight text-balance">
              Da dúvida à solução em Prolog
            </h2>
            <p className="text-base font-medium text-muted">
              Experimenta cada consulta e vê como o Inspector reage.
            </p>
          </div>

          <div className="space-y-20 sm:space-y-24">
            {PROLOG_SHOWCASE_ITEMS.map((item, index) => (
              <PrologShowcaseRow key={item.id} item={item} reversed={index % 2 === 1} />
            ))}
          </div>
        </section>

        {/* Final Call to Action */}
        <section id="comecar" className="scroll-mt-20 max-w-3xl mx-auto px-6 pt-16 pb-24 text-center">
          <div className="flex flex-col items-center gap-6">
            <PrologOwl state="walk" size={140} speed={1.1} message="Vamos lá!" />
            <h2 className="font-display text-3xl sm:text-5xl font-bold text-ink tracking-tight text-balance">
              Venha aprender Prolog com o Prolingo
            </h2>
            <Link
              to={ROUTES.login}
              className="btn-tactile-primary bg-primary hover:bg-primary-hover text-white font-display font-semibold text-base px-8 py-4 rounded-2xl whitespace-nowrap shrink-0 inline-flex items-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
            >
              Começar com o Prolingo
              <ArrowRight className="w-5 h-5 shrink-0" aria-hidden="true" />
            </Link>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-border-hairline py-8 px-6 text-center text-xs font-semibold text-muted/85">
        Prolingo by{' '}
        <a
          href="https://github.com/angelo-francisco"
          target="_blank"
          rel="noopener noreferrer"
          className="font-bold text-ink underline decoration-primary/40 underline-offset-2 hover:text-primary transition-colors"
        >
          Ângelo Francisco
        </a>
        . &copy; 2026
      </footer>
    </div>
  );
}
