import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'

function smoothExample(g) {
  const n=g.attributes.normal, p=g.attributes.position
  const sums=new Map(), key=i=>p.getX(i)+','+p.getY(i)+','+p.getZ(i)
  for(let i=0; i<n.count; i++) {
    const k=key(i)
    if (!sums.has(k)) sums.set(k,new T.Vector3())
    sums.get(k).add(new T.Vector3().fromBufferAttribute(n,i))
  }
  for(let i=0; i<n.count; i++) {
    const v=sums.get(key(i)).normalize()
    n.setXYZ(i,v.x,v.y,v.z)
  }
}

const clay = new T.ShaderMaterial({
  side:T.DoubleSide, uniforms:{heat:{value:true}},
  vertexShader: 'attribute float flag; varying float f; varying vec3 n; void main(){f=flag;n=normalMatrix*normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `
    uniform bool heat;
    varying vec3 n;
    varying float f;
    void main(){
      vec3 N=normalize(n)*(gl_FrontFacing?1.:-1.);
      vec3 key=normalize(vec3(-.62,.76,.56));
      float light=dot(N,key);
      float rim=pow(1.-abs(N.z),3.);
      vec3 color=vec3(.91,.865,.79);
      if(heat){
        if(f>2.5) color=vec3(.68,.72,.70);
        else if(f>1.5) color=vec3(.99,.39,.29);
        else if(f>.5) color=vec3(1.,.74,.32);
      }
      float diffuse=.80+.265*light+.055*N.y;
      float shine=pow(max(dot(N,normalize(key+vec3(0,0,1))),0.),16.)*.065;
      float bounce=.09*pow(max(dot(N,normalize(vec3(.95,.25,-.20))),0.),3.);
      float grain=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5;
      vec3 result=color*diffuse+vec3(shine+bounce+rim*.14+grain*.021);
      gl_FragColor=vec4(result,1.);
    }
  `
})

const ground=new T.Mesh(new T.PlaneGeometry(12,12),new T.ShaderMaterial({
  transparent:true,depthWrite:false,side:T.DoubleSide,
  uniforms:{footprint:{value:new T.Vector2()}},
  vertexShader:'varying vec2 p; void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:`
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
  `
}))

export function viewer(container,axes) {
  const renderer=new T.WebGLRenderer({antialias:true,alpha:true})
  renderer.setPixelRatio(Math.min(devicePixelRatio,2))
  container.appendChild(renderer.domElement)
  const camera=new T.OrthographicCamera(-1,1,1,-1,.01,100)
  camera.up.set(0,0,1)
  const controls=new OrbitControls(camera,renderer.domElement)
  controls.minZoom=.25
  controls.maxZoom=35
  controls.zoomToCursor=true
  const scene=new T.Scene()
  scene.add(ground)
  let mesh,span=1, width=0,height=0,baseHeight=1.55
  const eye=new T.Vector3(.52,-.85,.31).normalize()
  const ctx=axes.getContext('2d')
  function drawAxes(){
    ctx.clearRect(0,0,180,180)
    ctx.save()
    ctx.translate(90,90)
    ctx.font='bold 23px Arial'
    ctx.lineWidth=4
    ctx.textAlign='center'
    ctx.textBaseline='middle'
    const q=camera.quaternion.clone().invert()
    ;['#d65c50','#438e69','#5485c6'].forEach((color,i)=>{
      const v=new T.Vector3().setComponent(i,1).applyQuaternion(q)
      ctx.beginPath()
      ctx.moveTo(0,0)
      ctx.lineTo(v.x*53,-v.y*53)
      ctx.strokeStyle=color
      ctx.stroke()
      ctx.fillStyle=color
      ctx.fillText('XYZ'[i],v.x*73,-v.y*73)
    })
    ctx.restore()
  }
  function render(){
    if (!mesh || !width || !height) return
    ground.visible=camera.position.z>0
    renderer.render(scene,camera)
    drawAxes()
  }
  function resize(){
    width=container.clientWidth; height=container.clientHeight
    if (!width || !height) return
    renderer.setSize(width,height)
    const aspect=width/height
    const size=baseHeight*Math.max(1,.96/aspect)*(width<540?1.09:1)
    camera.top=size/2
    camera.bottom=-size/2
    camera.right=size*aspect/2
    camera.left=-camera.right
    camera.updateProjectionMatrix()
    render()
  }
  function view(target,dir,zoom) {
    controls.target.copy(target)
    camera.position.copy(dir).multiplyScalar(5).add(target)
    camera.zoom=zoom
    camera.updateProjectionMatrix()
    controls.update()
    render()
  }
  function fit(){view(new T.Vector3(),eye,1)}
  function zoom(factor){
    camera.zoom=T.MathUtils.clamp(camera.zoom*factor,controls.minZoom,controls.maxZoom)
    camera.updateProjectionMatrix()
    render()
  }
  controls.addEventListener('change',render)
  new ResizeObserver(resize).observe(container)
  resize()
  function setModel(positions,stats,isDemo) {
    if(mesh){scene.remove(mesh);mesh.geometry.dispose()}
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.BufferAttribute(positions,3))
    g.setAttribute('flag',new T.BufferAttribute(new Uint8Array(positions.length/3),1))
    g.computeVertexNormals()
    if (isDemo) smoothExample(g)
    mesh=new T.Mesh(g,clay)
    span=Math.max(...stats.dims)
    mesh.scale.setScalar(1/span)
    scene.add(mesh)
    const [x,y,z]=stats.dims.map(d=>d/span)
    ground.position.z=-z/2-.001
    ground.material.uniforms.footprint.value.set(Math.max(x*.5,.06),Math.max(y*.5,.06))
    baseHeight=isDemo?1.55:Math.max(1.5,1.2*(x*.86+y*.52),1.42*(.95*z+.16*x+.26*y))
    fit()
    resize()
  }
  function paint(flags) {
    const attr=mesh.geometry.attributes.flag
    for(let i=0;i<flags.length;i++) attr.array.fill(flags[i],i*3,i*3+3)
    attr.needsUpdate=true
    render()
  }
  function focus(face) {
    const pos=mesh.geometry.attributes.position
    const p=new T.Vector3(), tmp=new T.Vector3()
    for(let i=0;i<3;i++) p.add(tmp.fromBufferAttribute(pos,face*3+i))
    p.multiplyScalar(1/(3*span))
    const normal=new T.Vector3().fromBufferAttribute(mesh.geometry.attributes.normal,face*3)
    const dir=normal.multiplyScalar(.77).addScaledVector(eye,.23).normalize()
    view(p,dir,2.45)
  }
  function mode(active) {
    clay.uniforms.heat.value=active
    render()
  }
  return {setModel,fit,zoom,paint,mode,focus}
}
