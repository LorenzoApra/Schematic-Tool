export interface Point {
  x: number
  y: number
}
export interface Rect {
  x: number
  y: number
  width: number
  height: number
}
export interface RouteRequest {
  from: Point
  to: Point
  fromSide: number
  toSide: number
}
interface Segment {
  a: Point
  b: Point
  owner: string
}
interface SearchNode {
  x: number
  y: number
  direction: number
  cost: number
  score: number
  parent?: SearchNode
}

export const CABLE_SPACING = 12
const CLEARANCE = 8
const EPSILON = 0.0001
const pointKey = (p: Point) => `${p.x},${p.y}`
const samePoint = (a: Point, b: Point) =>
  Math.abs(a.x - b.x) < EPSILON && Math.abs(a.y - b.y) < EPSILON
const requestKey = (r: RouteRequest) =>
  `${pointKey(r.from)}:${r.fromSide}/${pointKey(r.to)}:${r.toSide}`
const between = (value: number, a: number, b: number) =>
  value >= Math.min(a, b) - EPSILON && value <= Math.max(a, b) + EPSILON

// A binary heap keeps the sparse visibility-grid search responsive during dragging.
class Queue {
  items: SearchNode[] = []
  push(item: SearchNode) {
    this.items.push(item)
    let i = this.items.length - 1
    while (i > 0) {
      const p = (i - 1) >> 1
      if (this.items[p].score <= item.score) break
      this.items[i] = this.items[p]
      i = p
    }
    this.items[i] = item
  }
  pop() {
    const first = this.items[0],
      last = this.items.pop()!
    if (this.items.length) {
      let i = 0
      while (i * 2 + 1 < this.items.length) {
        let child = i * 2 + 1
        if (
          child + 1 < this.items.length &&
          this.items[child + 1].score < this.items[child].score
        )
          child++
        if (last.score <= this.items[child].score) break
        this.items[i] = this.items[child]
        i = child
      }
      this.items[i] = last
    }
    return first
  }
}

function simplify(points: Point[]) {
  const result: Point[] = []
  for (const point of points) {
    if (result.length && samePoint(result[result.length - 1], point)) continue
    while (result.length >= 2) {
      const a = result[result.length - 2],
        b = result[result.length - 1]
      if (!(
        (a.x === b.x && b.x === point.x && between(b.y, a.y, point.y)) ||
        (a.y === b.y && b.y === point.y && between(b.x, a.x, point.x))
      ))
        break
      result.pop()
    }
    result.push(point)
  }
  return result
}
const segments = (points: Point[], owner: string): Segment[] =>
  points
    .slice(1)
    .flatMap((b, i) =>
      samePoint(points[i], b) ? [] : [{ a: points[i], b, owner }],
    )

function hitsRect(a: Point, b: Point, rect: Rect, padding = 4) {
  const left = rect.x - padding,
    right = rect.x + rect.width + padding
  const top = rect.y - padding,
    bottom = rect.y + rect.height + padding
  return a.y === b.y
    ? a.y > top &&
        a.y < bottom &&
        Math.max(a.x, b.x) > left &&
        Math.min(a.x, b.x) < right
    : a.x > left &&
        a.x < right &&
        Math.max(a.y, b.y) > top &&
        Math.min(a.y, b.y) < bottom
}

/** Reserve complete cable geometry, including the exits of every pending port.
 * Parallel runs are forbidden, rather than discouraged by a congestion penalty.
 * Perpendicular crossings remain possible and are separated by the SVG outline.
 */
