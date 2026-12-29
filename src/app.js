import './icons.js'
import { download, saveImage } from './export.js'
import { viewer } from './viewer.js'
import { defaults, estimate } from './quote.js'
import { MAX_BYTES } from './model.js'

const $ = (id) => document.getElementById(id)
const put = (id, txt) => ($(id).textContent = txt)
const fmt = (n, digits = 1) => n.toLocaleString('ko-KR', { maximumFractionDigits: digits })
const won = (n) => fmt(n) + '원'
const duration = (m) => (m >= 60 ? Math.floor(m / 60) + '시간 ' : '') + (m % 60) + '분'
const setPressed = (button, value) => button.setAttribute('aria-pressed', String(value))

const params = { ...defaults }
let name = '',
  stats = null,
  report = null,
  scene = null,
  worker = null,
  busy = false,
  toastTimer,
  requestId = 0
const url = URL.createObjectURL(new Blob([WORKER_CODE], { type: 'text/javascript' }))
const notice = '피스 수와 분할선은 예상입니다. 주입구 위치와 제작 방식에 따라 달라질 수 있습니다.'

function notify(message) {
  put('toast', message)
  $('toast').hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => ($('toast').hidden = true), 6000)
}
function lock(active) {
  busy = active
  $('busy').hidden = !active
  $('workspace').setAttribute('aria-busy', String(active))
  for (const el of document.querySelectorAll('#upload,#choose,#clear,#exports button,#price button'))
    el.disabled = active
}
function workspace(ready) {
  $('welcome').hidden = ready
  for (const id of ['viewport', 'results', 'clear', 'controlsHint']) $(id).hidden = !ready
  document.body.classList.toggle('loaded', ready)
}
function mode(show) {
  const hasLines = report?.pieces > 1
  $('modes').hidden = !hasLines
  $('legend').hidden = !hasLines
  setPressed($('plain'), !show)
  setPressed($('seams'), show)
  put('lineStatus', show ? '표시 중' : '숨김')
  scene.mode(hasLines && show)
}
function moldNote() {
  if (!report.pieces) return '이 형상은 분할선을 특정하기 어렵습니다. 원형과 출력 견적을 확인하세요.'
  if (report.flat) return '평평한 면 한쪽에 석고를 뜨는 경우를 가정했습니다. 예상 분할선이 없습니다.'
  if (report.pieces === 1)
    return stats.badEdges
      ? '열린 표면을 기준으로 한 피스로 예상해 분할선이 없습니다.'
      : '한 피스로 예상해 분할선이 없습니다. 실제 제작 방식에 따라 추가 피스가 필요할 수 있습니다.'
  if (report.multiple) return '분리된 표면을 한 원형으로 보고 예상했습니다. 제작 전에 피스 구성을 확인하세요.'
  if (stats.badEdges)
    return '열린 면을 포함해 분할을 예상했습니다. 실제 제작 시 피스 수와 선의 위치가 달라질 수 있습니다.'
  if (report.approximate)
    return '복잡한 형상이라 추가 피스가 필요할 수 있습니다. 표시된 수와 분할선은 참고용 예상입니다.'
  return notice
}
function showPlan() {
  const pieces = report.pieces
  put('pieces', pieces ? '예상 ' + pieces + '피스' : '별도 검토 필요')
  $('pieces').classList.toggle('unknown', !pieces)
  put('moldNote', moldNote())
  mode(pieces > 1)
}
function printQuote() {
  if (!stats) return
  const result = estimate(stats, params)
  const thickness = fmt(result.wallThickness, 2) + ' mm'
  const assumption = result.shell
    ? '표면적과 벽 두께 ' + thickness + '로 계산했습니다. 내부 채움은 제외했습니다.'
    : stats.patch
      ? '작은 틈을 메운 것으로 가정해 출력량을 계산했습니다.'
      : ''
  $('warning').hidden = !assumption
  put('warning', assumption)
  $('printForm').elements.infill.disabled = result.shell
  $('shellHint').hidden = !result.shell
  put('dims', stats.dims.map((d) => fmt((d * params.scale) / 100, 2)).join(' × ') + ' mm')
  put(
    'preset',
    'PLA · ' + params.layer + ' mm · ' + (result.shell ? '벽 ' + thickness : '채움 ' + params.infill + '%'),
  )
  put('total', fmt(result.total))
  const unit = document.createElement('small')
  unit.textContent = '원'
  $('total').append(unit)
  put('breakdown', '재료비 ' + won(result.material) + '  +  출력비 ' + won(result.machine))
  put('time', duration(result.minutes))
  put('grams', fmt(result.grams) + ' g')
  put('layers', '총 ' + fmt(result.layers) + '층')
  put('length', fmt(result.meters) + ' m')
  const span = (Math.max(...stats.dims) * params.scale) / 100
  const warning =
    span > 256 || (stats.dims[2] * params.scale) / 100 > 250
      ? 'X1 Carbon 기본 프로필의 256 × 256 × 250 mm 범위를 넘습니다. 분할 작업이나 배율 조정이 필요할 수 있습니다.'
      : span < 2
        ? '모델이 2 mm보다 작습니다. STL 단위와 출력 배율을 확인하세요.'
        : ''
  put('sizeAlert', warning)
  $('sizeAlert').hidden = !warning
}

