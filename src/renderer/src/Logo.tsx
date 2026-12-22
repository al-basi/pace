// The logo: a P made of two lanes of a running track. The inner one is yours. Masters are in docs/design/logo.

export const Logo = () => (
  <svg viewBox="0 0 256 256" role="img" aria-label="Pace">
    <path fill="currentColor" d="M38 244V102A90 90 0 0 1 218 102A90 90 0 0 1 140 191.2V158.75A58 58 0 0 0 186 102A58 58 0 0 0 70 102V244Z" />
    <path className="lane" d="M84 212V102A44 44 0 0 1 172 102A44 44 0 0 1 140 144.33V102A12 12 0 0 0 116 102V212Z" />
  </svg>
)
