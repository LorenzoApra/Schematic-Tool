import { test, expect } from '@playwright/test'
import bundled from '../../public/library.json' with { type: 'json' }
import { LIBRARY_URL, LIBRARY_LATEST_URL } from '../../src/lib/library'
import { LIBRARY_CACHE_KEY, parseLibraryDocument } from '../../src/lib/library'
import { createDefaultProject } from '../../src/lib/project'
import { STORAGE_KEY } from '../../src/lib/storage'

// Exercise the shared-file contract without depending on the live repository.
test('GitHub updates preserve edits made in the editor, exported projects and offline cache', async ({
  page,
}) => {
  const remote = structuredClone(bundled)
  let offline = false
  await page.route(
    (url) => url.href === LIBRARY_URL || url.href === LIBRARY_LATEST_URL,
    (route) =>
      offline
        ? route.abort('internetdisconnected')
        : route.fulfill({ json: remote }),
  )
  await page.goto('./')
  const status = page.getByLabel('Stato libreria condivisa')
  await expect(status).toHaveText('Libreria condivisa aggiornata')
  await page.getByRole('button', { name: 'Gestisci libreria' }).click()
  const camera = page.locator('.manager-device').filter({
    has: page.locator('.manager-row-main > span', {
      hasText: 'Panasonic AW-UE80',
    }),
  })
  await camera
    .getByRole('button', { name: 'Mostra porte', exact: true })
    .click()
  await camera
    .locator('.port-row')
    .filter({ hasText: 'SDI Out (' })
    .getByRole('button', { name: 'Modifica', exact: true })
    .click()
  await camera
    .getByRole('textbox', { name: 'Nome porta', exact: true })
    .fill('SDI temporanea')
  await camera.getByRole('button', { name: 'Salva', exact: true }).click()
  remote.deviceList[0].outputs[0].label = 'SDI centrale'
  remote.deviceList[1].name = 'Camera GitHub aggiornata'
  await page
    .getByRole('button', { name: 'Aggiorna libreria', exact: true })
    .click()
  await expect(status).toHaveText('Libreria condivisa aggiornata')
  await expect(camera).toContainText('SDI temporanea')
  await expect(page.getByRole('dialog')).toContainText(
    'Camera GitHub aggiornata',
  )
  await page.getByRole('button', { name: 'Chiudi', exact: true }).click()
  const download = page.waitForEvent('download')
  await page
    .getByRole('button', { name: 'Esporta progetto', exact: true })
    .click()
  const { readFile } = await import('node:fs/promises')
  const exported = JSON.parse(
    await readFile((await (await download).path())!, 'utf8'),
  )
  expect(
    exported.state.deviceList[0].outputs.find(
      (port: { id: string }) => port.id === 'sdi-out',
    ).label,
  ).toBe('SDI temporanea')
  expect(exported.state.library.deviceList[0].outputs[0].label).toBe(
    'SDI centrale',
  )
  await expect
    .poll(() =>
      page.evaluate(
        (key) =>
          JSON.parse(localStorage.getItem(key) || 'null')?.deviceList[1]?.name,
        STORAGE_KEY,
      ),
    )
    .toBe('Camera GitHub aggiornata')
  offline = true
  await page.reload()
  await expect(status).toContainText('Libreria offline')
  await page.getByRole('button', { name: 'Gestisci libreria' }).click()
  await expect(page.getByRole('dialog')).toContainText(
    'Camera GitHub aggiornata',
  )
  await camera
    .getByRole('button', { name: 'Mostra porte', exact: true })
    .click()
  await expect(camera).toContainText('SDI temporanea')
  // Reconnection synchronizes automatically without clearing project edits.
  offline = false
  remote.deviceList[1].name = 'Camera dopo riconnessione'
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await expect(status).toHaveText('Libreria condivisa aggiornata')
  await expect(page.getByRole('dialog')).toContainText(
    'Camera dopo riconnessione',
  )
  await expect(camera).toContainText('SDI temporanea')
})

test('invalid upstream data leaves the bundled library and project usable', async ({
  page,
}) => {
  await page.route(
    (url) => url.href === LIBRARY_URL || url.href === LIBRARY_LATEST_URL,
    (route) =>
      route.fulfill({
        json: { format: 'schematic-device-library', version: 99 },
      }),
  )
  await page.goto('./')
  await expect(page.getByLabel('Stato libreria condivisa')).toContainText(
    'file JSON su GitHub non è valido',
  )
  await page
    .getByRole('button', { name: 'Esplora uno schema di esempio' })
    .click()
  await expect(page.locator('.device-node')).toHaveCount(3)
  await expect(page.locator('.connection-line')).toHaveCount(2)
})

test('manual refresh adds Cinema 4D from the current revision while the CDN is stale and preserves project devices', async ({
  page,
}) => {
  const stale = structuredClone(bundled)
  stale.deviceList = stale.deviceList.filter(
    (device) => device.id !== 'dji-cinema-4d',
  )
  const project = createDefaultProject(parseLibraryDocument(stale)!)
  project.deviceList.push({
    id: 'temporary-device',
    name: 'Dispositivo provvisorio',
    category: 'telecamere',
    inputs: [],
    outputs: [],
  })
  await page.addInitScript(
    ({ state, cache, storageKey, cacheKey }) => {
      localStorage.setItem(storageKey, JSON.stringify(state))
      localStorage.setItem(cacheKey, JSON.stringify(cache))
    },
    {
      state: project,
      cache: stale,
      storageKey: STORAGE_KEY,
      cacheKey: LIBRARY_CACHE_KEY,
    },
  )
  await page.route(LIBRARY_URL, (route) => route.fulfill({ json: stale }))
  await page.route(LIBRARY_LATEST_URL, (route) =>
    route.fulfill({ json: bundled }),
  )
  await page.goto('./')
  await expect(page.getByLabel('Stato libreria condivisa')).toHaveText(
    'Libreria condivisa aggiornata',
  )
  await page.getByLabel('Cerca nella libreria').fill('cinema')
  await expect(page.getByRole('button', { name: /DJI Cinema 4D/ })).toHaveCount(
    0,
  )
  await page.getByRole('button', { name: 'Gestisci libreria' }).click()
  await page
    .getByRole('button', { name: 'Aggiorna libreria', exact: true })
    .click()
  await expect(page.getByRole('dialog')).toContainText('DJI Cinema 4D')
  await page.getByRole('button', { name: 'Chiudi', exact: true }).click()
  await expect(
    page.getByRole('button', { name: /DJI Cinema 4D/ }),
  ).toBeVisible()
  await page.getByLabel('Cerca nella libreria').fill('provvisorio')
  await expect(
    page.getByRole('button', { name: /Dispositivo provvisorio/ }),
  ).toBeVisible()
})
