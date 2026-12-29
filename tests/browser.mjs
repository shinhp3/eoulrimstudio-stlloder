import { chromium } from 'playwright-core'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { BoxGeometry } from 'three'

function cube() {
  const vertices = new BoxGeometry(20, 20, 20).toNonIndexed().attributes.position.array
  const buffer = Buffer.alloc(84 + 12 * 50)
  buffer.writeUInt32LE(12, 80)
  for (let i = 0; i < vertices.length; i++)
    buffer.writeFloatLE(vertices[i], 96 + 50 * Math.floor(i / 9) + 4 * (i % 9))
  return buffer
}
const url = new URL('../index.html', import.meta.url).href
for (const cpu of [false, true]) {
  const browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || 'chrome',
    headless: true,
    args: cpu ? ['--disable-webgl'] : ['--enable-unsafe-swiftshader'],
  })
  try {
    const errors = [],
      requests = []
    const page = await browser.newPage({
      viewport: cpu ? { width: 375, height: 812 } : { width: 1366, height: 820 },
    })
    page.setDefaultTimeout(15000)
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (e) => {
      if (e.type() === 'error') errors.push(e.text())
    })
    page.on('request', (r) => {
      if (/^https?:/.test(r.url())) requests.push(r.url())
    })
    const at = (sel) => page.locator(sel).first()
    const done = () => at('#busy').waitFor({ state: 'hidden' })
    const read = (sel) => at(sel).innerText()
    const click = (sel) => at(sel).click()
    const download = async (sel) => {
      const waiting = page.waitForEvent('download')
      await click(sel)
      return readFile(await (await waiting).path())
    }
    const upload = async (buffer, name) => {
      await at('#file').setInputFiles({ name, buffer, mimeType: 'application/octet-stream' })
      await done()
    }
    await page.goto(url)
    await done()
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
    assert.equal(await read('#number'), '의심 구간 2곳 보기')
    await click('#canvas canvas')
    await at('#inspect').waitFor()
    await click('#dismiss')
    await click('#slice')
    await click('#cutAxis button:last-child')
    await at('#cutRange').press('ArrowRight')
    assert.match(await read('#cutPosition'), /Z 60/)
    await click('#fit')
    await click('#locate')
    await click('#regions button')
    await at('#inspect').waitFor()
    await click('#fit')
    await click('#plain')
    await click('#heat')
    const png = await download('#saveImage')
    assert.equal(png.subarray(1, 4).toString(), 'PNG')
    assert.ok(png.length > 20000)
    const quote = await read('#total')
    await click('#compare')
    await at('#rows button:last-child:enabled').waitFor()
    assert.equal(await page.locator('#rows button').count(), 9)
    const best = await read('#rows button.lowest span:nth-child(3)')
    await click('#rows button.lowest')
    await done()
    assert.equal(await read('#risk'), best)
    assert.equal(await read('#total'), quote)
    await click('#price .gear')
    await at('[name=hourly]').fill('3000')
    await click('#printForm .primary')
    assert.notEqual(await read('#total'), quote)
    await upload(cube(), '큐브.stl')
    assert.equal(await read('#name'), '큐브.stl')
    assert.equal(await read('#risk'), '0%')
    assert.equal(await read('#dims'), '20 × 20 × 20 mm')
    const txt = (await download('#save')).toString()
    assert.match(txt, /큐브.stl/)
    assert.match(txt, /3,000원\/시간/)
    await upload(Buffer.from('bad'), 'bad.stl')
    assert.equal(await read('#name'), '큐브.stl')
    await upload(
      Buffer.from(
        'solid x\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 10 0 0\nvertex 0 10 0\nendloop\nendfacet\nendsolid x',
      ),
      '열림.stl',
    )
    assert.equal(await read('#total'), '견적 보류')
    assert.deepEqual(requests, [])
    assert.deepEqual(errors, [])
    console.log('Browser checks passed: ' + (cpu ? 'mobile viewport without WebGL' : 'desktop'))
  } finally {
    await browser.close()
  }
}
