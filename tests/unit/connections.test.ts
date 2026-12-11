import { test } from 'node:test'
import assert from 'node:assert/strict'
import { planConnection } from '../../src/lib/connections'
import { placeCableLabel } from '../../src/lib/cableLabels'
import {
  cleanConnections,
  createDefaultProject,
  estimateNodeHeight,
  parseProject,
  projectFile,
} from '../../src/lib/project'
import type { PortRef } from '../../src/types/schematic'

const source: PortRef = { nodeId: 'camera', portId: 'hdmi-out', kind: 'output' }
const target: PortRef = { nodeId: 'switch', portId: 'sdi-in-1', kind: 'input' }
function fixture() {
  const state = createDefaultProject()
  state.nodes = [
    { id: 'camera', deviceId: 'panasonic-Aw-UE80', x: 48, y: 96 },
    { id: 'switch', deviceId: 'tebe-constellation-2me', x: 1008, y: 96 },
  ]
  return state
}

test('HDMI to SDI adds a directional converter and two valid cables without mutating the catalog', () => {
  const state = fixture(),
    before = structuredClone(state)
  const result = planConnection(state, source, target)
  assert.equal(result.valid, true)
  if (!result.valid) return
  assert.equal(result.nodes.length, 1)
  assert.equal(result.nodes[0].deviceId, 'hdmi-sdi-converter')
  assert.equal(result.connections.length, 2)
  const next = {
    ...state,
    nodes: [...state.nodes, ...result.nodes],
    connections: result.connections,
  }
  assert.deepEqual(cleanConnections(next), result.connections)
  assert.deepEqual(parseProject(projectFile(next)), next)
  assert.deepEqual(state, before)
  assert.equal(result.nodes[0].x, 528)
})

test('same connectors stay direct; incompatible directions and occupied ports never add a converter', () => {
  const state = fixture()
  const sdi = { ...source, portId: 'sdi-out' }
  const direct = planConnection(state, sdi, target)
  assert.ok(direct.valid)
  if (!direct.valid) return
  assert.equal(direct.nodes.length, 0)
  assert.equal(direct.connections.length, 1)
  assert.equal(planConnection(state, target, source).valid, false)
  state.connections = direct.connections
  const occupied = planConnection(state, source, target)
  assert.equal(occupied.valid, false)
  if (!occupied.valid) assert.match(occupied.error, /già collegata/)
})

test('conversion requires a converter in the requested direction and matching signal categories', () => {
  const state = fixture()
  state.deviceList = state.deviceList.filter(
    (d) => d.id !== 'hdmi-sdi-converter' && d.id !== 'bmd-bidirectional',
  )
  // SDI -> HDMI exists, but cannot be used backwards; the switch also has both formats.
  const missing = planConnection(state, source, target)
  assert.equal(missing.valid, false)
  if (!missing.valid) assert.match(missing.error, /Nessun convertitore/)
  const reverse = planConnection(
    state,
    { ...source, portId: 'sdi-out' },
    { ...target, portId: 'bd-in-hdmi-1' },
  )
  assert.ok(reverse.valid)
  if (reverse.valid)
    assert.equal(reverse.nodes[0].deviceId, 'sdi-hdmi-converter')
  state.deviceList.find(
    (d) => d.id === 'tebe-constellation-2me',
  )!.inputs[0].connectorCategory = 'audio'
  assert.equal(planConnection(state, source, target).valid, false)
})

test('project converter definitions and bidirectional ports work without relying on fixed IDs', () => {
  const state = fixture()
  state.deviceList = state.deviceList.filter(
    (d) => !d.category.startsWith('convertitori'),
  )
  state.deviceList.push({
    id: 'custom-converter',
    name: 'Convertitore personale',
    category: 'telecamere',
    inputs: [
      {
        id: 'in',
        label: 'HDMI',
        kind: 'bidirectional',
        connectorCategory: 'video',
        connectorType: 'HDMI',
      },
    ],
    outputs: [
      {
        id: 'out',
        label: 'SDI',
        kind: 'bidirectional',
        connectorCategory: 'video',
        connectorType: 'SDI',
      },
    ],
  })
  const result = planConnection(state, source, target)
  assert.ok(result.valid)
  if (!result.valid) return
  assert.equal(result.nodes[0].deviceId, 'custom-converter')
  assert.equal(
    cleanConnections({
      ...state,
      nodes: [...state.nodes, ...result.nodes],
      connections: result.connections,
    }).length,
    2,
  )
})

test('auto-placement avoids existing machines when there is no room between the endpoints', () => {
  const state = fixture()
  state.nodes[1].x = 448
  state.nodes.push({ id: 'obstacle', deviceId: 'monitor-55', x: 248, y: 800 })
  const result = planConnection(state, source, target)
  assert.ok(result.valid)
  if (!result.valid) return
  const added = result.nodes[0]
  const height = estimateNodeHeight(
    state.deviceList.find((d) => d.id === added.deviceId)!,
  )
  for (const n of state.nodes) {
    const h = estimateNodeHeight(
      state.deviceList.find((d) => d.id === n.deviceId)!,
      n.collapsed,
    )
    assert.ok(
      added.x + 336 <= n.x ||
        added.x >= n.x + 336 ||
        added.y + height <= n.y ||
        added.y >= n.y + h,
    )
  }
})

test('cable text round-trips with old projects, and invalid or oversized labels are rejected', () => {
  const state = fixture()
  const direct = planConnection(state, { ...source, portId: 'sdi-out' }, target)
  assert.ok(direct.valid)
  if (!direct.valid) return
  state.connections = direct.connections
  assert.deepEqual(parseProject(state), state)
  state.connections[0].label = 'Programma A · <camera> "1"'
  assert.deepEqual(parseProject(projectFile(state)), state)
  for (const label of [42, {}, 'x'.repeat(201)]) {
    const value = structuredClone(state) as unknown as {
      connections: { label: unknown }[]
    }
    value.connections[0].label = label
    assert.equal(parseProject(value), null)
  }
})

test('cable captions fit short segments and avoid machines and earlier captions', () => {
  const path = [
    { x: 336, y: 180 },
    { x: 480, y: 180 },
  ]
  const nodes = [
    { x: 0, y: 100, width: 336, height: 200 },
    { x: 480, y: 100, width: 336, height: 200 },
  ]
  const first = placeCableLabel(path, 'Programma Camera 1', nodes)!
  assert.ok(first)
  assert.ok(first.x >= 336 && first.x + first.width <= 480)
  assert.match(first.text, /…$/)
  const second = placeCableLabel(path, 'Backup', [...nodes, first])!
  assert.ok(second)
  assert.notEqual(first.y, second.y)
  assert.equal(placeCableLabel([], 'Testo', []), null)
  assert.equal(placeCableLabel(path, 'A', nodes)?.text, 'A')
})
