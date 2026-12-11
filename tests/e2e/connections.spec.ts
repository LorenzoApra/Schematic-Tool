import catalog from '../../public/library.json' with { type: 'json' }
import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { LIBRARY_URL, LIBRARY_LATEST_URL } from '../../src/lib/library'
import { createDefaultProject, projectFile } from '../../src/lib/project'

test.beforeEach(async ({ page }) => {
  await page.route(
    (url) => url.href === LIBRARY_URL || url.href === LIBRARY_LATEST_URL,
    (route) => route.fulfill({ json: catalog }),
  )
})

async function setup(page: Page) {
  const state = createDefaultProject()
  state.nodes = [
    { id: 'camera', deviceId: 'panasonic-Aw-UE80', x: 48, y: 96 },
    { id: 'switch', deviceId: 'tebe-constellation-2me', x: 1008, y: 96 },
  ]
  await page.goto('./')
  await page.getByLabel('Importa progetto JSON').setInputFiles({
    name: 'connection-test.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(projectFile(state))),
  })
  await expect(page.locator('.device-node')).toHaveCount(2)
}
const port = (
  page: Page,
  node: string,
  id: string,
  kind?: 'input' | 'output',
) =>
  page.locator(
    `.port-button[data-node-id="${node}"][data-port-id="${id}"]${kind ? `[data-port-kind="${kind}"]` : ''}`,
  )

test('mismatched ports automatically add a converter as one undoable operation, including input-first selection', async ({
  page,
}) => {
  await setup(page)
  await port(page, 'switch', 'sdi-in-1').click()
  await port(page, 'camera', 'hdmi-out').click()
  await expect(page.locator('.device-node')).toHaveCount(3)
  await expect(page.locator('.connection-line')).toHaveCount(2)
  await expect
    .poll(() =>
      page
        .locator('.cable-group')
        .evaluateAll((elements) =>
          elements.every(
            (el) => JSON.parse(el.getAttribute('data-route')!).length > 1,
          ),
        ),
    )
    .toBe(true)
  await expect(
    page.getByRole('status').filter({ hasText: 'Aggiunto HDMI' }),
  ).toBeVisible()
  const rectangles = await page
    .locator('.device-node')
    .evaluateAll((elements) =>
      elements.map((el) => {
        const n = el as HTMLElement
        return {
          x: n.offsetLeft,
          y: n.offsetTop,
          width: n.offsetWidth,
          height: n.offsetHeight,
        }
      }),
    )
  for (let i = 0; i < rectangles.length; i++)
    for (let j = i + 1; j < rectangles.length; j++) {
      const a = rectangles[i],
        b = rectangles[j]
      expect(
        a.x < b.x + b.width &&
          a.x + a.width > b.x &&
          a.y < b.y + b.height &&
          a.y + a.height > b.y,
      ).toBe(false)
    }
  await page.getByRole('button', { name: 'Annulla', exact: true }).click()
  await expect(page.locator('.device-node')).toHaveCount(2)
  await expect(page.locator('.connection-line')).toHaveCount(0)
  await page.getByRole('button', { name: 'Ripristina', exact: true }).click()
  await expect(page.locator('.device-node')).toHaveCount(3)
  await expect(page.locator('.connection-line')).toHaveCount(2)
  await page.reload()
  await expect(page.locator('.device-node')).toHaveCount(3)
  await expect(page.locator('.connection-line')).toHaveCount(2)
  await page.getByRole('button', { name: 'Materiali', exact: true }).click()
  await expect(page.locator('tbody')).toContainText('HDMI --> SDI Converter')
})

