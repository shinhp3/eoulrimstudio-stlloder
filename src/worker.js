import { parseSTL, prepare } from './model.js'
import { estimateMold } from './partition.js'
import { seamSegments } from './seams.js'

self.onmessage = ({ data: buffer }) => {
  try {
    const model = prepare(parseSTL(buffer))
    const plan = estimateMold(model)
    const lines = seamSegments(model, plan)
    const { p, stats } = model
    const report = { pieces: plan.pieces, reason: plan.reason, approximate: plan.approximate }
    if (plan.pieces > 1 && !lines.length) {
      report.pieces = null
      report.reason = 'unclear'
    }
    self.postMessage({ stats, report, p, lines }, [p.buffer, lines.buffer])
  } catch (error) {
    self.postMessage({ error: error.message })
  }
}
