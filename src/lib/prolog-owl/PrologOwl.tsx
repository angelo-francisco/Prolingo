import { memo, useEffect, useMemo, useRef } from 'react';
import { DEFAULT_OWL_MESSAGES, OWL_STATE_LABELS, type OwlState } from './owlState';

export type { OwlState };

export interface PrologOwlProps {
  /** Estado/animação atual da coruja */
  state?: OwlState;
  /** Tamanho em pixels ou string CSS (ex: 220, "100%") */
  size?: number | string;
  /** Velocidade da animação (1 = normal, 0.5 = lenta, 1.5 = rápida) */
  speed?: number;
  /** Texto opcional no balão de fala (use "" para esconder) */
  message?: string;
  /** Mostrar ou esconder a sombra no chão */
  showShadow?: boolean;
  /** Classe CSS adicional */
  className?: string;
  /** Etiqueta acessível opcional */
  label?: string;
  /** Evento de clique opcional */
  onClick?: () => void;
}

function PrologOwlBase({
  state = 'idle',
  size = 240,
  speed = 1,
  message,
  showShadow = true,
  className = '',
  label,
  onClick,
}: PrologOwlProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const displayMessage = message !== undefined ? message : DEFAULT_OWL_MESSAGES[state];
  const duration = useMemo(() => `${(1 / Math.max(speed, 0.2)).toFixed(2)}s`, [speed]);

  useEffect(() => {
    wrapperRef.current?.style.setProperty('--owl-dur', duration);
  }, [duration]);

  const isClosedEyes = state === 'sleep' || state === 'happy' || state === 'celebrate';
  const isSad = state === 'sad' || state === 'comfort';
  const isSurprised = state === 'surprised';
  const hasIndependentFeet = state === 'walk' || state === 'run';

  const ariaLabel = label ?? OWL_STATE_LABELS[state];

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!onClick) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onClick();
    }
  };

  return (
    <div
      ref={wrapperRef}
      className={`prolog-owl-wrapper state-${state} inline-flex flex-col items-center select-none ${
        onClick ? 'cursor-pointer' : 'cursor-default'
      } ${className}`}
      onClick={onClick}
      onKeyDown={onClick ? handleKeyDown : undefined}
      role={onClick ? 'button' : 'img'}
      tabIndex={onClick ? 0 : undefined}
      aria-label={ariaLabel}
    >
      {displayMessage && <div className="owl-bubble">{displayMessage}</div>}

      <svg
        width={size}
        height={size}
        viewBox="0 0 200 210"
        xmlns="http://www.w3.org/2000/svg"
        className="overflow-visible"
      >
        {state === 'run' && (
          <g className="owl-run-track" aria-hidden="true">
            <line
              className="owl-run-streak owl-run-streak-a"
              x1="64"
              y1="194"
              x2="48"
              y2="206"
              stroke="#2b3a4a"
              strokeWidth="2.75"
              strokeLinecap="round"
            />
            <line
              className="owl-run-streak owl-run-streak-a"
              x1="136"
              y1="194"
              x2="152"
              y2="206"
              stroke="#2b3a4a"
              strokeWidth="2.75"
              strokeLinecap="round"
            />
            <line
              className="owl-run-streak owl-run-streak-b"
              x1="74"
              y1="195"
              x2="62"
              y2="205"
              stroke="#e85b20"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <line
              className="owl-run-streak owl-run-streak-b"
              x1="126"
              y1="195"
              x2="138"
              y2="205"
              stroke="#e85b20"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          </g>
        )}

        {state === 'fly' && (
          <g className="owl-fly-track" aria-hidden="true">
            <line
              className="owl-fly-streak owl-fly-streak-a"
              x1="60"
              y1="152"
              x2="18"
              y2="194"
              stroke="#e85b20"
              strokeWidth="3"
              strokeLinecap="round"
            />
            <line
              className="owl-fly-streak owl-fly-streak-b"
              x1="44"
              y1="126"
              x2="8"
              y2="162"
              stroke="#2b3a4a"
              strokeWidth="2.75"
              strokeLinecap="round"
            />
            <line
              className="owl-fly-streak owl-fly-streak-c"
              x1="88"
              y1="172"
              x2="50"
              y2="208"
              stroke="#e85b20"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <line
              className="owl-fly-streak owl-fly-streak-b"
              x1="74"
              y1="184"
              x2="44"
              y2="212"
              stroke="#2b3a4a"
              strokeWidth="2.25"
              strokeLinecap="round"
            />
          </g>
        )}

        {showShadow && (
          <ellipse
            className="owl-shadow"
            cx={state === 'fly' ? 84 : 100}
            cy={state === 'fly' ? 202 : hasIndependentFeet ? 198 : 192}
            rx={state === 'fly' ? 30 : 48}
            ry={state === 'fly' ? 5 : 8}
            fill="#1f2937"
            opacity={state === 'fly' ? '0.08' : '0.14'}
          />
        )}

        {/* Pés independentes do tronco nos estados walk e run para animarem o passo */}
        {hasIndependentFeet && (
          <>
            <g className="owl-foot-l">
              <line
                x1="82"
                y1="178"
                x2="82"
                y2="190"
                stroke="#2b3a4a"
                strokeWidth="4"
                strokeLinecap="round"
              />
              <ellipse
                cx="84"
                cy="191"
                rx="13"
                ry="6"
                fill="#f38b1c"
                stroke="#2b3a4a"
                strokeWidth="3.5"
              />
              <path
                d="M76 193 L74 197 M84 194 L84 198 M92 193 L95 197"
                stroke="#2b3a4a"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            </g>
            <g className="owl-foot-r">
              <line
                x1="118"
                y1="178"
                x2="118"
                y2="190"
                stroke="#2b3a4a"
                strokeWidth="4"
                strokeLinecap="round"
              />
              <ellipse
                cx="120"
                cy="191"
                rx="13"
                ry="6"
                fill="#f38b1c"
                stroke="#2b3a4a"
                strokeWidth="3.5"
              />
              <path
                d="M112 193 L110 197 M120 194 L120 198 M128 193 L131 197"
                stroke="#2b3a4a"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            </g>
          </>
        )}

        <g className="owl-body">
          {/* Pés recolhidos no voo diagonal para a direita */}
          {state === 'fly' && (
            <g className="owl-fly-feet">
              <path
                d="M79 180 L67 192 M109 180 L97 192"
                stroke="#2b3a4a"
                strokeWidth="4"
                strokeLinecap="round"
              />
              <ellipse
                cx="65"
                cy="194"
                rx="9"
                ry="5"
                transform="rotate(-24 65 194)"
                fill="#f38b1c"
                stroke="#2b3a4a"
                strokeWidth="3"
              />
              <ellipse
                cx="95"
                cy="194"
                rx="9"
                ry="5"
                transform="rotate(-24 95 194)"
                fill="#f38b1c"
                stroke="#2b3a4a"
                strokeWidth="3"
              />
            </g>
          )}

          {/* Asas */}
          <g className="owl-wing-l">
            <path
              d="M52 115 C28 128, 28 168, 56 178 C58 158, 58 136, 52 115 Z"
              fill="#f38b1c"
              stroke="#2b3a4a"
              strokeWidth="4"
              strokeLinejoin="round"
            />
          </g>
          <g className="owl-wing-r">
            <path
              d="M148 115 C172 128, 172 168, 144 178 C142 158, 142 136, 148 115 Z"
              fill="#f38b1c"
              stroke="#2b3a4a"
              strokeWidth="4"
              strokeLinejoin="round"
            />
          </g>

          {/* Tronco / Barriga */}
          <ellipse
            cx="100"
            cy="142"
            rx="52"
            ry="44"
            fill="#f38b1c"
            stroke="#2b3a4a"
            strokeWidth="4"
          />
          <path
            d="M66 122 C66 155, 78 182, 100 184 C122 182, 134 155, 134 122 Z"
            fill="#ffffff"
            stroke="#2b3a4a"
            strokeWidth="3.5"
          />

          {/* Gravata */}
          <g className="owl-tie">
            <polygon points="94,132 106,132 103,140 97,140" fill="#2b3a4a" />
            <polygon points="97,140 103,140 108,162 100,171 92,162" fill="#2b3a4a" />
          </g>

          {/* Cabeça */}
          <g className="owl-head">
            {/* Orelhas / Penas */}
            <path
              d="M56 76 L40 52 L68 68 Z"
              fill="#f38b1c"
              stroke="#2b3a4a"
              strokeWidth="4"
              strokeLinejoin="round"
            />
            <path
              d="M144 76 L160 52 L132 68 Z"
              fill="#f38b1c"
              stroke="#2b3a4a"
              strokeWidth="4"
              strokeLinejoin="round"
            />

            {/* Rosto */}
            <ellipse
              cx="100"
              cy="96"
              rx="52"
              ry="42"
              fill="#f38b1c"
              stroke="#2b3a4a"
              strokeWidth="4"
            />
            <path
              d="M58 92 C58 70, 82 68, 100 80 C118 68, 142 70, 142 92 C142 122, 120 132, 100 132 C80 132, 58 122, 58 92 Z"
              fill="#ffffff"
            />

            {/* Óculos */}
            <circle cx="78" cy="94" r="19" fill="#fff" stroke="#2b3a4a" strokeWidth="4" />
            <circle cx="122" cy="94" r="19" fill="#fff" stroke="#2b3a4a" strokeWidth="4" />
            <path d="M97 92 Q100 88 103 92" fill="none" stroke="#2b3a4a" strokeWidth="3.5" />
            <line x1="59" y1="92" x2="48" y2="92" stroke="#2b3a4a" strokeWidth="3.5" />
            <line x1="141" y1="92" x2="152" y2="92" stroke="#2b3a4a" strokeWidth="3.5" />

            {/* Olhos */}
            {isClosedEyes ? (
              <>
                <path
                  d={state === 'sleep' ? 'M68 95 Q78 102 88 95' : 'M68 96 Q78 86 88 96'}
                  fill="none"
                  stroke="#2b3a4a"
                  strokeWidth="4"
                  strokeLinecap="round"
                />
                <path
                  d={state === 'sleep' ? 'M112 95 Q122 102 132 95' : 'M112 96 Q122 86 132 96'}
                  fill="none"
                  stroke="#2b3a4a"
                  strokeWidth="4"
                  strokeLinecap="round"
                />
              </>
            ) : (
              <g className="owl-pupil">
                <circle cx="78" cy="94" r={isSurprised ? 6 : 9} fill="#2b3a4a" />
                <circle cx="122" cy="94" r={isSurprised ? 6 : 9} fill="#2b3a4a" />
                <circle cx="75" cy="90" r="3" fill="#fff" />
                <circle cx="119" cy="90" r="3" fill="#fff" />
              </g>
            )}

            {/* Sobrancelhas de tristeza/conforto */}
            {isSad && (
              <>
                <line
                  x1="65"
                  y1="80"
                  x2="86"
                  y2="73"
                  stroke="#2b3a4a"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                />
                <line
                  x1="135"
                  y1="80"
                  x2="114"
                  y2="73"
                  stroke="#2b3a4a"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                />
              </>
            )}

            {/* Bico */}
            <polygon
              points="93,103 107,103 100,118"
              fill="#f38b1c"
              stroke="#2b3a4a"
              strokeWidth="3"
              strokeLinejoin="round"
            />

            {/* Chapéu de Detetive */}
            <g className="owl-hat">
              <path
                d="M58 64 C58 34, 142 34, 142 64 Z"
                fill="#344556"
                stroke="#2b3a4a"
                strokeWidth="4"
                strokeLinejoin="round"
              />
              <path
                d="M54 64 Q100 72 146 64 L138 56 Q100 62 62 56 Z"
                fill="#2b3a4a"
                stroke="#2b3a4a"
                strokeWidth="3"
                strokeLinejoin="round"
              />
              <path
                d="M94 37 L86 28 M106 37 L114 28"
                stroke="#2b3a4a"
                strokeWidth="4"
                strokeLinecap="round"
              />
            </g>
          </g>
        </g>
      </svg>
    </div>
  );
}

export const PrologOwl = memo(PrologOwlBase);
