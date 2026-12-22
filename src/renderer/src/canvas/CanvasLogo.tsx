// The mark of Canvas itself, so its screen is recognised at a glance: eight
// petals cut off by a circle, with a dot inside each.

const PETAL = 3.4
/** Half the angle a petal takes on the circle. */
const HALF = 2 * Math.asin(PETAL / 24)
const at = (angle: number, radius: number) => `${(12 + radius * Math.cos(angle)).toFixed(2)} ${(12 + radius * Math.sin(angle)).toFixed(2)}`
const ANGLES = Array.from({ length: 8 }, (_, i) => (i * Math.PI) / 4)
const PETALS = ANGLES.map((a) => `M${at(a - HALF, 12)}A12 12 0 0 1 ${at(a + HALF, 12)}A${PETAL} ${PETAL} 0 0 1 ${at(a - HALF, 12)}Z`).join('')
const DOTS = ANGLES.map((a) => at(a, 6.3).split(' '))

export function CanvasLogo({ size = 18 }: { size?: number }) {
  return (
    <svg className="canvas-logo" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d={PETALS} />
      {DOTS.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="1.3" />
      ))}
    </svg>
  )
}
