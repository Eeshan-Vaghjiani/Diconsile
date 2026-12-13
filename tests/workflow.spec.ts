import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import * as XLSX from 'xlsx'

async function start(page: Page) {
  await page.goto('./')
  await expect(page.getByRole('heading', { name: 'Diconsile' })).toBeVisible()
}

async function fit(page: Page) {
  expect(await page.evaluate(() => document.body.scrollWidth <= window.innerWidth)).toBe(true)
}

async function exportSheet(page: Page, label: string) {
  await page.getByRole('button', { name: 'Export workbook' }).click()
  const event = page.waitForEvent('download')
  await page.getByRole('button', { name: label, exact: true }).click()
  const file = await event
  expect(file.suggestedFilename()).toContain('.xlsx')
  return XLSX.read(await readFile(await file.path()))
}

async function csv(page: Page, file: number, text: string) {
  await page.getByLabel(`Upload Excel File ${file}`).setInputFiles({
    name: `ledger${file}.csv`,
    mimeType: 'text/csv',
    buffer: Buffer.from(text),
  })
  await expect(page.getByText(`ledger${file}.csv`)).toBeVisible()
}

test('uploads both Excel examples, reconciles locally, reverses and exports a workbook', async ({
  page,
  baseURL,
}) => {
  const requests: string[] = []
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.protocol === 'blob:' && url.origin === new URL(baseURL!).origin) return
    const asset =
      url.href.startsWith(baseURL!) &&
      !url.search &&
      (url.href === baseURL || /\.(js|css|svg)$/.test(url.pathname))
    if (!asset || request.method() !== 'GET') requests.push(url.href)
  })
  await start(page)
  for (const n of [1, 2]) {
    await page
      .getByLabel(`Upload Excel File ${n}`)
      .setInputFiles(`public/examples/Diconsile-File-${n}.xlsx`)
    await expect(page.getByRole('region', { name: `Preview Excel File ${n}` })).toContainText(
      'Cedar & Finch',
    )
  }
  await fit(page)
  await page.getByRole('button', { name: 'Identifier + amount' }).click()
  await page.getByRole('button', { name: 'Reconcile', exact: true }).click()
  await expect(page.getByText('80%', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: /Missing from Main/ }).click()
  const grid = page.getByRole('region', { name: 'Missing from Main records' })
  await expect(grid).toContainText('Harborlight Books')
  await page.getByRole('button', { name: 'Swap direction' }).click()
  await expect(grid).toContainText('Willow & Co.')
  await expect(grid).not.toContainText('Harborlight Books')
  await expect(page.getByText('-366.80', { exact: true })).toBeVisible()
  await fit(page)
  const wb = await exportSheet(page, 'Complete workbook')
  expect(wb.SheetNames).toHaveLength(7)
  expect(wb.Sheets['Combined Records'].B11.v).toBe(1280.35)
  expect(wb.Sheets['Only in File 2'].D2.v).toBe('Harborlight Books')
  expect(errors).toEqual([])
  expect(requests).toEqual([])
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([])
  await page.reload()
  await expect(page.getByText('Browse files')).toHaveCount(2)
})

