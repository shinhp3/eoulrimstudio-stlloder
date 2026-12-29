export function download(name, blob) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10000)
}

// Draw immediately after the WebGL frame so the browser can release its
// drawing buffer normally. Keep all report content local, including the STL.
export function saveImage({ snapshot, name, direction, options, params, report, fmt, pct, won }) {
  const canvas = document.createElement('canvas')
  canvas.width = 1080
  canvas.height = 1380
  const ctx = canvas.getContext('2d')
  const ink = '#172d26',
    green = '#146853',
    muted = '#51655e'
  const el = (id) => document.getElementById(id)
  const value = (id) => el(id).textContent
  const text = (message, x, y, size = 24, color = ink, weight = 500, align = 'left', max = 964) => {
    ctx.font = weight + ' ' + size + 'px "Malgun Gothic", "Apple SD Gothic Neo", sans-serif'
    ctx.textAlign = align
    ctx.fillStyle = color
    ctx.fillText(message, x, y, max)
  }
  const box = (x, y, w, h, color) => {
    ctx.fillStyle = color
    ctx.fillRect(x, y, w, h)
  }
  box(0, 0, 1080, 1380, 'white')
  box(0, 0, 1080, 14, green)
  text('어울림 스튜디오    /    원형 분석실', 56, 77, 25, green, 700)
  text(new Date().toLocaleDateString('ko-KR'), 1024, 77, 22, muted, 500, 'right')
  text(name.length > 46 ? name.slice(0, 40) + '… .stl' : name, 56, 151, 43, ink, 700)
  text(
    value('dims') + '   ·   ' + params.scale + '%   ·   ' + fmt(report.groupCount) + '개 의심 구간',
    56,
    199,
    23,
    muted,
  )
  box(56, 235, 968, 495, '#f2f4f1')
  const frame = snapshot()
  const scale = Math.min(968 / frame.width, 495 / frame.height)
  const w = frame.width * scale,
    h = frame.height * scale
  ctx.drawImage(frame, (1080 - w) / 2, 235 + (495 - h) / 2, w, h)
  const mode = el('heat').getAttribute('aria-pressed') === 'true' ? '언더컷' : '원형'
  text(
    mode + (el('section').hidden ? '' : ' · ' + value('cutPosition') + ' 단면'),
    83,
    279,
    19,
    muted,
    600,
    'left',
    350,
  )
  const point = el('inspect').hidden ? '' : value('kind') + '   ·   ' + value('pointInfo')
  if (point) {
    const pin = el('pin')
    ctx.beginPath()
    ctx.arc(
      (1080 - w) / 2 + (w * parseFloat(pin.style.left)) / 100,
      235 + (495 - h) / 2 + (h * parseFloat(pin.style.top)) / 100,
      8,
      0,
      Math.PI * 2,
    )
    ctx.fillStyle = pin.style.background
    ctx.fill()
    ctx.lineWidth = 3
    ctx.strokeStyle = 'white'
    ctx.stroke()
  }
  text('석고몰드 분석', 56, 794, 31, ink, 700)
  text(
    (options.split ? '2분할' : '일체형') +
      '   ' +
      direction +
      (!options.split && options.omitBase ? '   ·   바닥 접촉면 제외' : ''),
    1024,
    794,
    24,
    green,
    700,
    'right',
  )
  const risk = report.risk * 968
  box(56, 824, 968, 13, '#e7ebe8')
  box(56, 824, risk, 13, '#ea6049')
  box(56 + risk, 824, 968 * report.shallow, 13, '#edb345')
  text('언더컷 의심   ' + pct(report.risk), 56, 882, 26, '#b83b27', 700)
  text(
    '경사 부족   ' + pct(report.shallow) + '   (' + options.draft + '° 미만)',
    1024,
    882,
    26,
    '#915b12',
    700,
    'right',
  )
  const first = report.regions[0]
  const area = first
    ? '가장 넓은 의심 구간     바닥에서 ' +
      fmt((first.low * params.scale) / 100) +
      '–' +
      fmt((first.high * params.scale) / 100) +
      ' mm'
    : '현재 방향의 검사 표본에서 의심 구간 미검출'
  text(point || area, 56, 930, 23, muted)
  box(56, 973, 968, 2, '#e3e9e5')
  text('예상 출력 견적', 56, 1040, 31, ink, 700)
  text(value('total'), 1024, 1040, 40, green, 700, 'right', 570)
  text(
    value('time') + '   ·   PLA ' + value('grams') + '   ' + value('length'),
    56,
    1090,
    24,
    ink,
    600,
    'left',
    440,
  )
  text(value('breakdown'), 1024, 1090, 23, ink, 500, 'right', 500)
  text(
    value('preset') +
      '  ·  벽 ' +
      params.walls +
      '개  ·  ' +
      params.speed +
      ' mm/s  ·  추가 ' +
      params.extra +
      '%',
    56,
    1150,
    22,
    muted,
  )
  text(
    '재료 ' + won(params.kg) + '/kg  ·  출력 ' + won(params.hourly) + '/시간  ·  지지대 자동 계산 제외',
    56,
    1190,
    22,
    muted,
  )
  box(56, 1230, 968, 2, '#e3e9e5')
  const warning = value('warning') || value('sizeAlert')
  text(
    warning || '석고몰드 제작비, 후가공, 배송비를 제외한 출력 추정 금액입니다.',
    56,
    1285,
    21,
    warning ? '#a14121' : muted,
    600,
  )
  text('실제 출력 전 슬라이서에서 확인하고 분할선, 마찰, 수축을 별도로 검토하세요.', 56, 1327, 21, muted)
  canvas.toBlob((blob) => {
    if (blob) download(name.replace(/\.stl$/i, '') + '-원형분석.png', blob)
  }, 'image/png')
}
