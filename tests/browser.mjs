import { chromium } from 'playwright-core'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { BoxGeometry, CylinderGeometry, SphereGeometry } from 'three'
import { withCollapsedFace } from './fixture.js'

function binary(geometry = new BoxGeometry(20, 20, 20), transform = (p) => p) {
  const vertices = transform(geometry.toNonIndexed().attributes.position.array)
  const buffer = Buffer.alloc(84 + (vertices.length / 9) * 50)
  buffer.writeUInt32LE(vertices.length / 9, 80)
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
    const blank = async () => {
      assert.ok(await at('#welcome').isVisible())
      assert.ok(await at('#results').isHidden())
      assert.ok(await at('#viewport').isHidden())
      assert.equal(await at('#name').textContent(), '')
      assert.equal(await at('#pieces').textContent(), '')
      assert.equal(await at('#total').textContent(), '')
    }
    await blank()
    assert.equal(await page.locator('#canvas canvas').count(), 0)
    await upload(Buffer.from('bad'), 'bad.stl')
    await blank()
    const fileChooser = page.waitForEvent('filechooser')
    await click('#choose')
    await (
      await fileChooser
    ).setFiles({ name: '큐브.stl', buffer: binary(), mimeType: 'application/octet-stream' })
    await done()
    assert.equal(await read('#pieces'), '예상 2피스')
    assert.ok(await at('#welcome').isHidden())
    assert.equal(await read('#name'), '큐브.stl')
    assert.equal(await read('#dims'), '20 × 20 × 20 mm')
    assert.equal(await read('#lineStatus'), '표시 중')
    const quote = await read('#total')
    await click('#plain')
    assert.equal(await read('#lineStatus'), '숨김')
    const plain = await download('#saveImage')
    await click('#seams')
    const png = await download('#saveImage')
    assert.equal(png.subarray(1, 4).toString(), 'PNG')
    assert.ok(png.length > 20000)
    // Inspect the model area of the downloaded report, away from its legend.
    const seamPixels = (buf) =>
      page.evaluate(async (base64) => {
        const data = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
        const frame = await createImageBitmap(new Blob([data], { type: 'image/png' }))
        const canvas = document.createElement('canvas')
        canvas.width = frame.width
        canvas.height = frame.height
        const ctx = canvas.getContext('2d')
        ctx.drawImage(frame, 0, 0)
        const pixels = ctx.getImageData(230, 300, 620, 400).data
        let green = 0
        for (let i = 0; i < pixels.length; i += 4)
          if (pixels[i] < 85 && pixels[i + 1] > 80 && pixels[i + 1] > pixels[i] + 50 && pixels[i + 2] > 70)
            green++
        return green
      }, buf.toString('base64'))
    assert.equal(await seamPixels(plain), 0)
    assert.ok((await seamPixels(png)) > 50)
    await click('#fit')
    assert.equal(await read('#total'), quote)
    await click('#price .gear')
    await at('[name=hourly]').fill('3000')
    await click('#printForm .primary')
    assert.notEqual(await read('#total'), quote)
    const txt = (await download('#save')).toString()
    assert.match(txt, /큐브.stl/)
    assert.match(txt, /예상 2피스/)
    assert.match(txt, /예상 분할선/)
    assert.match(txt, /3,000원\/시간/)
    await upload(Buffer.from('bad'), 'bad.stl')
    assert.equal(await read('#name'), '큐브.stl')
    await upload(binary(undefined, withCollapsedFace), '이음새.stl')
    assert.equal(await read('#pieces'), '예상 2피스')
    assert.match(await read('#repair'), /보정/)
    assert.equal(await read('#lineStatus'), '표시 중')
    assert.ok(await at('#warning').isHidden())
    assert.match(await read('#total'), /[0-9]원/)
    await upload(
      binary(new SphereGeometry(25, 32, 32), (p) => p.slice(9)),
      '작은틈.stl',
    )
    assert.match(await read('#warning'), /작은 틈/)
    assert.equal(await read('#pieces'), '예상 2피스')
    assert.match(await read('#time'), /분/)
    await upload(
      binary(undefined, (p) => p.slice(18)),
      '열린원형.stl',
    )
    assert.equal(await read('#pieces'), '예상 2피스')
    assert.equal(await read('#lineStatus'), '표시 중')
    assert.ok((await seamPixels(await download('#saveImage'))) > 50)
    assert.match(await read('#warning'), /0\.84 mm/)
    assert.doesNotMatch(await read('#preset'), /채움/)
    const weight = await read('#grams')
    await click('#price .gear')
    assert.ok(await at('[name=infill]').isDisabled())
    await at('[name=walls]').fill('4')
    await click('#printForm .primary')
    assert.notEqual(await read('#grams'), weight)
    assert.match(await read('#warning'), /1\.68 mm/)
    const openText = (await download('#save')).toString()
    assert.match(openText, /1\.68 mm/)
    assert.doesNotMatch(openText, /보류|닫힌 입체|NaN|Infinity/)
    await upload(
      Buffer.from(
        'solid x\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 10 0 0\nvertex 0 10 0\nendloop\nendfacet\nendsolid x',
      ),
      '열림.stl',
    )
    assert.match(await read('#total'), /[0-9]원/)
    assert.equal(await read('#pieces'), '예상 1피스')
    assert.match(await read('#moldNote'), /평평한/)
    assert.ok(await at('#repair').isHidden())
    assert.ok(await at('#modes').isHidden())
    await click('#clear')
    await blank()
    const taper = binary(new CylinderGeometry(19, 30, 70, 40).rotateX(Math.PI / 2))
    await page.evaluate((bytes) => {
      const dt = new DataTransfer()
      dt.items.add(new File([new Uint8Array(bytes)], '원뿔대.stl'))
      window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt }))
    }, Array.from(taper))
    await done()
    assert.equal(await read('#pieces'), '예상 1피스')
    assert.ok(await at('#modes').isHidden())
    assert.match(await read('#moldNote'), /분할선이 없습니다/)
    assert.ok(await at('#warning').isHidden())
    await click('#price .gear')
    assert.ok(await at('[name=infill]').isEnabled())
    assert.equal(await at('[name=infill]').inputValue(), '15')
    await click('#printForm .primary')
    await page.reload()
    await blank()
    assert.deepEqual(requests, [])
    assert.deepEqual(errors, [])
    console.log('Browser checks passed: ' + (cpu ? 'mobile viewport without WebGL' : 'desktop'))
  } finally {
    await browser.close()
  }
}
