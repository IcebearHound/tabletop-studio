import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const $ = (selector) => document.querySelector(selector);
const view = $('#viewport');
const status = $('#viewer-state');
const release = JSON.parse($('#release').textContent);
const picker = $('#local-model');
const base64 = $('#model-data')?.textContent.trim();
const stage = new THREE.Scene();
stage.background = new THREE.Color('#152021');
const camera = new THREE.PerspectiveCamera(40, 1, .005, 40);
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
renderer.domElement.setAttribute('aria-label', '可拖动旋转的桌面三维模型');
view.prepend(renderer.domElement);
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.enableDamping = true;
orbit.dampingFactor = .085;
orbit.maxPolarAngle = Math.PI * .49;
orbit.minDistance = .12;
orbit.maxDistance = 6;
orbit.autoRotateSpeed = .79;
stage.add(new THREE.HemisphereLight('#fffdf5', '#566772', 1.22));
const lamp = new THREE.DirectionalLight('#fff7e8', 2.15);
lamp.position.set(-1.1, 1.8, .9);
stage.add(lamp);
const back = new THREE.DirectionalLight('#d5e6ef', .58);
back.position.set(.8, .9, -1.2);
stage.add(back);
const clay = new THREE.MeshStandardMaterial({ color: '#b4c4bf', metalness: 0, roughness: .86 });
const wire = new THREE.MeshBasicMaterial({ color: '#b5d6c7', wireframe: true, transparent: true, opacity: .46 });
let asset, car, table, bytes, mode = 'rgb';

function setMode(name) {
  mode = name;
  document.querySelectorAll('[data-mode]').forEach((el) => el.setAttribute('aria-pressed', String(el.dataset.mode === name)));
  asset?.traverse((node) => {
    if (node.isMesh) node.material = name === 'rgb' ? node.userData.rgb
      : name === 'pbr' ? node.userData.original : name === 'clay' ? clay : wire;
  });
  status.textContent = { rgb: '实拍贴图', pbr: '原材质 · 原预览灯光', clay: '灰模 · 关闭贴图', wire: '线框 · 三角网格' }[name];
}

function frame(fitWhole = false) {
  if (!asset) return;
  const box = new THREE.Box3().setFromObject(fitWhole ? asset : car);
  const center = box.getCenter(new THREE.Vector3());
  const extents = box.getSize(new THREE.Vector3());
  const dist = Math.max(extents.x, extents.z, extents.y) * (fitWhole ? 1.93 : 2.05);
  const dir = new THREE.Vector3(-.78, .46, .79).normalize();
  orbit.target.copy(center);
  camera.position.copy(center).addScaledVector(dir, dist);
  orbit.update();
}

function resize() {
  const { width, height } = view.getBoundingClientRect();
  if (width < 1 || height < 1) return;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height, false);
}
new ResizeObserver(resize).observe(view);
resize();
renderer.setAnimationLoop(() => {
  orbit.update();
  renderer.render(stage, camera);
});

document.querySelectorAll('[data-mode]').forEach((el) => el.addEventListener('click', () => setMode(el.dataset.mode)));
$('#table').addEventListener('click', () => {
  if (!table) return;
  table.visible = !table.visible;
  $('#table').setAttribute('aria-pressed', String(table.visible));
});
$('#whole').addEventListener('click', () => {
  if (!table) return;
  table.visible = true;
  $('#table').setAttribute('aria-pressed', 'true');
  frame(true);
});
$('#reset').addEventListener('click', () => frame(false));
$('#spin').addEventListener('click', () => {
  orbit.autoRotate = !orbit.autoRotate;
  $('#spin').setAttribute('aria-pressed', String(orbit.autoRotate));
});
$('#save')?.addEventListener('click', () => {
  if (!bytes) return;
  const url = URL.createObjectURL(new Blob([bytes], { type: 'model/gltf-binary' }));
  const link = document.createElement('a');
  link.download = 'Kitchen.glb';
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
});

