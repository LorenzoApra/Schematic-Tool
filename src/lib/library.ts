import bundledCatalog from '../../public/library.json' with { type: 'json' }
import {
  cleanConnections,
  parseLibrarySnapshot,
  type LibrarySnapshot,
  type ProjectState,
} from './project'
import { isDesktop } from './storage'

export const LIBRARY_URL =
  'https://raw.githubusercontent.com/LorenzoApra/Schematic-Tool/master/public/library.json'
export const LIBRARY_LATEST_URL =
  'https://api.github.com/repos/LorenzoApra/Schematic-Tool/contents/public/library.json?ref=master'
export const LIBRARY_CACHE_KEY = 'schematic-shared-library-v1'
export const LIBRARY_MAX_BYTES = 5 * 1024 * 1024

export interface LibraryDocument extends LibrarySnapshot {
  format: 'schematic-device-library'
  version: 1
}

export class LibraryFormatError extends Error {
  constructor() {
    super('Il file JSON della libreria non è valido')
    this.name = 'LibraryFormatError'
  }
}

export function parseLibraryDocument(value: unknown): LibraryDocument | null {
  if (!value || typeof value !== 'object') return null
  const doc = value as Record<string, unknown>
  if (doc.format !== 'schematic-device-library' || doc.version !== 1)
    return null
  const snapshot = parseLibrarySnapshot(doc)
  if (!snapshot) return null
  const ids = new Set(snapshot.categories.map((category) => category.id))
  if (snapshot.deviceList.some((device) => !ids.has(device.category)))
    return null
  // Published catalogs must be complete, unlike legacy project files.
  const devices = doc.deviceList as {
    inputs: Record<string, unknown>[]
    outputs: Record<string, unknown>[]
  }[]
  if (
    devices.some((device) =>
      [...device.inputs, ...device.outputs].some(
        (port) =>
          port.connectorCategory === undefined ||
          port.connectorType === undefined,
      ),
    )
  )
    return null
  return { format: 'schematic-device-library', version: 1, ...snapshot }
}

const bundledLibrary = parseLibraryDocument(bundledCatalog)
if (!bundledLibrary) throw new Error('Libreria inclusa non valida')
let currentLibrary: LibraryDocument = bundledLibrary
let pending: Promise<LibraryDocument> | undefined

export const getSharedLibrary = () => currentLibrary

// Compare content regardless of JSON property order, including imported projects.
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical)
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, item]) => [key, canonical(item)]),
    )
  return value
}
const same = (a: unknown, b: unknown) =>
  JSON.stringify(canonical(a)) === JSON.stringify(canonical(b))
const snapshotOf = (library: LibrarySnapshot): LibrarySnapshot => ({
  categories: library.categories,
  deviceList: library.deviceList,
})

function mergeEntries<T extends { id: string }>(
  local: T[],
  base: T[],
  latest: T[],
  keep = new Set<string>(),
): T[] {
  const locals = new Map(local.map((entry) => [entry.id, entry]))
  const bases = new Map(base.map((entry) => [entry.id, entry]))
  const latestIds = new Set(latest.map((entry) => entry.id))
  const result: T[] = []
  for (const entry of latest) {
    const own = locals.get(entry.id)
    const previous = bases.get(entry.id)
    if (own) result.push(previous && same(own, previous) ? entry : own)
    else if (!previous) result.push(entry)
    // Missing local entries that existed in the baseline are project deletions.
  }
  for (const entry of local) {
    if (
      !latestIds.has(entry.id) &&
      (!bases.has(entry.id) ||
        !same(entry, bases.get(entry.id)) ||
        keep.has(entry.id))
    )
      result.push(entry)
  }
  return result
}

