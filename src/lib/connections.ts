import type {
  Connection,
  DeviceDefinition,
  NodeInstance,
  PortDefinition,
  PortRef,
} from '../types/schematic'
import {
  createId,
  estimateNodeHeight,
  resolvePort,
  type ProjectState,
} from './project'
import { validateConnection } from './validation'

type ConnectionPlan =
  | { valid: false; error: string }
  | {
      valid: true
      nodes: NodeInstance[]
      connections: Connection[]
      converter?: string
    }

const matches = (a: PortDefinition, b: PortDefinition) =>
  a.connectorCategory === b.connectorCategory &&
  a.connectorType === b.connectorType

function converterPosition(
  state: ProjectState,
  device: DeviceDefinition,
  source: PortRef,
  target: PortRef,
) {
  const from = state.nodes.find((n) => n.id === source.nodeId)!
  const to = state.nodes.find((n) => n.id === target.nodeId)!
  const width = 336,
    margin = 48
  const height = estimateNodeHeight(device) + 64
  const devices = new Map(state.deviceList.map((d) => [d.id, d]))
  const obstacles = state.nodes.map((n) => ({
    ...n,
    width,
    height: estimateNodeHeight(devices.get(n.deviceId)!, n.collapsed) + 64,
  }))
  const x = Math.max(16, Math.round((from.x + to.x) / 2))
  const y = Math.max(16, Math.min(from.y, to.y))
  // Prefer the gap between the endpoints, then the nearest free space below it.
  const candidates = [
    y,
    ...obstacles
      .map((n) => n.y + n.height + margin)
      .filter((v) => v >= y)
      .sort((a, b) => a - b),
  ]
  for (const candidate of candidates) {
    if (candidate + height > 100000) continue
    if (
      !obstacles.some(
        (n) =>
          x < n.x + width + margin &&
          x + width + margin > n.x &&
          candidate < n.y + n.height + margin &&
          candidate + height + margin > n.y,
      )
    )
      return { x, y: candidate }
  }
  return null
}

/** Plan a direct cable or one conversion, without changing the catalog or project. */
export function planConnection(
  state: ProjectState,
  source: PortRef,
  target: PortRef,
): ConnectionPlan {
  const result = validateConnection({
    source,
    target,
    connections: state.connections,
    resolvePort: (ref) => resolvePort(state, ref),
  })
  const cable = (from: PortRef, to: PortRef): Connection => ({
    id: createId('cable'),
    from,
    to,
  })
  if (result.valid)
    return { valid: true, nodes: [], connections: [cable(source, target)] }
  if (result.code !== 'connector-mismatch')
    return { valid: false, error: result.error! }
  const from = resolvePort(state, source)!,
    to = resolvePort(state, target)!
  const categoryNames = new Map(state.categories.map((c) => [c.id, c.label]))
  // A mixer or switch can have the same ports without being a converter.
  const converters = state.deviceList
    .filter((d) =>
      /convertit|converter|convertor|adattator|adapter/i.test(
        `${d.category} ${categoryNames.get(d.category) ?? ''} ${d.name}`,
      ),
    )
    .sort(
      (a, b) =>
        a.inputs.length +
          a.outputs.length -
          b.inputs.length -
          b.outputs.length || a.id.localeCompare(b.id),
    )
  for (const device of converters) {
    const ports = [...device.inputs, ...device.outputs]
    const input = ports.find((p) => p.kind !== 'output' && matches(p, from))
    const output = ports.find((p) => p.kind !== 'input' && matches(p, to))
    if (!input || !output) continue
    const position = converterPosition(state, device, source, target)
    if (!position)
      return {
        valid: false,
        error:
          'Spazio insufficiente per aggiungere il convertitore. Sposta le macchine e riprova.',
      }
    const node: NodeInstance = {
      id: createId('converter'),
      deviceId: device.id,
      ...position,
    }
    return {
      valid: true,
      converter: device.name,
      nodes: [node],
      connections: [
        cable(source, { nodeId: node.id, portId: input.id, kind: input.kind }),
        cable(
          { nodeId: node.id, portId: output.id, kind: output.kind },
          target,
        ),
      ],
    }
  }
  return {
    valid: false,
    error: `Nessun convertitore compatibile in libreria per ${from.connectorType} → ${to.connectorType}.`,
  }
}