function localManifest(buffer) {
  if (buffer.byteLength < 20) throw new Error('请选择完整的 Kitchen.glb。');
  const view = new DataView(buffer);
  const size = view.getUint32(12, true);
  if (view.getUint32(0, true) !== 0x46546c67 || view.getUint32(4, true) !== 2
      || view.getUint32(8, true) !== buffer.byteLength || view.getUint32(16, true) !== 0x4e4f534a
      || size + 20 > buffer.byteLength) throw new Error('请选择完整的 Kitchen.glb。');
  const gltf = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, size)));
  if (!gltf.images?.length || !gltf.textures?.length) throw new Error('这是无贴图文件。请选择带贴图的 Kitchen.glb。');
  if (gltf.images.some((i) => i.bufferView === undefined || i.uri !== undefined)
      || (gltf.buffers ?? []).some((b) => b.uri !== undefined)) {
    throw new Error('请选择将贴图嵌入 GLB 的 Kitchen 文件。');
  }
}

function dispose(model) {
  const materials = new Set();
  const geometries = new Set();
  const textures = new Set();
  model?.traverse((node) => {
    if (!node.isMesh) return;
    geometries.add(node.geometry);
    for (const m of [node.userData.original ?? node.material, node.userData.rgb].flat()) {
      if (m) materials.add(m);
    }
  });
  for (const m of materials) {
    for (const t of Object.values(m)) if (t?.isTexture) textures.add(t);
    m.dispose();
  }
  for (const g of geometries) g.dispose();
  for (const t of textures) t.dispose();
}

async function open(buffer, label) {
  const next = (await new GLTFLoader().parseAsync(buffer, '')).scene;
  const nextCar = next.getObjectByName('Bulldozer');
  const nextTable = next.getObjectByName('Tabletop');
  if (!nextCar || !nextTable) {
    dispose(next);
    throw new Error('此文件缺少 Kitchen 的推土机或桌面节点。');
  }
  if (asset) {
    stage.remove(asset);
    dispose(asset);
  }
  asset = next;
  car = nextCar;
  table = nextTable;
  if (!picker) bytes = new Uint8Array(buffer);
  asset.traverse((node) => {
    if (!node.isMesh) return;
    node.userData.original = node.material;
    const unlit = (m) => new THREE.MeshBasicMaterial({ map: m.map, side: m.side });
    node.userData.rgb = Array.isArray(node.material) ? node.material.map(unlit) : unlit(node.material);
  });
  stage.add(asset);
  frame();
  setMode('rgb');
  if (picker) {
    orbit.autoRotate = false;
    $('#spin').setAttribute('aria-pressed', 'false');
    $('#table').setAttribute('aria-pressed', 'true');
    document.querySelectorAll('button[disabled]').forEach((node) => { node.disabled = false; });
  }
  $('#loading').hidden = true;
  $('#version').textContent = label;
  let triangles = release?.triangles ?? 0;
  if (picker) {
    triangles = 0;
    car.traverse((node) => {
      if (node.isMesh) triangles += (node.geometry.index?.count ?? node.geometry.attributes.position.count) / 3;
    });
  }
  $('#triangle-count').textContent = triangles.toLocaleString('zh-HK');
  document.body.dataset.ready = 'true';
}
function failed(error) {
  $('#loading').textContent = '无法读取 GLB。请用 Blender 打开随附模型。';
  console.error(error);
}
if (picker) {
  picker.addEventListener('change', async () => {
    const file = picker.files[0];
    if (!file) return;
    picker.disabled = true;
    const feedback = $('#local-feedback');
    feedback.textContent = '正在从本机读取…';
    try {
      const buffer = await file.arrayBuffer();
      localManifest(buffer);
      await open(buffer, file.name);
      feedback.textContent = '';
    } catch (error) {
      feedback.textContent = error instanceof SyntaxError ? 'GLB 内容无法读取。请选择完整的 Kitchen.glb。' : error.message;
    } finally {
      picker.value = '';
      picker.disabled = false;
    }
  });
} else {
  Promise.resolve().then(() => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)).buffer)
    .then((buffer) => open(buffer, release.name)).catch(failed);
}
