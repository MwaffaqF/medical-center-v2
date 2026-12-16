/** The booking confirmation's check mark: the circle and the tick draw themselves once (still under reduced motion). */
export function CheckMark() {
  return (
    <>
      <style>{`
        @media (prefers-reduced-motion: no-preference) {
          .mc-check circle { stroke-dasharray: 152; stroke-dashoffset: 152; animation: mc-draw 600ms cubic-bezier(0.65,0,0.35,1) 150ms forwards; }
          .mc-check path { stroke-dasharray: 40; stroke-dashoffset: 40; animation: mc-draw 350ms cubic-bezier(0.65,0,0.35,1) 700ms forwards; }
          @keyframes mc-draw { to { stroke-dashoffset: 0; } }
        }
      `}</style>
      <svg viewBox="0 0 52 52" className="mc-check size-20 text-band" aria-hidden data-testid="check-mark">
        <circle cx="26" cy="26" r="24" fill="none" stroke="currentColor" strokeWidth="3" />
        <path d="M15 27 l7 7 l15 -16" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </>
  );
}
