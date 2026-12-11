import { test } from 'node:test'
import assert from 'node:assert/strict'
import bundled from '../../public/library.json' with { type: 'json' }
import {
  applySharedLibrary,
  getSharedLibrary,
  initializeLibraryCache,
  LIBRARY_CACHE_KEY,
  LIBRARY_URL,
  LIBRARY_LATEST_URL,
  LibraryFormatError,
  parseLibraryDocument,
  refreshSharedLibrary,
} from '../../src/lib/library'
import {
  createDefaultProject,
  parseProject,
  projectFile,
} from '../../src/lib/project'

const catalog = () => structuredClone(parseLibraryDocument(bundled)!)
const device = (state: ReturnType<typeof createDefaultProject>) =>
  state.deviceList[0]

test('shared catalog validates format, categories, IDs and complete ports', () => {
  assert.ok(parseLibraryDocument(bundled))
  const invalid = catalog()
  invalid.deviceList[0].category = 'missing'
  const duplicate = catalog()
  duplicate.deviceList.push(duplicate.deviceList[0])
  const missingPort = structuredClone(bundled)
  Reflect.deleteProperty(missingPort.deviceList[0].outputs[0], 'connectorType')
  for (const value of [
    null,
    {},
    { ...bundled, version: 2 },
    invalid,
    duplicate,
    missingPort,
  ])
    assert.equal(parseLibraryDocument(value), null)
})

test('updates untouched definitions and adds devices while retaining project overrides and deletions', () => {
  const state = createDefaultProject()
  const remote = catalog()
  state.deviceList[1].name = 'Camera temporanea'
  const removed = state.deviceList.splice(2, 1)[0]
  state.categories[0].label = 'Camere del progetto'
  remote.deviceList[0].name = 'Camera aggiornata'
  remote.deviceList[1].name = 'Modifica centrale'
  remote.deviceList.push({ ...remote.deviceList[0], id: 'camera-new' })
  remote.categories[0].label = 'Nuova categoria centrale'
  const next = applySharedLibrary(state, remote)
  assert.equal(device(next).name, 'Camera aggiornata')
  assert.equal(next.deviceList[1].name, 'Camera temporanea')
  assert.ok(next.deviceList.some((d) => d.id === 'camera-new'))
  assert.ok(!next.deviceList.some((d) => d.id === removed.id))
  assert.equal(next.categories[0].label, 'Camere del progetto')
  assert.equal(applySharedLibrary(next, remote), next)
  assert.deepEqual(next.nodes, state.nodes)
})

test('project overrides and baseline survive export, import and successive updates', () => {
  const state = createDefaultProject()
  device(state).outputs[0].label = 'Porta solo per questo show'
  const first = catalog()
  first.deviceList[1].name = 'Prima revisione'
  const saved = parseProject(
    JSON.parse(JSON.stringify(projectFile(applySharedLibrary(state, first)))),
  )!
  const second = catalog()
  second.deviceList[0].outputs[0].label = 'Porta centrale'
  second.deviceList[1].name = 'Seconda revisione'
  const next = applySharedLibrary(saved, second)
  assert.equal(device(next).outputs[0].label, 'Porta solo per questo show')
  assert.equal(next.deviceList[1].name, 'Seconda revisione')
})

test('legacy projects migrate conservatively and preserve customized devices', () => {
  const legacy = createDefaultProject()
  delete legacy.library
  device(legacy).name = 'Personalizzazione precedente'
  const latest = catalog()
  latest.deviceList[0].name = 'Camera nuova'
  latest.deviceList[1].name = 'Aggiornamento disponibile'
  const next = applySharedLibrary(parseProject(legacy)!, latest)
  assert.equal(device(next).name, 'Personalizzazione precedente')
  assert.equal(next.deviceList[1].name, 'Aggiornamento disponibile')
  assert.ok(next.library)
})

test('upstream removals retain used devices and custom categories, remove unused originals', () => {
  const state = createDefaultProject()
  state.nodes = [{ id: 'camera', deviceId: device(state).id, x: 24, y: 24 }]
  state.deviceList.push({
    id: 'custom',
    name: 'Custom',
    category: 'custom-cat',
    inputs: [],
    outputs: [],
  })
  state.categories.push({ id: 'custom-cat', label: 'Progetto' })
  const remote = catalog()
  const unused = remote.deviceList.splice(1, 1)[0]
  remote.deviceList.shift()
  const next = applySharedLibrary(state, remote)
  assert.ok(next.deviceList.some((d) => d.id === state.nodes[0].deviceId))
  assert.ok(!next.deviceList.some((d) => d.id === unused.id))
  assert.ok(next.deviceList.some((d) => d.id === 'custom'))
  assert.ok(next.categories.some((c) => c.id === 'custom-cat'))
  assert.ok(parseProject(next))
})