function display(fileName, data) {
  workspace(true)
  scene ??= viewer($('canvas'), $('axes'))
  scene.setModel(data.p, data.stats, data.lines)
  name = fileName
  stats = data.stats
  report = data.report
  params.scale = 100
  put('name', name)
  $('name').title = name
  const repaired = stats.joined || stats.splits || stats.flipped
  $('repair').hidden = !repaired
  put('repair', repaired ? '분석용 복사본에서 면 연결을 보정했습니다.' : '')
  showPlan()
  printQuote()
}
function stop() {
  requestId++
  worker?.terminate()
  worker = null
  lock(false)
}
function clear() {
  stop()
  scene?.clear()
  $('viewport').classList.remove('big')
  name = ''
  report = stats = null
  $('file').value = ''
  $('toast').hidden = true
  for (const id of [
    'name',
    'dims',
    'repair',
    'pieces',
    'moldNote',
    'warning',
    'total',
    'time',
    'grams',
    'layers',
    'length',
    'breakdown',
    'sizeAlert',
    'preset',
  ])
    put(id, '')
  $('name').title = ''
  workspace(false)
  $('choose').focus()
}
async function load(file) {
  if (!file || busy) return
  if (!/\.stl$/i.test(file.name)) return notify('STL 파일을 선택해 주세요.')
  if (file.size > MAX_BYTES) return notify('64 MB 이하의 STL 파일을 선택해 주세요.')
  $('toast').hidden = true
  const id = ++requestId
  lock(true)
  const fail = (message) => {
    if (requestId !== id) return
    stop()
    if (!stats) workspace(false)
    notify(message + (stats ? ' 이전 원형을 유지합니다.' : ''))
  }
  try {
    const buffer = await file.arrayBuffer()
    if (id !== requestId) return
    worker = new Worker(url)
    worker.onmessage = ({ data }) => {
      if (id !== requestId) return
      if (data.error) return fail(data.error)
      try {
        display(file.name, data)
        stop()
      } catch (err) {
        console.error(err)
        fail('미리보기를 만들 수 없습니다. 브라우저 설정을 확인해 주세요.')
      }
    }
    worker.onerror = () => fail('분석을 완료할 수 없습니다. 메쉬를 단순화한 뒤 다시 시도해 주세요.')
    worker.postMessage(buffer, [buffer])
  } catch {
    fail('파일을 열 수 없습니다. 파일과 브라우저 설정을 확인해 주세요.')
  }
}
$('upload').onclick = $('choose').onclick = () => $('file').click()
$('clear').onclick = clear
$('cancel').onclick = stop
$('file').onchange = (e) => {
  load(e.target.files[0])
  e.target.value = ''
}
window.addEventListener('dragover', (e) => {
  e.preventDefault()
  if (!busy) $('drop').hidden = false
})
window.addEventListener('dragleave', (e) => {
  if (!e.relatedTarget) $('drop').hidden = true
})
window.addEventListener('drop', (e) => {
  e.preventDefault()
  $('drop').hidden = true
  if (e.dataTransfer.files.length !== 1) return notify('STL 파일을 한 개씩 놓아주세요.')
  load(e.dataTransfer.files[0])
})

$('plain').onclick = () => mode(false)
$('seams').onclick = () => mode(true)
$('fit').onclick = () => scene.fit()
$('plus').onclick = () => scene.zoom(1.25)
$('minus').onclick = () => scene.zoom(0.8)
$('expand').onclick = () => $('viewport').classList.toggle('big')
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') $('viewport').classList.remove('big')
})
function fillForm(values) {
  for (const [key, value] of Object.entries(values)) $('printForm').elements[key].value = value
}
for (const b of document.querySelectorAll('[data-dialog]'))
  b.onclick = () => {
    fillForm(params)
    $(b.dataset.dialog).showModal()
  }
for (const b of document.querySelectorAll('[data-close]')) b.onclick = () => b.closest('dialog').close()
$('reset').onclick = () => fillForm(defaults)
$('printForm').onsubmit = (e) => {
  e.preventDefault()
  for (const [key, value] of new FormData(e.target)) params[key] = Number(value)
  $('printSettings').close()
  printQuote()
}

$('saveImage').onclick = () => saveImage({ snapshot: scene.snapshot, name, params, report, won })
$('save').onclick = () => {
  const result = estimate(stats, params)
  const lines = [
    '어울림 스튜디오 · 원형 분석실',
    name,
    new Date().toLocaleString('ko-KR'),
    '크기 XYZ  ' + $('dims').textContent + ' (배율 ' + params.scale + '%)',
    '삼각형 ' + fmt(stats.count) + '개',
    $('repair').textContent,
    $('warning').textContent,
    '석고몰드 예상 피스 수  ' + $('pieces').textContent,
    report.pieces > 1 ? '예상 분할선 위치는 3D 화면에서 확인하세요.' : '',
    $('moldNote').textContent,
    '',
    '예상 출력 견적',
    $('preset').textContent +
      ' · 벽 ' +
      params.walls +
      '개 · ' +
      params.speed +
      ' mm/s · 추가 ' +
      params.extra +
      '%',
    'PLA ' + won(params.kg) + '/kg · 출력 ' + won(params.hourly) + '/시간',
    duration(result.minutes) + ' · ' + fmt(result.grams) + ' g · ' + fmt(result.meters) + ' m',
    $('breakdown').textContent,
    '합계 ' + $('total').textContent,
    $('sizeAlert').textContent,
    '원형 출력비 추정치입니다. 지지대, 후가공, 석고몰드 제작비 및 배송비는 포함하지 않습니다.',
  ]
  download(
    name.replace(/\.stl$/i, '') + '-원형분석.txt',
    new Blob(['\ufeff', lines.filter(Boolean).join('\r\n')], { type: 'text/plain;charset=utf-8' }),
  )
}
workspace(false)
