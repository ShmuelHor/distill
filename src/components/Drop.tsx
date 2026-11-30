import { tokens } from '../theme/tokens'

/** The droplet mark. While something loads it fills from the bottom. */
export function Drop({ size = 28, filling = false }: { size?: number; filling?: boolean }) {
  const id = filling ? 'drop-fill' : 'drop'
  const d = 'M12 1C12 1 2 12 2 18a10 9 0 0 0 20 0C22 12 12 1 12 1Z'
  return (
    <svg width={(size * 24) / 28} height={size} viewBox="0 0 24 28" aria-hidden="true" className={filling ? 'drop-fill' : undefined}>
      <defs>
        <linearGradient id={`${id}-g`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={tokens.violet} />
          <stop offset="1" stopColor={tokens.teal} />
        </linearGradient>
        {filling && (
          <clipPath id={`${id}-c`}>
            <path d={d} />
          </clipPath>
        )}
      </defs>
      {filling ? (
        <>
          <path d={d} fill={tokens.border} />
          <g clipPath={`url(#${id}-c)`}>
            <rect width="24" height="28" fill={`url(#${id}-g)`} />
          </g>
        </>
      ) : (
        <path d={d} fill={`url(#${id}-g)`} />
      )}
    </svg>
  )
}
