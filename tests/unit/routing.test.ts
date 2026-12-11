import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  createRouter,
  crossingGaps,
  roundedPath,
  type Point,
  type Rect,
  type RouteRequest,
} from '../../src/lib/routing'

function routeAll(rects: Rect[], requests: RouteRequest[]) {
  const route = createRouter(rects, requests)
  return requests.map((r) => route(r.from, r.to, r.fromSide, r.toSide))
}
function verify(paths: Point[][], requests: RouteRequest[], rects: Rect[]) {
  const all: { a: Point; b: Point; cable: number }[] = []
  paths.forEach((path, cable) => {
    assert.ok(path.length >= 2, `Cable ${cable} must have a route`)
    assert.deepEqual(path[0], requests[cable].from)
    assert.deepEqual(path.at(-1), requests[cable].to)
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1],
        b = path[i]
      assert.ok(a.x === b.x || a.y === b.y, 'Every segment must be orthogonal')
      assert.ok([a.x, a.y, b.x, b.y].every((v) => Number.isFinite(v) && v >= 0))
      for (const rect of rects) {
        const intersects =
          a.y === b.y
            ? a.y > rect.y &&
              a.y < rect.y + rect.height &&
              Math.max(a.x, b.x) > rect.x &&
              Math.min(a.x, b.x) < rect.x + rect.width
            : a.x > rect.x &&
              a.x < rect.x + rect.width &&
              Math.max(a.y, b.y) > rect.y &&
              Math.min(a.y, b.y) < rect.y + rect.height
        assert.ok(!intersects, `Cable ${cable} must avoid device interiors`)
      }
      all.push({ a, b, cable })
    }
  })
  for (let i = 0; i < all.length; i++)
    for (let j = i + 1; j < all.length; j++) {
      const a = all[i],
        b = all[j]
      if (a.cable === b.cable) continue
      const horizontal = a.a.y === a.b.y
      if (horizontal !== (b.a.y === b.b.y)) continue
      const separation = Math.abs(horizontal ? a.a.y - b.a.y : a.a.x - b.a.x)
      const overlap =
        Math.min(
          Math.max(horizontal ? a.a.x : a.a.y, horizontal ? a.b.x : a.b.y),
          Math.max(horizontal ? b.a.x : b.a.y, horizontal ? b.b.x : b.b.y),
        ) -
        Math.max(
          Math.min(horizontal ? a.a.x : a.a.y, horizontal ? a.b.x : a.b.y),
          Math.min(horizontal ? b.a.x : b.a.y, horizontal ? b.b.x : b.b.y),
        )
      assert.ok(
        separation >= 7.999 || overlap <= 0.0001,
        `Cables ${a.cable}/${b.cable} overlap or are too close: ${JSON.stringify([a, b])}`,
      )
    }
}

test('camera-to-switch regression: four long SDI cables keep separate horizontal and vertical runs', () => {
  const sources = [16, 264, 576, 888].map((y) => ({
    x: 274,
    y,
    width: 336,
    height: 220,
  }))
  const target = { x: 1234, y: 16, width: 336, height: 1600 }
  const rects = [...sources, target]
  const requests = sources.map((r, i) => ({
    from: { x: r.x + r.width, y: r.y + 122 },
    to: { x: target.x, y: 138 + i * 35 },
    fromSide: 1,
    toSide: -1,
  }))
  const paths = routeAll(rects, requests)
  verify(paths, requests, rects)
  assert.deepEqual(
    routeAll(rects, requests),
    paths,
    'Routing must be deterministic',
  )
})

test('dense fan-in, fractional port heights and reversed routing order never share a lane', () => {
  const sources = Array.from({ length: 16 }, (_, i) => ({
    x: 64,
    y: 64 + i * 260,
    width: 336,
    height: 200,
  }))
  const target = { x: 1008, y: 64, width: 336, height: 900 }
  const requests = sources.map((r, i) => ({
    from: { x: 400, y: r.y + 121.375 },
    to: { x: 1008, y: 185.375 + i * 35 },
    fromSide: 1,
    toSide: -1,
  }))
  for (const order of [requests, [...requests].reverse()])
    verify(routeAll([...sources, target], order), order, [...sources, target])
})

test('feedback and bidirectional ports preserve endpoint exits and avoid other cables', () => {
  const rects = [
    { x: 240, y: 100, width: 336, height: 500 },
    { x: 960, y: 100, width: 336, height: 500 },
    { x: 600, y: 720, width: 336, height: 200 },
  ]
  const requests = [
    {
      from: { x: 1296, y: 220 },
      to: { x: 240, y: 255 },
      fromSide: 1,
      toSide: -1,
    },
    {
      from: { x: 576, y: 290 },
      to: { x: 960, y: 325 },
      fromSide: 1,
      toSide: -1,
    },
    {
      from: { x: 240, y: 360 },
      to: { x: 600, y: 840 },
      fromSide: -1,
      toSide: -1,
    },
    {
      from: { x: 936, y: 875 },
      to: { x: 1296, y: 395 },
      fromSide: 1,
      toSide: 1,
    },
  ]
  verify(routeAll(rects, requests), requests, rects)
})

test('long obstacle detours stay valid without an unchecked search-limit fallback', () => {
  const rects = [{ x: 240, y: 0, width: 200, height: 90000 }]
  const requests = [
    {
      from: { x: 100, y: 150 },
      to: { x: 600, y: 150 },
      fromSide: 1,
      toSide: -1,
    },
    {
      from: { x: 100, y: 185 },
      to: { x: 600, y: 185 },
      fromSide: 1,
      toSide: -1,
    },
  ]
  const paths = routeAll(rects, requests)
  verify(paths, requests, rects)
  assert.ok(paths.every((path) => path.some((p) => p.y > 90000)))
})

test('an obstructed terminal reports no route rather than drawing an overlapping fallback', () => {
  const route = createRouter([{ x: 80, y: 80, width: 300, height: 300 }])
  assert.deepEqual(route({ x: 100, y: 150 }, { x: 600, y: 150 }, 1, -1), [])
  assert.equal(roundedPath([]), '')
})

test('perpendicular crossings cut only the lower cable without altering selectable routes', () => {
  const paths = [
    [
      { x: 0, y: 50 },
      { x: 100, y: 50 },
    ],
    [
      { x: 50, y: 0 },
      { x: 50, y: 100 },
    ],
  ]
  const original = structuredClone(paths)
  assert.deepEqual(crossingGaps(paths), [[{ x: 50, y: 50 }], []])
  assert.deepEqual(paths, original)
  assert.deepEqual(crossingGaps([paths[0], []]), [[], []])
})

test('coincident ports from overlapping machines cannot share reserved terminal segments', () => {
  const request = {
    from: { x: 100, y: 150 },
    to: { x: 600, y: 150 },
    fromSide: 1,
    toSide: -1,
  }
  assert.deepEqual(routeAll([], [request, structuredClone(request)]), [[], []])
  const route = createRouter([])
  assert.ok(route(request.from, request.to, 1, -1).length > 0)
  assert.deepEqual(route(request.from, request.to, 1, -1), [])
})