export function createRouter(
  rectangles: Rect[],
  requests: RouteRequest[] = [],
) {
  const reserved: Segment[] = []
  let nextOwner = 0
  const terminals = new Map<
    string,
    { owner: string; start: Point; end: Point }[]
  >()
  const prepare = (r: RouteRequest) => {
    const owner = String(nextOwner++)
    const facing =
      r.fromSide !== r.toSide && (r.to.x - r.from.x) * r.fromSide > 0
    const stub = facing ? Math.min(16, Math.abs(r.to.x - r.from.x) / 3) : 16
    const start = { x: r.from.x + r.fromSide * stub, y: r.from.y }
    const end = { x: r.to.x + r.toSide * stub, y: r.to.y }
    reserved.push(
      ...segments([r.from, start], owner),
      ...segments([end, r.to], owner),
    )
    return { owner, start, end }
  }
  for (const request of requests) {
    const key = requestKey(request)
    const entries = terminals.get(key) ?? []
    entries.push(prepare(request))
    terminals.set(key, entries)
  }

  return (
    from: Point,
    to: Point,
    fromSide: number,
    toSide: number,
  ): Point[] => {
    const request = { from, to, fromSide, toSide }
    const { owner, start, end } =
      terminals.get(requestKey(request))?.shift() ?? prepare(request)
    if (start.x < 0 || end.x < 0 || from.y < 0 || to.y < 0) return []

    const conflict = (a: Point, b: Point, existing: Segment) => {
      const horizontal = a.y === b.y,
        otherHorizontal = existing.a.y === existing.b.y
      if (horizontal === otherHorizontal) {
        const distance = Math.abs(
          horizontal ? a.y - existing.a.y : a.x - existing.a.x,
        )
        if (distance >= CLEARANCE - EPSILON) return false
        const lo = Math.max(
          Math.min(horizontal ? a.x : a.y, horizontal ? b.x : b.y),
          Math.min(
            horizontal ? existing.a.x : existing.a.y,
            horizontal ? existing.b.x : existing.b.y,
          ),
        )
        const hi = Math.min(
          Math.max(horizontal ? a.x : a.y, horizontal ? b.x : b.y),
          Math.max(
            horizontal ? existing.a.x : existing.a.y,
            horizontal ? existing.b.x : existing.b.y,
          ),
        )
        if (hi < lo - EPSILON) return false
        // The current cable may join its own reserved port exit, without doubling back.
        if (
          existing.owner === owner &&
          hi - lo < EPSILON &&
          distance < EPSILON
        ) {
          const join = horizontal ? { x: lo, y: a.y } : { x: a.x, y: lo }
          if (samePoint(join, start) || samePoint(join, end)) return false
        }
        return true
      }
      const crossing = horizontal
        ? { x: existing.a.x, y: a.y }
        : { x: a.x, y: existing.a.y }
      if (
        !between(crossing.x, a.x, b.x) ||
        !between(crossing.y, a.y, b.y) ||
        !between(crossing.x, existing.a.x, existing.b.x) ||
        !between(crossing.y, existing.a.y, existing.b.y)
      )
        return false
      // Do not join another cable at a bend or a terminal.
      if (samePoint(crossing, existing.a) || samePoint(crossing, existing.b))
        return (
          existing.owner !== owner ||
          !(samePoint(crossing, start) || samePoint(crossing, end))
        )
      return false
    }
    const clear = (a: Point, b: Point) =>
      !rectangles.some((rect) => hitsRect(a, b, rect)) &&
      !reserved.some((segment) => conflict(a, b, segment))
    const portBlocked = (port: Point, exit: Point) =>
      rectangles.some((rect) => {
        const own =
          (port.x === rect.x || port.x === rect.x + rect.width) &&
          between(port.y, rect.y, rect.y + rect.height)
        return !own && hitsRect(port, exit, rect, 0)
      }) ||
      reserved.some(
        (segment) => segment.owner !== owner && conflict(port, exit, segment),
      )
    if (portBlocked(from, start) || portBlocked(to, end)) return []

    const crossingCost = (a: Point, b: Point) =>
      reserved.reduce((cost, segment) => {
        if ((a.y === b.y) === (segment.a.y === segment.b.y)) return cost
        const p =
          a.y === b.y ? { x: segment.a.x, y: a.y } : { x: a.x, y: segment.a.y }
        return (
          cost +
          (between(p.x, a.x, b.x) &&
          between(p.y, a.y, b.y) &&
          between(p.x, segment.a.x, segment.b.x) &&
          between(p.y, segment.a.y, segment.b.y)
            ? 24
            : 0)
        )
      }, 0)
    const direct = [
      simplify([start, { x: end.x, y: start.y }, end]),
      simplify([start, { x: start.x, y: end.y }, end]),
    ].filter((points) =>
      points.slice(1).every((point, i) => clear(points[i], point)),
    )
    let body: Point[] | undefined = direct.sort((a, b) => {
      const cost = (points: Point[]) =>
        points
          .slice(1)
          .reduce(
            (sum, p, i) =>
              sum +
              Math.abs(p.x - points[i].x) +
              Math.abs(p.y - points[i].y) +
              crossingCost(points[i], p),
            0,
          )
      return cost(a) - cost(b)
    })[0]

    if (!body) {
      const xs = new Set([0, start.x, end.x]),
        ys = new Set([0, start.y, end.y])
      let right = Math.max(from.x, to.x),
        bottom = Math.max(from.y, to.y)
      const add = (set: Set<number>, value: number) => {
        if (value >= 0) set.add(value)
      }
      for (const rect of rectangles) {
        add(xs, rect.x - CABLE_SPACING)
        add(xs, rect.x + rect.width + CABLE_SPACING)
        add(ys, rect.y - CABLE_SPACING)
        add(ys, rect.y + rect.height + CABLE_SPACING)
        right = Math.max(right, rect.x + rect.width)
        bottom = Math.max(bottom, rect.y + rect.height)
      }
      for (const segment of reserved) {
        for (const p of [segment.a, segment.b]) {
          for (const offset of [-CABLE_SPACING, 0, CABLE_SPACING]) {
            add(xs, p.x + offset)
            add(ys, p.y + offset)
          }
          right = Math.max(right, p.x)
          bottom = Math.max(bottom, p.y)
        }
      }
      xs.add(right + CABLE_SPACING * 3)
      ys.add(bottom + CABLE_SPACING * 3)
      const xValues = [...xs].sort((a, b) => a - b),
        yValues = [...ys].sort((a, b) => a - b)
      const sx = xValues.indexOf(start.x),
        sy = yValues.indexOf(start.y)
      const ex = xValues.indexOf(end.x),
        ey = yValues.indexOf(end.y)
      const queue = new Queue(),
        costs = new Map<number, number>(),
        checked = new Map<string, boolean>()
      const stateKey = (x: number, y: number, d: number) =>
        (y * xValues.length + x) * 4 + d
      const edgeClear = (a: Point, b: Point) => {
        const k = `${pointKey(a)}/${pointKey(b)}`
        if (!checked.has(k)) checked.set(k, clear(a, b))
        return checked.get(k)!
      }
      queue.push({ x: sx, y: sy, direction: -1, cost: 0, score: 0 })
      let found: SearchNode | undefined,
        iterations = 0
      while (queue.items.length && iterations++ < 50000) {
        const current = queue.pop()
        if (
          current.direction !== -1 &&
          current.cost !==
            costs.get(stateKey(current.x, current.y, current.direction))
        )
          continue
        if (current.x === ex && current.y === ey) {
          found = current
          break
        }
        const a = { x: xValues[current.x], y: yValues[current.y] }
        for (const [direction, [dx, dy]] of [
          [1, 0],
          [0, 1],
          [-1, 0],
          [0, -1],
        ].entries()) {
          const x = current.x + dx,
            y = current.y + dy
          if (x < 0 || y < 0 || x >= xValues.length || y >= yValues.length)
            continue
          const b = { x: xValues[x], y: yValues[y] }
          if (!edgeClear(a, b)) continue
          const cost =
            current.cost +
            Math.abs(b.x - a.x) +
            Math.abs(b.y - a.y) +
            (current.direction !== -1 && current.direction !== direction
              ? 18
              : 0) +
            crossingCost(a, b)
          const state = stateKey(x, y, direction)
          if ((costs.get(state) ?? Infinity) <= cost) continue
          costs.set(state, cost)
          queue.push({
            x,
            y,
            direction,
            cost,
            score: cost + Math.abs(end.x - b.x) + Math.abs(end.y - b.y),
            parent: current,
          })
        }
      }
      if (found) {
        body = []
        for (let p: SearchNode | undefined = found; p; p = p.parent)
          body.push({ x: xValues[p.x], y: yValues[p.y] })
        body = simplify(body.reverse())
      }
    }
    // Never draw an unchecked fallback through an occupied lane or a machine.
    if (!body) return []
    reserved.push(...segments(body, owner))
    return simplify([from, ...body, to])
  }
}