test('incompatible upstream port changes preserve connected definitions and cables', () => {
  const state = createDefaultProject()
  state.nodes = [
    { id: 'camera', deviceId: device(state).id, x: 24, y: 24 },
    { id: 'converter', deviceId: 'sdi-hdmi-converter', x: 480, y: 24 },
  ]
  state.connections = [
    {
      id: 'cable',
      from: { nodeId: 'camera', portId: 'sdi-out', kind: 'output' },
      to: { nodeId: 'converter', portId: 'sdi-in', kind: 'input' },
    },
  ]
  const remote = catalog()
  remote.deviceList[0].outputs = []
  const next = applySharedLibrary(state, remote)
  assert.deepEqual(device(next), device(state))
  assert.deepEqual(next.connections, state.connections)
  assert.deepEqual(parseProject(next)!.connections, state.connections)
})

test('default projects own independent device data and baseline snapshots', () => {
  const fromShared = createDefaultProject(catalog())
  assert.deepEqual(parseProject(fromShared), fromShared)
  assert.ok(!('format' in fromShared))
  const first = createDefaultProject()
  const second = createDefaultProject()
  device(first).outputs[0].label = 'Local edit'
  assert.notEqual(
    device(first).outputs[0].label,
    device(second).outputs[0].label,
  )
  assert.notEqual(
    device(first).outputs[0].label,
    first.library!.deviceList[0].outputs[0].label,
  )
  assert.equal(parseProject({ ...first, library: { categories: null } }), null)
})

test('cache, refresh deduplication, offline failures and invalid remote data preserve the last valid catalog', async (t) => {
  const storage = new Map<string, string>()
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  t.after(() => {
    if (originalWindow)
      Object.defineProperty(globalThis, 'window', originalWindow)
    else Reflect.deleteProperty(globalThis, 'window')
  })
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      localStorage: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => {
          storage.set(key, value)
        },
      },
    },
  })
  const cached = catalog()
  cached.deviceList[0].name = 'Cached offline'
  storage.set(LIBRARY_CACHE_KEY, JSON.stringify(cached))
  await initializeLibraryCache()
  assert.equal(getSharedLibrary().deviceList[0].name, 'Cached offline')
  const remote = catalog()
  remote.deviceList[0].name = 'Fresh online'
  const fetch = t.mock.method(
    globalThis,
    'fetch',
    async () => new Response(JSON.stringify(remote)),
  )
  const one = refreshSharedLibrary()
  const two = refreshSharedLibrary()
  assert.equal(one, two)
  await one
  assert.equal(fetch.mock.callCount(), 1)
  assert.equal(
    JSON.parse(storage.get(LIBRARY_CACHE_KEY)!).deviceList[0].name,
    'Fresh online',
  )
  fetch.mock.mockImplementation(async () => {
    throw new Error('offline')
  })
  await assert.rejects(refreshSharedLibrary())
  assert.equal(getSharedLibrary().deviceList[0].name, 'Fresh online')
  fetch.mock.mockImplementation(async () => new Response('{"version":99}'))
  await assert.rejects(refreshSharedLibrary())
  assert.equal(getSharedLibrary().deviceList[0].name, 'Fresh online')
  storage.set(LIBRARY_CACHE_KEY, '{broken')
  await initializeLibraryCache()
  assert.equal(getSharedLibrary().deviceList[0].name, 'Fresh online')
})

test('manual refresh bypasses stale CDN data and invalid latest JSON cannot overwrite the valid catalog', async (t) => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  t.after(() => {
    if (originalWindow)
      Object.defineProperty(globalThis, 'window', originalWindow)
    else Reflect.deleteProperty(globalThis, 'window')
  })
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage: { setItem: () => {} } },
  })
  const latest = catalog()
  latest.deviceList[0].name = 'Catalogo corrente API'
  let invalidLatest = false
  const urls: string[] = []
  const fetch = t.mock.method(globalThis, 'fetch', async (url: string) => {
    urls.push(url)
    return new Response(
      url === LIBRARY_URL
        ? '{"deviceList":[},]}'
        : invalidLatest
          ? '{invalid'
          : JSON.stringify(latest),
    )
  })
  await refreshSharedLibrary()
  assert.deepEqual(urls, [LIBRARY_URL, LIBRARY_LATEST_URL])
  urls.length = 0
  await refreshSharedLibrary(true)
  assert.deepEqual(urls, [LIBRARY_LATEST_URL])
  assert.deepEqual(fetch.mock.calls.at(-1)!.arguments[1]?.headers, {
    Accept: 'application/vnd.github.raw+json',
  })
  invalidLatest = true
  urls.length = 0
  await assert.rejects(refreshSharedLibrary(true), LibraryFormatError)
  assert.deepEqual(urls, [LIBRARY_LATEST_URL])
  assert.equal(getSharedLibrary().deviceList[0].name, 'Catalogo corrente API')
})
