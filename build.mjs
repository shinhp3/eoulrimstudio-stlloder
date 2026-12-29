import { build } from 'esbuild'
import { readFile, writeFile } from 'node:fs/promises'

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8')
async function bundle(name, define = {}) {
  const { outputFiles } = await build({
    entryPoints: ['src/' + name + '.js'],
    bundle: true,
    write: false,
    format: 'iife',
    minify: true,
    target: 'es2021',
    charset: 'utf8',
    define,
    legalComments: 'none',
  })
  return outputFiles[0].text
}
const worker = await bundle('worker')
const app = await bundle('app', { WORKER_CODE: JSON.stringify(worker) })
const css = await read('src/style.css')
const licenses = await Promise.all(
  ['three', 'three-mesh-bvh'].map((pkg) => read('node_modules/' + pkg + '/LICENSE')),
)
const html = (await read('src/page.html'))
  .replace('<!-- style -->', () => '<style>' + css + '</style>')
  .replace(
    '<!-- app -->',
    () =>
      '<!--\n' +
      licenses.join('\n') +
      '\n-->\n<script>' +
      app.replaceAll(/<\/script/gi, '<\\/script') +
      '</script>',
  )
await writeFile('index.html', html)
