import type { ReactNode } from 'react';
import { FORMATIONS } from '../../engine/formations';
import type { FormationId } from '../../engine/types';

interface Props {
  formation: FormationId;
  renderSlot: (index: number) => ReactNode;
  onSlotClick?: (index: number) => void;
  selected?: number | null;
}

/** FIBA half court seen from above (15 × 14 m): the basket at the top, the half-court line at the bottom. */
function CourtLines() {
  return (
    <svg className="court-lines" viewBox="0 0 150 140" preserveAspectRatio="none" aria-hidden="true">
      {/* Paint (4.9 m wide, 5.8 m deep) */}
      <rect x="50.5" y="0" width="49" height="58" className="court-paint" />
      {/* Free-throw circle */}
      <circle cx="75" cy="58" r="18" />
      {/* Three-point line: corners at 0.9 m from the sidelines, arc of 6.75 m */}
      <path d="M9 0 V29.9 A67.5 67.5 0 0 0 141 29.9 V0" />
      {/* No-charge semicircle, backboard and ring */}
      <path d="M62.5 15.75 A12.5 12.5 0 0 0 87.5 15.75" />
      <line x1="66" y1="12" x2="84" y2="12" className="court-board" />
      <circle cx="75" cy="15.75" r="2.3" className="court-ring" />
      {/* Half-court line and centre circle */}
      <line x1="0" y1="139" x2="150" y2="139" />
      <path d="M57 140 A18 18 0 0 1 93 140" />
    </svg>
  );
}

/** Half court with the five positions of a starting five: the basket at the top. */
export function Pitch({ formation, renderSlot, onSlotClick, selected }: Props) {
  const slots = FORMATIONS[formation];
  return (
    <div className="pitch court" data-testid="pitch">
      <CourtLines />
      {slots.map((s, i) => (
        <button
          key={i}
          type="button"
          className={`slot ${selected === i ? 'selected' : ''}`}
          style={{
            top: `${Math.min(88, s.x * 0.95 + 10)}%`,
            left: `${s.y}%`,
            width: '24%',
          }}
          onClick={() => onSlotClick?.(i)}
          data-testid={`slot-${i}`}
        >
          <span className="slot-label">{s.label}</span>
          {renderSlot(i)}
        </button>
      ))}
    </div>
  );
}
