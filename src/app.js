import './icons.js'
import { download, saveImage } from './export.js'
import { viewer } from './viewer.js'
import { defaults, estimate } from './quote.js'
import { MAX_BYTES } from './model.js'

const $ = (id) => document.getElementById(id)
const put = (id, txt) => ($(id).textContent = txt)
const fmt = (n, digits = 1) => n.toLocaleString('ko-KR', { maximumFractionDigits: digits })
const won = (n) => fmt(n) + '원'
const pct = (n) => (n > 0 && n < 0.001 ? '<0.1%' : fmt(n * 100) + '%')
const duration = (m) => (m >= 60 ? Math.floor(m / 60) + '시간 ' : '') + (m % 60) + '분'
const setPressed = (button, value) => button.setAttribute('aria-pressed', String(value))
let options = { axis: 2, sign: 1, split: false, draft: 2, omitBase: true }
let params = { ...defaults }
let name = '골 화병.stl',
  stats,
  report,
  worker,
  busy = false,
  toastTimer
const url = URL.createObjectURL(new Blob([WORKER_CODE], { type: 'text/javascript' }))
const scene = viewer($('canvas'), $('axes'), pick, clearPick)
let probeId = 0,
  cutAxis = 1,
  cutSign = 1
function clearPick() {
  probeId++
  $('pin').hidden = $('inspect').hidden = true
}
function pick(face, point) {
  if (busy || !worker) return
  worker.postMessage({ action: 'probe', face, point, options, id: ++probeId })
}
function showProbe({ kind, angle, height, distance }) {
  const mm = (value) => fmt((value * params.scale) / 100, 2) + ' mm'
  const messages = {
    base: ['검사 제외 · 접촉면', '일체형의 바닥 접촉면으로 설정된 곳입니다.'],
    clear: ['간섭 미검출', '이 지점에서는 분리 방향으로 걸리는 면을 찾지 못했습니다.'],
    reverse: [
      '언더컷 의심 · 역경사',
      '석고를 ' + dirLabel() + '로 빼면 이 면에 걸립니다. 분리 방향을 바꾸거나 분할을 검토하세요.',
    ],
    blocked: [
      '언더컷 의심 · 가려짐',
      '분리 경로 ' + mm(distance || 0) + ' 앞에서 다른 면과 만납니다. 분할 위치를 확인하세요.',
    ],
    shallow: ['경사 부족', '분리 방향에 가까이 평행합니다. 마찰을 줄일 수 있게 경사를 늘려 보세요.'],
  }
  const color =
    kind === 'shallow' ? '#9d6100' : kind === 'blocked' || kind === 'reverse' ? '#b93823' : 'var(--green)'
  $('pin').style.background = $('kind').style.color = color
  put('kind', messages[kind][0])
  put(
    'pointInfo',
    '높이 ' + mm(Math.max(0, height)) + (angle == null ? '' : ' · 경사 ' + fmt(angle, 2) + '°'),
  )
  put('pointReason', messages[kind][1])
  $('pin').hidden = $('inspect').hidden = false
}
$('dismiss').onclick = clearPick
function updateCut() {
  if (!stats) return
  const fraction = Number($('cutRange').value) / 100
  const extent = stats.dims[cutAxis]
  scene.cut($('section').hidden ? null : cutAxis, cutSign, (fraction - 0.5) * extent)
  put('cutPosition', 'XYZ'[cutAxis] + ' ' + fmt((fraction * extent * params.scale) / 100) + ' mm')
  ;[...$('cutAxis').children].forEach((b, i) => setPressed(b, i === cutAxis))
}
function section(active) {
  $('section').hidden = !active
  setPressed($('slice'), active)
  if (active) {
    cutAxis = 1
    cutSign = 1
    $('cutRange').value = 50
  }
  updateCut()
}
$('slice').onclick = () => section($('section').hidden)
$('endSlice').onclick = () => section(false)
$('flip').onclick = () => {
  cutSign *= -1
  updateCut()
}
$('cutRange').oninput = updateCut
;[...$('cutAxis').children].forEach(
  (b, i) =>
    (b.onclick = () => {
      cutAxis = i
      updateCut()
    }),
)

