export function download(name, blob) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10000)
}

// Draw immediately after the WebGL frame so the browser can release its
// drawing buffer normally. Keep all report content local, including the STL.
export function saveImage({ snapshot, name, params, report, won }) {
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
    value('dims') +
      '   ·   배율 ' +
      params.scale +
      '%' +
      (value('repair') ? '   ·   분석용 면 연결 보정' : ''),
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
  const show = report.pieces > 1 && el('seams').getAttribute('aria-pressed') === 'true'
  text(show ? '예상 분할선' : '원형', 83, 279, 19, muted, 600)
  text('석고몰드 예상 피스 수', 56, 800, 31, ink, 700)
  text(value('pieces'), 1024, 800, 38, green, 700, 'right')
  if (report.pieces > 1) {
    box(56, 850, 49, 5, '#076c65')
    text(show ? '예상 분할선 표시' : '예상 분할선 숨김', 120, 861, 24, green, 600)
  }
  text(value('moldNote'), 56, report.pieces > 1 ? 927 : 886, 23, muted)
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
  const warning = value('sizeAlert')
  const basis = value('warning')
  text(
    basis || '석고몰드 제작비, 후가공, 배송비를 제외한 출력 추정 금액입니다.',
    56,
    1285,
    21,
    basis ? green : muted,
    600,
  )
  text(
    warning || '실제 출력 전 슬라이서에서 확인하고 분할선, 마찰, 수축을 별도로 검토하세요.',
    56,
    1327,
    21,
    warning ? '#a14121' : muted,
  )
  canvas.toBlob((blob) => {
    if (blob) download(name.replace(/\.stl$/i, '') + '-원형분석.png', blob)
  }, 'image/png')
}
