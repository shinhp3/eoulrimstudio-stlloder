import { parseSTL, prepare } from './model.js'
import { estimateMold } from './partition.js'
import { seamSegments } from './seams.js'

self.onmessage = ({ data: buffer }) => {
  let model
  try {
    model = prepare(parseSTL(buffer))
  } catch (error) {
    self.postMessage({ error: error.message })
    return
  }
  // A failure to identify a split must not discard readable geometry or
  // its print estimate. Only expose multi-piece plans with visible seams.
  const { p, stats } = model
  let report = { pieces: null }
  let lines = new Float32Array()
  try {
    const plan = estimateMold(model)
    lines = seamSegments(model, plan)
    if (plan.pieces === 1 || lines.length)
      report = {
        pieces: plan.pieces,
        approximate: plan.approximate,
        flat: plan.flat,
        multiple: plan.multiple,
      }
  } catch (error) {
    console.warn('몰드 분할을 계산할 수 없습니다.', error)
  }
  self.postMessage({ stats, report, p, lines }, [p.buffer, lines.buffer])
}