test('cable text persists on the diagram, through undo, reload and project import, and is included in reports', async ({
  page,
}, info) => {
  await page.goto('./')
  await page
    .getByRole('button', { name: 'Esplora uno schema di esempio' })
    .click()
  await page.locator('.connection-hit').first().focus()
  await page.keyboard.press('Enter')
  await page
    .getByRole('button', {
      name: 'Modifica testo del collegamento',
      exact: true,
    })
    .click()
  const dialog = page.getByRole('dialog', { name: 'Testo del collegamento' })
  await dialog.getByLabel('Testo sul cavo').fill('Programma A')
  await dialog.getByRole('button', { name: 'Salva testo' }).click()
  await expect(page.locator('.cable-caption')).toHaveCount(1)
  await expect(page.locator('.cable-caption')).toContainText('Programma A')
  await page.getByRole('button', { name: 'Annulla', exact: true }).click()
  await expect(page.locator('.cable-caption')).toHaveCount(0)
  await page.getByRole('button', { name: 'Ripristina', exact: true }).click()
  await expect(page.locator('.cable-caption')).toContainText('Programma A')
  await expect(
    page.getByText('Salvato su questo browser', { exact: true }),
  ).toBeVisible()
  await page.reload()
  await expect(page.locator('.cable-caption')).toContainText('Programma A')
  await page.locator('.cable-caption').click()
  await expect(dialog.getByLabel('Testo sul cavo')).toHaveValue('Programma A')
  await dialog.getByLabel('Testo sul cavo').fill('Modifica non salvata')
  await page.keyboard.press('Escape')
  await expect(page.locator('.cable-caption')).toContainText('Programma A')
  await page
    .getByRole('button', { name: 'Chiudi dettaglio collegamento' })
    .click()
  await page
    .getByRole('button', { name: 'Adatta lo schema allo schermo' })
    .click()
  await page.screenshot({ path: info.outputPath('cable-text.png') })
  let downloadPromise = page.waitForEvent('download')
  await page
    .getByRole('button', { name: 'Esporta progetto', exact: true })
    .click()
  const content = await readFile(
    (await (await downloadPromise).path())!,
    'utf8',
  )
  expect(JSON.parse(content).state.connections[0].label).toBe('Programma A')
  await page.getByLabel('Importa progetto JSON').setInputFiles({
    name: 'labeled.json',
    mimeType: 'application/json',
    buffer: Buffer.from(content),
  })
  await expect(page.locator('.cable-caption')).toContainText('Programma A')
  downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'PDF', exact: true }).click()
  const pdf = await readFile((await (await downloadPromise).path())!, 'latin1')
  expect(pdf).toContain('Programma A')
  await page.getByRole('button', { name: 'Patch list', exact: true }).click()
  await page.getByLabel('Cerca nella lista').fill('Programma A')
  await expect(page.locator('tbody tr')).toHaveCount(1)
  downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Esporta CSV' }).click()
  const csv = await readFile((await (await downloadPromise).path())!, 'utf8')
  expect(csv).toContain('"Testo"')
  expect(csv).toContain('"Programma A"')
  await page.getByRole('button', { name: 'Modifica testo C01' }).click()
  await dialog.getByLabel('Testo sul cavo').fill('')
  await dialog.getByRole('button', { name: 'Salva testo' }).click()
  await page.getByRole('button', { name: 'Schema', exact: true }).click()
  await expect(page.locator('.cable-caption')).toHaveCount(0)
})

test('missing converters leave the project untouched and occupied ports cannot trigger insertion', async ({
  page,
}) => {
  await setup(page)
  // There is no HDMI -> optical converter in this catalog.
  await port(page, 'camera', 'hdmi-out').click()
  await port(page, 'switch', 'optical-1', 'input').click()
  await expect(
    page
      .getByRole('status')
      .filter({ hasText: 'Nessun convertitore compatibile' }),
  ).toBeVisible()
  await expect(page.locator('.device-node')).toHaveCount(2)
  await expect(page.locator('.connection-line')).toHaveCount(0)
  await page
    .getByRole('button', { name: 'Annulla collegamento', exact: true })
    .click()
  await port(page, 'camera', 'sdi-out').click()
  await port(page, 'switch', 'sdi-in-1').click()
  await expect(page.locator('.connection-line')).toHaveCount(1)
  await port(page, 'camera', 'hdmi-out').click()
  await port(page, 'switch', 'sdi-in-1').click()
  await expect(
    page.getByRole('status').filter({ hasText: 'già collegata' }),
  ).toBeVisible()
  await expect(page.locator('.device-node')).toHaveCount(2)
  await expect(page.locator('.connection-line')).toHaveCount(1)
})