function notify(message) {
  put('toast', message)
  $('toast').hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => ($('toast').hidden = true), 5500)
}
function lock(active) {
  busy = active
  if (active) clearPick()
  $('busy').hidden = !active
  $('compare').disabled = active || !stats
  $('saveImage').disabled = active || !report
  for (const button of document.querySelectorAll(
    '#directions button,#split button,#save,#upload,#reload,#locate,.gear,#regions button',
  ))
    button.disabled = active
  if (!active) {
    $('locate').disabled = !report?.groupCount
    $('save').disabled = !report
  }
}
function mode(heat) {
  setPressed($('plain'), !heat)
  setPressed($('heat'), heat)
  scene.mode(heat)
}
function dirLabel(axis = options.axis, sign = options.sign, split = options.split) {
  return (split ? '±' : sign === 1 ? '+' : '−') + 'XYZ'[axis]
}
let comparisonId = 0
$('compare').onclick = () => {
  const id = ++comparisonId
  const current = worker,
    dialog = $('comparison')
  const entries = []
  $('rows').replaceChildren()
  for (const split of [false, true])
    for (const axis of [0, 1, 2])
      for (const sign of split ? [1] : [1, -1]) {
        const next = { ...options, split, axis, sign }
        const row = document.createElement('button')
        row.className = 'compareRow'
        const label = dirLabel(axis, sign, split)
        setPressed(row, label === dirLabel())
        for (const txt of [split ? '2분할' : '일체형', label, '…', '…']) {
          const cell = document.createElement('span')
          cell.textContent = txt
          row.append(cell)
        }
        row.disabled = true
        row.onclick = () => {
          dialog.close()
          scene.fit()
          analyze(next)
        }
        entries.push({ next, row, label })
        $('rows').append(row)
      }
  let index = 0
  function request() {
    put('compareStatus', '면적 계산 중 · ' + index + ' / 9')
    current.postMessage({ id, action: 'compare', options: entries[index].next })
  }
  function receive({ data }) {
    if (data.action !== 'compare' || data.id !== id || !dialog.open) return
    if (data.error) {
      put('compareStatus', '비교할 수 없습니다. ' + data.error)
      return
    }
    const { row } = entries[index]
    const { risk, shallow, inspected } = data.summary
    entries[index].risk = inspected ? risk : Infinity
    row.children[2].textContent = inspected ? pct(risk) : '—'
    row.children[3].textContent = inspected ? pct(shallow) : '—'
    row.disabled = false
    if (++index < entries.length) return request()
    const best = Math.min(...entries.map((e) => e.risk))
    const lowest = entries.filter((e) => Number.isFinite(e.risk) && Math.abs(e.risk - best) < 1e-6)
    for (const entry of lowest) entry.row.classList.add('lowest')
    put(
      'compareStatus',
      lowest.length
        ? '의심 면적 비율이 가장 낮은 방향은 ' + lowest.map((e) => e.label).join(', ') + '입니다.'
        : '검사할 표면이 없습니다.',
    )
  }
  dialog.addEventListener('close', () => current.removeEventListener('message', receive), { once: true })
  current.addEventListener('message', receive)
  dialog.showModal()
  request()
}
function directions() {
  ;[...$('split').children].forEach((b, i) => setPressed(b, Boolean(i) === options.split))
  $('directions').replaceChildren()
  for (const axis of [0, 1, 2])
    for (const sign of options.split ? [1] : [1, -1]) {
      const b = document.createElement('button')
      b.textContent = dirLabel(axis, sign)
      setPressed(b, axis === options.axis && (sign === options.sign || options.split))
      b.onclick = () => analyze({ ...options, axis, sign })
      $('directions').append(b)
    }
}
function unfold(active) {
  $('locate').setAttribute('aria-expanded', String(active))
  $('regions').hidden = !active
}
function showRegions() {
  const list = $('regions')
  const note = document.createElement('p')
  note.textContent = '바닥에서 잰 높이 · 의심 면적이 큰 순서' + (report.groupCount > 12 ? ' (상위 12곳)' : '')
  list.replaceChildren(note)
  report.regions.forEach(({ low, high, focus, area }, i) => {
    const b = document.createElement('button')
    const a = document.createElement('span')
    const c = document.createElement('span')
    a.textContent =
      String(i + 1).padStart(2, '0') +
      '　' +
      fmt((low * params.scale) / 100) +
      ' – ' +
      fmt((high * params.scale) / 100) +
      ' mm'
    c.textContent = pct(area / report.inspected)
    b.append(a, c)
    b.onclick = () => {
      mode(true)
      section(false)
      scene.focus(focus)
      for (const row of list.querySelectorAll('button')) setPressed(row, row === b)
      if (innerWidth <= 900) $('viewport').scrollIntoView({ block: 'center', behavior: 'smooth' })
    }
    list.append(b)
  })
}
function printQuote() {
  if (!stats) return
  const result = estimate(stats, params)
  put('dims', stats.dims.map((d) => fmt((d * params.scale) / 100, 2)).join(' × ') + ' mm')
  put('preset', 'PLA · ' + params.layer + ' mm · 채움 ' + params.infill + '%')
  put('total', result ? fmt(result.total) : '견적 보류')
  if (result) {
    const unit = document.createElement('small')
    unit.textContent = '원'
    $('total').append(unit)
  }
  put(
    'breakdown',
    result
      ? '재료비 ' + won(result.material) + '  +  출력비 ' + won(result.machine)
      : '닫힌 입체로 수정한 후 다시 불러오세요.',
  )
  put('time', result ? duration(result.minutes) : '—')
  put('grams', result ? fmt(result.grams) + ' g' : '—')
  put('layers', result ? '총 ' + fmt(result.layers) + '층' : '')
  put('length', result ? fmt(result.meters) + ' m' : '')
  const span = (Math.max(...stats.dims) * params.scale) / 100
  const warning =
    span > 256 || (stats.dims[2] * params.scale) / 100 > 250
      ? 'X1 Carbon 기본 프로필의 256 × 256 × 250 mm 범위를 넘습니다. 분할 작업이나 배율 조정이 필요할 수 있습니다.'
      : span < 2
        ? '모델이 2 mm보다 작습니다. STL 단위와 출력 배율을 확인하세요.'
        : ''
  put('sizeAlert', warning)
  $('sizeAlert').hidden = !warning
  showRegions()
}
function display() {
  directions()
  put('name', name)
  $('name').title = name
  $('repair').hidden = !stats.joined
  put('repair', stats.joined ? '분석용 복사본에서 이음새 정점 ' + fmt(stats.joined) + '개 연결' : '')
  put('risk', pct(report.risk))
  put('shallow', pct(report.shallow))
  put('angle', options.draft ? ' ' + options.draft + '° 미만' : '표시 끔')
  $('riskBar').style.width = report.risk * 100 + '%'
  $('draftBar').style.width = report.shallow * 100 + '%'
  const warning = stats.badEdges || !stats.volume
  $('warning').hidden = !warning
  put(
    'warning',
    warning ? '열린 면 또는 연결 오류가 있어 분석이 부정확할 수 있습니다. 견적은 계산하지 않습니다.' : '',
  )
  put('number', report.groupCount ? '의심 구간 ' + fmt(report.groupCount) + '곳 보기' : '의심 구간 미검출')
  unfold(false)
  printQuote()
}
function run(action, buffer, next, fileName) {
  const load = action === 'load'
  const current = load ? new Worker(url) : worker
  const fail = (message) => {
    if (load) current.terminate()
    lock(false)
    notify(message)
  }
  current.onmessage = ({ data }) => {
    if (data.action === 'compare') return
    if (data.action === 'probe') {
      if (data.id === probeId && data.detail) showProbe(data.detail)
      return
    }
    if (data.error) return fail(data.error)
    if (load) {
      worker?.terminate()
      worker = current
      name = fileName || '골 화병.stl'
      stats = data.stats
      section(false)
      $('demo').hidden = Boolean(fileName)
      scene.setModel(data.p, stats, !fileName)
      params.scale = 100
    }
    options = next
    report = data.report
    scene.paint(report.flags)
    mode(true)
    display()
    lock(false)
  }
  current.onerror = () => fail('분석을 완료할 수 없어요. 메쉬를 단순화한 뒤 다시 시도해 주세요.')
  current.postMessage({ action, buffer, options: next }, buffer ? [buffer] : [])
}
async function load(file) {
  if (busy) return
  if (file && !/\.stl$/i.test(file.name)) return notify('STL 파일을 선택해 주세요.')
  if (file?.size > MAX_BYTES) return notify('64 MB 이하의 STL 파일을 선택해 주세요.')
  lock(true)
  try {
    run('load', file ? await file.arrayBuffer() : null, options, file?.name)
  } catch {
    lock(false)
    notify('파일을 열 수 없어요. 파일과 브라우저 설정을 확인하세요.')
  }
}
function analyze(next) {
  if (!worker || busy) return
  lock(true)
  run('analyze', null, next)
}
$('upload').onclick = () => $('file').click()
$('file').onchange = (e) => {
  if (e.target.files[0]) load(e.target.files[0])
  e.target.value = ''
}
$('reload').onclick = () => {
  $('help').close()
  load()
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
$('heat').onclick = () => mode(true)
$('fit').onclick = () => {
  section(false)
  scene.fit()
}
$('plus').onclick = () => scene.zoom(1.25)
$('minus').onclick = () => scene.zoom(0.8)
$('expand').onclick = () => $('viewport').classList.toggle('big')
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') $('viewport').classList.remove('big')
})
$('locate').onclick = () => unfold($('regions').hidden)
;[...$('split').children].forEach(
  (b, i) => (b.onclick = () => analyze({ ...options, split: !!i, sign: i ? 1 : options.sign })),
)

