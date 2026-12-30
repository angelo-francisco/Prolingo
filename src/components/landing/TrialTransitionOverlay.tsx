import { WhiteIrisOverlay } from '@/src/components/ui/WhiteIrisOverlay';

export const TRIAL_INTRO_GREETING = 'Estás pronto para a tua primeira lição no Prolingo?';

interface TrialTransitionOverlayProps {
  open: boolean;
  onComplete: () => void;
}

export function TrialTransitionOverlay({ open, onComplete }: TrialTransitionOverlayProps) {
  return (
    <WhiteIrisOverlay
      open={open}
      owlMessage={TRIAL_INTRO_GREETING}
      ariaLabel="A iniciar primeira lição no Prolingo"
      onComplete={onComplete}
    />
  );
}
