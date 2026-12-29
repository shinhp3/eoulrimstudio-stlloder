import { example, parseSTL, prepare } from './model.js'
import { analyze } from './analysis.js'

let model
self.onmessage = ({data:{action, buffer, options, id}}) => {
  try {
    const load=action==='load'
    const candidate=load ? prepare(buffer ? parseSTL(buffer) : example()) : model
    const report=analyze(candidate,options)
    const response={id,report}
    const transfer=[report.flags.buffer]
    if (load) {
      response.p=candidate.p.slice()
      response.stats=candidate.stats
      transfer.push(response.p.buffer)
    }
    model=candidate
    self.postMessage(response,transfer)
  } catch (error) {
    self.postMessage({id,error:error.message})
  }
}
