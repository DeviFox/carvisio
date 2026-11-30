// Same centered outline as app/icon0.svg.
export function BrandOutline({ className }: { className?: string }) {
  return <path className={className} d="M21.74 12.1 A6.4 6.4 0 1 0 21.74 19.9" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" />;
}

export default function BrandMark() {
  return <svg viewBox="0 0 32 32" width="100%" height="100%" aria-hidden="true"><BrandOutline /></svg>;
}
