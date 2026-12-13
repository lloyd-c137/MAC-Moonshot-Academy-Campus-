// node viewer.mjs TAB.glb TAB.html  —  self-contained viewer for local file:// use.
import { build } from 'esbuild'
import { readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const [, , input, output] = process.argv
if (!output || resolve(input) === resolve(output)) throw Error('Usage: node viewer.mjs TAB.glb TAB.html')
const model = await readFile(input)
if (model.toString('ascii', 0, 4) !== 'glTF' || model.readUInt32LE(4) !== 2) throw Error('Expected a binary glTF 2.0 model')
const json = JSON.parse(model.toString('utf8', 20, 20 + model.readUInt32LE(12)))
if ([...json.buffers, ...(json.images || [])].some(x => x.uri && !x.uri.startsWith('data:'))) {
  throw Error('Pack all textures and buffers into the GLB before creating an offline viewer')
}
const here = dirname(fileURLToPath(import.meta.url))
const license = await readFile(new URL('../LICENSE', import.meta.resolve('three')), 'utf8')
const bundle = await build({
  stdin: {
    resolveDir: here,
    contents: `
      import * as THREE from 'three'
      import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
      import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
      import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
      (${viewer.toString()})().catch(error => {
        document.querySelector('#message').textContent = '无法打开模型，请使用支持 WebGL 2 的浏览器。'
        console.error(error)
      })
    `,
  },
  bundle: true, write: false, minify: true, format: 'iife', target: 'es2020',
})
const script = bundle.outputFiles[0].text.replaceAll(/<\/script/gi, '<\\/script')
await writeFile(output, `<!doctype html>
<html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<link rel="icon" href="data:,"><title>TAB · Moonshot Academy Campus</title>
<style>
*{box-sizing:border-box}
body{margin:0;height:100vh;height:100dvh;background:radial-gradient(ellipse at 45% 40%,#fff 2%,#f6f6f3 73%,#edeee9);color:#202221;font:14px -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC",sans-serif;display:grid;grid-template-rows:auto minmax(0,1fr) auto;overflow:hidden}
header,footer{display:flex;justify-content:space-between;align-items:center;padding:clamp(18px,3vw,48px) clamp(22px,4vw,76px);gap:16px}
h1{display:inline;font-size:clamp(27px,3vw,42px);letter-spacing:-.055em;font-weight:650;margin:0}
small{color:#636560;font-size:12px;letter-spacing:.03em}
header small{margin-left:15px;font-weight:500}
.finish{font-size:12px;display:flex;align-items:center;gap:9px;color:#50504e}
.finish:before{content:'';width:15px;height:15px;border-radius:50%;background:linear-gradient(140deg,#adb0b3,#f5f6f7 42%,#c7c9cb 73%,#a5a7a8);border:1px solid #0001}
main{position:relative;min-height:0;display:grid;place-items:center}
canvas{position:absolute;inset:0;display:block;cursor:grab;touch-action:none}
canvas:active{cursor:grabbing}
#message{color:#72736d;pointer-events:none}
footer{flex-wrap:wrap;justify-content:center;gap:20px 36px}
nav,label{display:flex;align-items:center;gap:6px}
nav{padding:4px;border-radius:30px;background:#e5e6e2}
button{font:inherit;font-size:13px;border-radius:24px;padding:10px 20px;cursor:pointer;background:none;border:0;color:#585954;white-space:nowrap}
button[aria-pressed=true]{background:#252624;color:white}
button:hover:not([aria-pressed=true]){background:#fff9}
label{font-size:13px;gap:12px}
input{width:clamp(100px,12vw,180px);accent-color:#242624;cursor:ew-resize}
output{width:4ch;text-align:right;font-variant-numeric:tabular-nums;font-size:12px;color:#5f605d}
footer small{flex-basis:100%;text-align:center}
@media(max-width:600px){header small{display:block;margin:3px 0 0}footer{gap:12px;padding-bottom:max(22px,env(safe-area-inset-bottom))}nav{gap:2px}button{padding:10px clamp(5px,2.1vw,12px)}input{width:46vw}label{height:32px}}
@media(max-height:480px){header,footer{padding:8px 16px}footer small{display:none}footer{gap:6px 16px}button{padding:7px 12px}header small{display:inline;margin-left:12px}}
</style>
<header><div><h1>TAB</h1><small>Moonshot Academy Campus</small></div><div class="finish">银色 &nbsp; / &nbsp; 7.5″ 电子纸</div></header>
<main><span id="message">正在载入模型…</span></main>
<footer>
<nav aria-label="视角"><button data-mode="overview" aria-pressed="true">整机</button><button data-mode="front">正面</button><button data-mode="wordmark">字标</button><button data-mode="rear">背面</button><button data-mode="mark">铭文</button><button data-mode="exploded">分解</button></nav>
<label>分解程度<input type="range" min="0" max="100" value="0"><output>0%</output></label>
<small>拖动旋转 · 滚轮或双指缩放 · 双击复位</small>
</footer>
<script id="glb" type="application/octet-stream">${model.toString('base64')}</script>
<!-- Three.js license
${license}
-->
<script>${script}</script></html>`)

async function viewer() {
  const stage = document.querySelector('main')
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(26, 1, 0.32, 30)
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true })
  renderer.setPixelRatio(Math.min(2, devicePixelRatio))
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.02
  stage.append(renderer.domElement)
  const studio = new RoomEnvironment()
  const pmrem = new THREE.PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(studio, 0.04).texture
  pmrem.dispose()
  studio.dispose()
  const key = new THREE.DirectionalLight(0xfffdf9, 1.45)
  key.position.set(-2, 4, 3)
  scene.add(key)
  const data = document.querySelector('#glb')
  const bytes = Uint8Array.from(atob(data.textContent), ch => ch.charCodeAt(0))
  data.remove()
  const { scene: object } = await new GLTFLoader().parseAsync(bytes.buffer, '')
  const box = new THREE.Box3().setFromObject(object)
  const scale = 2 / box.getSize(new THREE.Vector3()).x
  const root = new THREE.Group()
  root.scale.setScalar(scale)
  root.position.copy(box.getCenter(new THREE.Vector3())).multiplyScalar(-scale)
  scene.add(root)
  root.add(object)
  root.updateMatrixWorld(true)
  const pieces = []
  object.traverse(node => {
    if (node.name === 'G3_Active') {
      node.material.side = THREE.FrontSide
      node.material.map.anisotropy = renderer.capabilities.getMaxAnisotropy()
      node.material.polygonOffset = true
      node.material.polygonOffsetUnits = -2
    }
    if (node.isMesh && node.material.transparent) node.material.depthWrite = false
    const group = /^G([0-5])_/.exec(node.name)
    if (!group || /^G[0-5]_/.test(node.parent.name)) return
    // Convert the common assembly axis into each glTF node's parent frame.
    const axis = node.parent.worldToLocal(new THREE.Vector3(0, 0, 1))
      .sub(node.parent.worldToLocal(new THREE.Vector3()))
    pieces.push({ node, start: node.position.clone(), offset: axis.multiplyScalar((+group[1] - 2.5) * 0.47) })
  })
  if (new Set(pieces.map(p => p.node.name[1])).size < 2) throw Error('Missing assembly group names')
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.enablePan = false
  controls.minDistance = 0.95
  controls.maxDistance = 22
  controls.addEventListener('change', draw)
  const slider = document.querySelector('input')
  const buttons = [...document.querySelectorAll('button')]
  let mode = 'overview'
  function draw() { renderer.render(scene, camera) }
  function fit() {
    const width = stage.clientWidth, height = stage.clientHeight
    if (!width || !height) return
    renderer.setSize(width, height)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    const bounds = new THREE.Box3().setFromObject(root)
    controls.target.copy(bounds.getCenter(new THREE.Vector3()))
    if (mode === 'wordmark') {
      controls.target.set(0, -0.5724, 0.1104)
      camera.position.copy(controls.target).add(new THREE.Vector3(0, 0, Math.max(0.96, 1.50 / camera.aspect)))
      controls.update()
      draw()
      return
    }
    if (mode === 'mark') {
      controls.target.set(0, -0.56, -0.09)
      camera.position.copy(controls.target).add(new THREE.Vector3(0, 0, -Math.max(1.03, 1.92 / camera.aspect)))
      controls.update()
      draw()
      return
    }
    const facing = camera.position.clone().sub(controls.target).normalize()
    camera.lookAt(controls.target)
    const inverse = camera.quaternion.clone().invert()
    const tangent = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
    let distance = 0
    for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) {
      for (const z of [bounds.min.z, bounds.max.z]) {
        const p = new THREE.Vector3(x, y, z).sub(controls.target).applyQuaternion(inverse)
        distance = Math.max(distance, p.z + Math.max(Math.abs(p.x) / camera.aspect, Math.abs(p.y)) / (tangent * 0.94))
      }
    }
    camera.position.copy(controls.target).addScaledVector(facing, distance)
    controls.update()
    draw()
  }
  function select(view, amount = view === 'exploded' ? 100 : 0) {
    mode = view
    buttons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.mode === mode)))
    slider.value = amount
    document.querySelector('output').value = amount + '%'
    for (const p of pieces) {
      p.node.position.copy(p.start).addScaledVector(p.offset, amount / 100)
      p.node.visible = !(p.node.name.startsWith('G0_') && (mode === 'rear' || mode === 'mark'))
    }
    const direction = { overview: [0.58, -0.27, 1], front: [0, 0, 1], wordmark: [0, 0, 1], rear: [0, 0, -1], mark: [0, 0, -1], exploded: [2.1, 0.8, 1] }
    camera.position.set(...direction[mode]).normalize().multiplyScalar(6)
    fit()
  }
  buttons.forEach(button => { button.onclick = () => select(button.dataset.mode) })
  slider.oninput = () => select(slider.valueAsNumber ? 'exploded' : 'overview', slider.valueAsNumber)
  renderer.domElement.ondblclick = () => select('overview')
  new ResizeObserver(fit).observe(stage)
  select('overview')
  document.querySelector('#message').remove()
}