// Cut the lower cable at perpendicular crossings, even when the upper cable is dimmed.
export function crossingGaps(paths: Point[][]): Point[][] {
  const gaps: Point[][] = paths.map(() => [])
  for (let lower = 0; lower < paths.length; lower++) {
    for (let upper = lower + 1; upper < paths.length; upper++) {
      for (const a of segments(paths[lower], '')) {
        for (const b of segments(paths[upper], '')) {
          const horizontal = a.a.y === a.b.y
          if (horizontal === (b.a.y === b.b.y)) continue
          const p = horizontal ? { x: b.a.x, y: a.a.y } : { x: a.a.x, y: b.a.y }
          if (
            between(p.x, a.a.x, a.b.x) &&
            between(p.y, a.a.y, a.b.y) &&
            between(p.x, b.a.x, b.b.x) &&
            between(p.y, b.a.y, b.b.y) &&
            !gaps[lower].some((point) => samePoint(point, p))
          )
            gaps[lower].push(p)
        }
      }
    }
  }
  return gaps
}

export function roundedPath(points: Point[]) {
  if (points.length < 2) return ''
  let d = `M ${points[0].x} ${points[0].y}`
  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1],
      p = points[i],
      next = points[i + 1]
    const before = Math.hypot(p.x - prev.x, p.y - prev.y),
      after = Math.hypot(next.x - p.x, next.y - p.y)
    const r = Math.min(8, before / 2, after / 2)
    if (!r) continue
    d += ` L ${p.x + ((prev.x - p.x) / before) * r} ${p.y + ((prev.y - p.y) / before) * r} Q ${p.x} ${p.y} ${p.x + ((next.x - p.x) / after) * r} ${p.y + ((next.y - p.y) / after) * r}`
  }
  const last = points[points.length - 1]
  return `${d} L ${last.x} ${last.y}`
}
