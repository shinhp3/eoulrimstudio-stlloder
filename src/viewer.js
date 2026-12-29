import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { softwareRenderer } from './software.js'

import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'

const clay = new T.ShaderMaterial({
  side: T.DoubleSide,
  polygonOffset: true,
  polygonOffsetFactor: 1,
  polygonOffsetUnits: 2,
  vertexShader:
    'varying vec3 n; void main(){n=normalMatrix*normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `
    varying vec3 n;
    void main(){
      vec3 N=normalize(n)*(gl_FrontFacing?1.:-1.);
      vec3 key=normalize(vec3(-.62,.76,.56));
      float light=dot(N,key);
      float rim=pow(1.-abs(N.z),3.);
      vec3 color=vec3(.91,.865,.79);
      float diffuse=.80+.265*light+.055*N.y;
      float shine=pow(max(dot(N,normalize(key+vec3(0,0,1))),0.),16.)*.065;
      float bounce=.09*pow(max(dot(N,normalize(vec3(.95,.25,-.20))),0.),3.);
      float grain=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5;
      vec3 result=color*diffuse+vec3(shine+bounce+rim*.14+grain*.021);
      if(!gl_FrontFacing) result*=.74;
      gl_FragColor=vec4(result,1.);
    }
  `,
})

const ground = new T.Mesh(
  new T.PlaneGeometry(12, 12),
  new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    uniforms: { footprint: { value: new T.Vector2() } },
    vertexShader:
      'varying vec2 p; void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `
    varying vec2 p;
    uniform vec2 footprint;
    void main(){
      vec2 q=p*12.;
      vec2 lines=abs(fract(q-.5)-.5)/max(fwidth(q),vec2(.0001));
      float grid=(1.-min(1.,min(lines.x,lines.y)))*.12*(1.-smoothstep(.15,1.3,length(p)));
      float d=length((p-vec2(.045,-.015))/footprint);
      float shadow=.24*exp(-1.85*d*d)+.11*exp(-.8*d*d);
      gl_FragColor=vec4(.24,.31,.27,grid+shadow);
    }
  `,
  }),
)

export function viewer(container, axes) {
  const surface = document.createElement('canvas')
  const context = surface.getContext('webgl2', { antialias: true, alpha: true })
  const renderer = context
    ? new T.WebGLRenderer({ canvas: surface, context, antialias: true, alpha: true })
    : softwareRenderer(surface)
  if (context) renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  container.appendChild(renderer.domElement)
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 100)
  camera.up.set(0, 0, 1)
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.minZoom = 0.25
  controls.maxZoom = 35
  controls.zoomToCursor = true
  const scene = new T.Scene()
  scene.add(ground)
  let mesh,
    span = 1,
    width = 0,
    height = 0,
    baseHeight = 1.55,
    seams
  const lineMaterial = new LineMaterial({ color: 0x076c65, linewidth: 3, depthTest: true, depthWrite: false })
  const canvas = renderer.domElement
  const initialEye = new T.Vector3(0.52, -0.85, 0.31).normalize()
  const eye = initialEye.clone()
  const ctx = axes.getContext('2d')
  function drawAxes() {
    ctx.clearRect(0, 0, 180, 180)
    ctx.save()
    ctx.translate(90, 90)
    ctx.font = 'bold 23px Arial'
    ctx.lineWidth = 4
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const q = camera.quaternion.clone().invert()
    ;['#d65c50', '#438e69', '#5485c6'].forEach((color, i) => {
      const v = new T.Vector3().setComponent(i, 1).applyQuaternion(q)
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.lineTo(v.x * 53, -v.y * 53)
      ctx.strokeStyle = color
      ctx.stroke()
      ctx.fillStyle = color
      ctx.fillText('XYZ'[i], v.x * 73, -v.y * 73)
    })
    ctx.restore()
  }
  let pending = false
  function render() {
    if (pending) return
    pending = true
    requestAnimationFrame(() => {
      pending = false
      draw()
    })
  }
  function draw() {
    if (!mesh || !width || !height) return
    ground.visible = camera.position.z > 0
    renderer.render(scene, camera)
    drawAxes()
  }
  canvas.addEventListener('webglcontextrestored', render)
  function resize() {
    width = container.clientWidth
    height = container.clientHeight
    if (!width || !height) return
    renderer.setSize(width, height)
    const aspect = width / height
    const size = baseHeight * Math.max(1, 0.96 / aspect) * (width < 540 ? 1.09 : 1)
    camera.top = size / 2
    camera.bottom = -size / 2
    camera.right = (size * aspect) / 2
    camera.left = -camera.right
    camera.updateProjectionMatrix()
    render()
  }
  function view(target, dir, zoom) {
    controls.target.copy(target)
    camera.position.copy(dir).multiplyScalar(5).add(target)
    camera.zoom = zoom
    camera.updateProjectionMatrix()
    controls.update()
    render()
  }
  function fit() {
    view(new T.Vector3(), eye, 1)
  }
  function zoom(factor) {
    camera.zoom = T.MathUtils.clamp(camera.zoom * factor, controls.minZoom, controls.maxZoom)
    camera.updateProjectionMatrix()
    render()
  }
  controls.addEventListener('change', render)
  new ResizeObserver(resize).observe(container)
  resize()
  function clear() {
    if (mesh) {
      scene.remove(mesh)
      mesh.geometry.dispose()
      mesh = null
    }
    if (seams) {
      scene.remove(seams)
      seams.geometry.dispose()
      seams = null
    }
    if (context) renderer.clear()
    else canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height)
    ctx.clearRect(0, 0, 180, 180)
  }
  function setModel(positions, stats, lines) {
    clear()
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.BufferAttribute(positions, 3))
    g.computeVertexNormals()
    // Keep a sheet visible even if the regular starting view is edge-on.
    eye.copy(initialEye)
    if (stats.sheetNormal) {
      const normal = new T.Vector3().fromArray(stats.sheetNormal)
      if (normal.dot(eye) < 0) normal.negate()
      eye.lerp(normal, 0.8).normalize()
    }
    span = Math.max(...stats.dims)
    mesh = new T.Mesh(g, clay)
    mesh.scale.setScalar(1 / span)
    scene.add(mesh)
    if (lines.length) {
      seams = new LineSegments2(new LineSegmentsGeometry().setPositions(lines), lineMaterial)
      seams.scale.copy(mesh.scale)
      seams.renderOrder = 2
      scene.add(seams)
    }
    const [x, y, z] = stats.dims.map((d) => d / span)
    ground.position.z = -z / 2 - 0.001
    ground.material.uniforms.footprint.value.set(Math.max(x * 0.5, 0.06), Math.max(y * 0.5, 0.06))
    baseHeight = Math.max(1.38, 1.14 * (x * 0.86 + y * 0.52), 1.34 * (0.95 * z + 0.16 * x + 0.26 * y))
    fit()
    resize()
  }
  function mode(active) {
    if (seams) seams.visible = active
    render()
  }
  function snapshot() {
    draw()
    return canvas
  }
  return { setModel, clear, fit, zoom, mode, snapshot }
}
