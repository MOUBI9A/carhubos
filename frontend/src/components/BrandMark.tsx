/** CarHub mark: a C around a hub. The same drawing is used for the browser tab icon (app/icon.svg). */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <path d="M44.63 20.62 A17 17 0 1 0 44.63 43.38" fill="none" stroke="currentColor" strokeWidth="8.5" strokeLinecap="round" />
      <circle cx="32" cy="32" r="5" fill="currentColor" />
    </svg>
  );
}
