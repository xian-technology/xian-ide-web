/** The Xian mark: the site's red seal. */
export function Seal({ size, className = "" }: { size: number; className?: string }) {
  return <img className={`seal ${className}`} src="/favicon.svg" width={size} height={size} alt="" />;
}