function fillForm(values) {
  for (const [key, value] of Object.entries(values)) $('printForm').elements[key].value = value
}
for (const b of document.querySelectorAll('[data-dialog]'))
  b.onclick = () => {
    fillForm(params)
    $('moldForm').elements.draft.value = options.draft
    $('moldForm').elements.omitBase.checked = options.omitBase
    $(b.dataset.dialog).showModal()
  }
for (const b of document.querySelectorAll('[data-close]')) b.onclick = () => b.closest('dialog').close()
$('moldForm').onsubmit = (e) => {
  e.preventDefault()
  const form = e.target.elements
  $('moldSettings').close()
  analyze({ ...options, draft: Number(form.draft.value), omitBase: form.omitBase.checked })
}
$('reset').onclick = () => fillForm(defaults)
$('printForm').onsubmit = (e) => {
  e.preventDefault()
  for (const [key, value] of new FormData(e.target)) params[key] = Number(value)
  $('printSettings').close()
  updateCut()
  printQuote()
}
$('saveImage').onclick = () =>
  saveImage({ snapshot: scene.snapshot, name, direction: dirLabel(), options, params, report, fmt, pct, won })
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
    '석고몰드 분석',
    (options.split ? '2분할' : '일체형') +
      ' ' +
      dirLabel() +
      (!options.split && options.omitBase ? ' (바닥 접촉면 제외)' : ''),
    '언더컷 의심 ' +
      pct(report.risk) +
      ' · 경사 부족 ' +
      pct(report.shallow) +
      ' (기준 ' +
      options.draft +
      '°)',
    '의심 구간 ' + report.groupCount + '곳 · 바닥에서 잰 높이, 검사 면적 대비 비율 (상위 12곳)',
    ...report.regions.map(
      ({ low, high, area }, i) =>
        i +
        1 +
        '. ' +
        fmt((low * params.scale) / 100) +
        ' ~ ' +
        fmt((high * params.scale) / 100) +
        ' mm · ' +
        pct(area / report.inspected),
    ),
    '표면 표본 검사로 실제 분할선, 마찰, 수축을 검토해야 합니다.',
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
    result
      ? duration(result.minutes) + ' · ' + fmt(result.grams) + ' g · ' + fmt(result.meters) + ' m'
      : '견적 보류',
    $('breakdown').textContent,
    '합계 ' + $('total').textContent,
    $('sizeAlert').textContent,
    '출력 전용 추정치입니다. 실제 슬라이싱, 후처리, 석고몰드 제작비 및 배송비는 포함하지 않습니다.',
  ]
  download(
    name.replace(/\.stl$/i, '') + '-원형분석.txt',
    new Blob(['\ufeff', lines.join('\r\n')], { type: 'text/plain;charset=utf-8' }),
  )
}
directions()
load()
