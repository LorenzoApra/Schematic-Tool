import { test, expect, type Page } from '@playwright/test'
import catalog from '../../public/library.json' with { type: 'json' }
import { createDefaultProject, projectFile } from '../../src/lib/project'
import { LIBRARY_URL, LIBRARY_LATEST_URL } from '../../src/lib/library'

async function checkCables(page: Page, count: number) {
  await expect(page.locator('.cable-group')).toHaveCount(count)
  await expect
    .poll(async () =>
      page.locator('.cable-group').evaluateAll((groups) => {
        const paths = groups.map((group) =>
          JSON.parse(group.getAttribute('data-route')!),
        ) as { x: number; y: number }[][]
        if (paths.some((path) => path.length < 2)) return 'missing route'
        const segments = paths.flatMap((path, cable) =>
          path.slice(1).map((b, i) => ({ a: path[i], b, cable })),
        )
        for (let i = 0; i < segments.length; i++)
          for (let j = i + 1; j < segments.length; j++) {
            const a = segments[i],
              b = segments[j]
            if (a.cable === b.cable || (a.a.y === a.b.y) !== (b.a.y === b.b.y))
              continue
            const horizontal = a.a.y === a.b.y
            const gap = Math.abs(horizontal ? a.a.y - b.a.y : a.a.x - b.a.x)
            const overlap =
              Math.min(
                Math.max(
                  horizontal ? a.a.x : a.a.y,
                  horizontal ? a.b.x : a.b.y,
                ),
                Math.max(
                  horizontal ? b.a.x : b.a.y,
                  horizontal ? b.b.x : b.b.y,
                ),
              ) -
              Math.max(
                Math.min(
                  horizontal ? a.a.x : a.a.y,
                  horizontal ? a.b.x : a.b.y,
                ),
                Math.min(
                  horizontal ? b.a.x : b.a.y,
                  horizontal ? b.b.x : b.b.y,
                ),
              )
            if (gap < 7.999 && overlap > 0.0001)
              return `overlap ${a.cable}/${b.cable}`
          }
        return 'separate'
      }),
    )
    .toBe('separate')
  await expect(page.locator('.routing-warning')).toHaveCount(0)
}

test('camera cables remain separate after dragging, port filtering, collapsing, zoom and auto-layout', async ({
  page,
}, info) => {
  await page.route(
    (url) => url.href === LIBRARY_URL || url.href === LIBRARY_LATEST_URL,
    (route) => route.fulfill({ json: catalog }),
  )
  await page.setViewportSize({ width: 1800, height: 1100 })
  await page.emulateMedia({ colorScheme: 'dark' })
  const state = createDefaultProject()
  state.projectTitle = 'Regressione corsie SDI'
  state.nodes = [
    ...Array.from({ length: 8 }, (_, i) => ({
      id: `camera-${i}`,
      deviceId: 'panasonic-Aw-UE80',
      x: 274,
      y: 64 + i * 350,
      customName: `Camera ${i + 1}`,
    })),
    {
      id: 'switch',
      deviceId: 'tebe-constellation-2me',
      x: 1234,
      y: 64,
      customName: 'Switch camere',
    },
  ]
  state.connections = state.nodes.slice(0, 8).map((node, i) => ({
    id: `cable-${i}`,
    from: { nodeId: node.id, portId: 'sdi-out', kind: 'output' },
    to: { nodeId: 'switch', portId: `sdi-in-${i + 1}`, kind: 'input' },
  }))
  await page.goto('./')
  await page.getByLabel('Importa progetto JSON').setInputFiles({
    name: 'routing.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(projectFile(state))),
  })
  await checkCables(page, 8)
  await page
    .getByRole('button', { name: 'Adatta lo schema allo schermo' })
    .click()
  await page.screenshot({ path: info.outputPath('separate-cables.png') })
  const header = page.locator('[data-node-id="switch"] .node-header')
  await header.focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowDown')
  await checkCables(page, 8)
  await page.getByRole('checkbox', { name: 'Solo porte collegate' }).check()
  await checkCables(page, 8)
  await page.getByLabel('Mostra porte di Switch camere').selectOption('output')
  await checkCables(page, 8)
  await page.getByLabel('Mostra porte di Switch camere').selectOption('all')
  await page
    .getByRole('button', { name: 'Comprimi Switch camere', exact: true })
    .click()
  await page
    .getByRole('button', { name: 'Comprimi Camera 1', exact: true })
    .click()
  await checkCables(page, 8)
  await page.getByRole('button', { name: 'Aumenta zoom', exact: true }).click()
  await checkCables(page, 8)
  await page
    .getByRole('button', { name: 'Espandi Switch camere', exact: true })
    .click()
  await page.getByRole('checkbox', { name: 'Solo porte collegate' }).uncheck()
  await page
    .getByRole('button', { name: 'Ordina per flusso', exact: true })
    .click()
  await checkCables(page, 8)
})

test('overlapping machines show an actionable warning and retain the cable in the project', async ({
  page,
}) => {
  await page.route(
    (url) => url.href === LIBRARY_URL || url.href === LIBRARY_LATEST_URL,
    (route) => route.fulfill({ json: catalog }),
  )
  const state = createDefaultProject()
  state.nodes = [
    { id: 'camera', deviceId: 'panasonic-Aw-UE80', x: 64, y: 64 },
    { id: 'switch', deviceId: 'tebe-constellation-2me', x: 300, y: 64 },
  ]
  state.connections = [
    {
      id: 'cable',
      from: { nodeId: 'camera', portId: 'sdi-out', kind: 'output' },
      to: { nodeId: 'switch', portId: 'sdi-in-1', kind: 'input' },
    },
  ]
  await page.goto('./')
  await page.getByLabel('Importa progetto JSON').setInputFiles({
    name: 'overlapping.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(projectFile(state))),
  })
  await expect(page.locator('.routing-warning')).toContainText(
    'Spazio insufficiente per 1 cavo',
  )
  await expect(page.locator('.connection-line')).toHaveAttribute('d', '')
  await page
    .getByRole('button', { name: 'Apri patch list', exact: true })
    .click()
  await expect(page.locator('tbody tr')).toHaveCount(1)
  await page.getByRole('button', { name: 'Schema', exact: true }).click()
  await page
    .getByRole('button', { name: 'Ordina per flusso', exact: true })
    .click()
  await checkCables(page, 1)
})
