import type { Point, Rect } from './routing'

export interface CableLabel extends Rect {
  text: string
}

/** Fit a readable caption beside a cable, clear of machines and earlier captions. */
export function placeCableLabel(
  points: Point[],
  text: string,
  obstacles: Rect[],
): CableLabel | null {
  const characters = [...text]
  const characterWidth = (character: string) =>
    character.codePointAt(0)! > 0x024f ? 11 : 6.5
  const textWidth = characters.reduce(
    (sum, character) => sum + characterWidth(character),
    0,
  )
  const desired = Math.max(32, Math.min(256, textWidth + 16))
  const segments = points
    .slice(1)
    .map((b, i) => ({ a: points[i], b }))
    .sort(
      (a, b) =>
        Math.abs(b.a.x - b.b.x) - Math.abs(a.a.x - a.b.x) ||
        Math.abs(b.a.y - b.b.y) - Math.abs(a.a.y - a.b.y),
    )
  for (const { a, b } of segments) {
    const horizontal = a.y === b.y
    const width = horizontal
      ? Math.min(desired, Math.abs(b.x - a.x) - 12)
      : desired
    if (width < 32) continue
    const height = 22,
      midX = (a.x + b.x) / 2,
      midY = (a.y + b.y) / 2
    const candidates = horizontal
      ? [
          { x: midX - width / 2, y: midY - height - 6 },
          { x: midX - width / 2, y: midY + 6 },
        ]
      : [
          { x: midX + 8, y: midY - height / 2 },
          { x: midX - width - 8, y: midY - height / 2 },
        ]
    for (const { x, y } of candidates) {
      if (
        x < 0 ||
        y < 0 ||
        obstacles.some(
          (r) =>
            x < r.x + r.width + 3 &&
            x + width + 3 > r.x &&
            y < r.y + r.height + 3 &&
            y + height + 3 > r.y,
        )
      )
        continue
      let shortened = '',
        used = 0
      for (const character of characters) {
        if (used + characterWidth(character) > width - 16 - 11) break
        shortened += character
        used += characterWidth(character)
      }
      return {
        x,
        y,
        width,
        height,
        text: textWidth <= width - 16 ? text : shortened + '…',
      }
    }
  }
  return null
}
