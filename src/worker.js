import { example, parseSTL, prepare } from './model.js'
import { analyze, probe } from './analysis.js'
import { refine } from './refine.js'

let model
self.onmessage = ({ data: { action, buffer, options, id, face, point } }) => {
  try {
    if (action === 'probe') {
      self.postMessage({ action, id, detail: probe(model, options, face, point) })
      return
    }
    if (action === 'compare') {
      self.postMessage({ action, id, options, summary: analyze(model, options, true) })
      return
    }
    const load = action === 'load'
    const candidate = load ? refine(prepare(buffer ? parseSTL(buffer) : example())) : model
    const report = analyze(candidate, options)
    const response = { id, report }
    const transfer = [report.flags.buffer]
    if (load) {
      response.p = candidate.p.slice()
      response.stats = candidate.stats
      transfer.push(response.p.buffer)
    }
    model = candidate
    self.postMessage(response, transfer)
  } catch (error) {
    self.postMessage({ action, id, error: error.message })
  }
}