export function applySharedLibrary(
  state: ProjectState,
  latest: LibrarySnapshot,
): ProjectState {
  const base = state.library ?? bundledLibrary!
  const usedDevices = new Set(state.nodes.map((node) => node.deviceId))
  let deviceList = mergeEntries(
    state.deviceList,
    base.deviceList,
    latest.deviceList,
    usedDevices,
  )
  // Pin old definitions when an upstream port change would break an existing cable.
  const validIds = new Set(
    cleanConnections({ ...state, deviceList }).map(
      (connection) => connection.id,
    ),
  )
  const pinnedNodes = new Set(
    state.connections
      .filter((connection) => !validIds.has(connection.id))
      .flatMap((connection) => [connection.from.nodeId, connection.to.nodeId]),
  )
  const pinnedDevices = new Set(
    state.nodes
      .filter((node) => pinnedNodes.has(node.id))
      .map((node) => node.deviceId),
  )
  const originals = new Map(
    state.deviceList.map((device) => [device.id, device]),
  )
  deviceList = deviceList.map((device) =>
    pinnedDevices.has(device.id) ? originals.get(device.id)! : device,
  )
  const categories = mergeEntries(
    state.categories,
    base.categories,
    latest.categories,
    new Set(deviceList.map((device) => device.category)),
  )
  // An overridden device can still belong to a category removed upstream or locally.
  for (const device of deviceList) {
    if (!categories.some((category) => category.id === device.category)) {
      const category = state.categories.find(
        (entry) => entry.id === device.category,
      )
      if (category) categories.push(category)
    }
  }
  const library = structuredClone(snapshotOf(latest))
  if (
    same(state.library, library) &&
    same(state.categories, categories) &&
    same(state.deviceList, deviceList)
  )
    return state
  return {
    ...state,
    categories: structuredClone(categories),
    deviceList: structuredClone(deviceList),
    library,
  }
}

type LibraryBridge = {
  postMessage: (message: {
    action: 'load' | 'save' | 'fetch'
    value?: string
    fresh?: boolean
  }) => Promise<string | null>
}
function nativeLibrary(): LibraryBridge {
  const bridge = (
    window as unknown as {
      webkit?: { messageHandlers?: { librarySync?: LibraryBridge } }
    }
  ).webkit?.messageHandlers?.librarySync
  if (!bridge)
    throw new Error('Sincronizzazione libreria macOS non disponibile')
  return bridge
}
function parseText(text: string): LibraryDocument {
  if (new TextEncoder().encode(text).byteLength > LIBRARY_MAX_BYTES)
    throw new LibraryFormatError()
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    throw new LibraryFormatError()
  }
  const library = parseLibraryDocument(value)
  if (!library) throw new LibraryFormatError()
  return library
}

export async function initializeLibraryCache() {
  try {
    const cached = isDesktop
      ? await nativeLibrary().postMessage({ action: 'load' })
      : window.localStorage.getItem(LIBRARY_CACHE_KEY)
    if (cached) currentLibrary = parseText(cached)
  } catch {
    // Missing, damaged or inaccessible cache: start immediately with bundled data.
  }
}

async function fetchLibrary(fresh: boolean): Promise<LibraryDocument> {
  let text: string
  if (isDesktop) {
    const value = await nativeLibrary().postMessage({ action: 'fetch', fresh })
    if (!value) throw new Error('Libreria non disponibile')
    text = value
  } else {
    const response = await fetch(fresh ? LIBRARY_LATEST_URL : LIBRARY_URL, {
      cache: 'no-store',
      ...(fresh
        ? { headers: { Accept: 'application/vnd.github.raw+json' } }
        : {}),
      signal: AbortSignal.timeout(10_000),
    })
    if (!response.ok) throw new Error('Libreria non disponibile')
    if (Number(response.headers.get('content-length')) > LIBRARY_MAX_BYTES)
      throw new Error('Libreria troppo grande')
    text = await response.text()
  }
  return parseText(text)
}

export function refreshSharedLibrary(fresh = false): Promise<LibraryDocument> {
  if (pending) return pending
  pending = (async () => {
    let library: LibraryDocument
    try {
      library = await fetchLibrary(fresh)
    } catch (error) {
      // The API is authoritative on manual refresh; a malformed latest file must
      // never be hidden by an older valid CDN copy. Network failures can fall back.
      if (fresh && error instanceof LibraryFormatError) throw error
      library = await fetchLibrary(!fresh)
    }
    currentLibrary = library
    try {
      const value = JSON.stringify(library)
      if (isDesktop)
        await nativeLibrary().postMessage({ action: 'save', value })
      else window.localStorage.setItem(LIBRARY_CACHE_KEY, value)
    } catch {
      // Cache failures must not prevent editing or a valid in-memory update.
    }
    return library
  })().finally(() => {
    pending = undefined
  })
  return pending
}