test('built-in sample, searchable and sortable totals, CSV, appearance and reset confirmation', async ({
  page,
}, info) => {
  await start(page)
  await fit(page)
  const capture = async (name: string) => {
    if (process.env.CAPTURE_DOCS && info.project.name === 'desktop') {
      await page.screenshot({ path: `docs/${name}.png`, fullPage: true, animations: 'disabled' })
    }
  }
  await capture('import')
  await page.getByRole('button', { name: 'Use sample data' }).click()
  await expect(page.getByText(/9 rows · 3 columns/)).toHaveCount(2)
  await page.getByRole('button', { name: 'Reconcile', exact: true }).click()
  await expect(page.getByText('80%')).toBeVisible()
  await capture('results')
  await page.getByRole('button', { name: /Combined Records/ }).click()
  const table = page.getByRole('region', { name: 'Combined Records records' })
  await expect(table.locator('tbody tr')).toHaveCount(10)
  await expect(table.locator('tfoot')).toContainText('23,884.40')
  await table.getByRole('button', { name: 'Total Balance' }).click()
  await expect(table.locator('tbody tr').first()).toContainText('Saffron Lane')
  await page.getByLabel('Search records').fill('cedar')
  await expect(table.locator('tbody tr')).toHaveCount(1)
  await expect(table.locator('tfoot')).toContainText('12,500.50')
  const request = page.waitForEvent('download')
  await page.getByRole('button', { name: 'CSV', exact: true }).click()
  const text = await readFile(await (await request).path(), 'utf8')
  expect(text).toContain('Cedar & Finch')
  expect(text).not.toContain('Willow & Co.')
  await page.getByRole('button', { name: 'Switch to dark mode' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.getByRole('button', { name: 'Reset session' }).click()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(table).toBeVisible()
  await page.getByRole('button', { name: 'Reset session' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Reset session' }).click()
  await expect(page.getByText('Browse files')).toHaveCount(2)
  await expect(page.getByText('Cedar & Finch')).toHaveCount(0)
})

test('reviews a discrepancy and maps a secondary column before updating the main sheet', async ({
  page,
}) => {
  await start(page)
  await csv(page, 1, 'Client,Amount,Note\nA,12.50,Main\nB,30,Main')
  await csv(page, 2, 'Name,Price,Memo\nB,30,Other\nA,25,Other\nC,19.25,Extra')
  await page.getByRole('button', { name: 'Identifier + amount' }).click()
  await page.getByRole('button', { name: 'Reconcile', exact: true }).click()
  await page.getByRole('button', { name: /Amount Discrepancies/ }).click()
  await page.getByLabel(/Review File 1 row/).selectOption('second')
  await page.getByRole('button', { name: /Combined Records/ }).click()
  await page.getByLabel('Map Note').selectOption('2')
  const updated = (await exportSheet(page, 'Updated main document')).Sheets['Updated main']
  expect(updated.B2.v).toBe(25)
  expect(updated.C4.v).toBe('Extra')
  expect(updated['!ref']).toBe('A1:C4')
})

test('drag and drop, header override, custom pairs, invalid data, filters and pagination', async ({
  page,
}) => {
  await start(page)
  const data =
    'Name,Amount,Order\n' + Array.from({ length: 12 }, (_, i) => `Alex,${i + 1},ref${i}`).join('\n')
  const transfer = await page.evaluateHandle((text) => {
    const dt = new DataTransfer()
    dt.items.add(new File([text], 'orders.csv', { type: 'text/csv' }))
    return dt
  }, `Overview\n${data}`)
  const first = page.getByRole('region', { name: 'Excel File 1', exact: true })
  await first.dispatchEvent('drop', { dataTransfer: transfer })
  await expect(first.getByLabel('Header row')).toHaveValue('2')
  await first.getByLabel('Header row').fill('1')
  await expect(first).toContainText('13 rows')
  await first.getByLabel('Header row').fill('2')
  await csv(page, 2, `${data}\nSam,oops,ref20`)
  await page.getByRole('button', { name: 'Custom', exact: true }).click()
  await page.getByLabel('File 1 key 1').selectOption('2')
  await page.getByLabel('File 2 key 1').selectOption('2')
  await page.getByRole('button', { name: 'Reconcile', exact: true }).click()
  await expect(
    page.getByRole('button', { name: /12Already reconciled|12 Already reconciled/ }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Next page' }).click()
  await expect(page.getByText('11–13 of 13')).toBeVisible()
  await page.getByLabel('Filter records').selectOption('Invalid')
  await expect(page.getByRole('cell', { name: 'Invalid amount' })).toBeVisible()
  await fit(page)
})
