/** Logo AMDEC : engrenage et clé, avec le nom. À utiliser sur fond sombre (version blanche). */
export function Logo({ size = 28, text = true, className = "" }: { size?: number; text?: boolean; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 font-bold tracking-wide ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo-white.png" alt="" width={size} height={size} style={{ width: size, height: size }} />
      {text ? <span>AMDEC</span> : <span className="sr-only">AMDEC</span>}
    </span>
  );
}
