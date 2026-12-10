import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const $ = (query) => document.querySelector(query);
const views = {
  front: new THREE.Vector3(-.72, .45, .93),
  side: new THREE.Vector3(-.74, .19, -.70),
  rear: new THREE.Vector3(.86, .48, -.72),
  tread: new THREE.Vector3(.35, .68, -.65),
  bucket: new THREE.Vector3(-.21, .53, .83),
};
async function start() {
  const canvas = $('#canvas');
  const stage = $('#stage');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#182432');
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const camera = new THREE.PerspectiveCamera(36, 1, .01, 15);
  const orbit = new OrbitControls(camera, canvas);
  orbit.enableDamping = true;
  orbit.dampingFactor = .09;
  orbit.maxPolarAngle = Math.PI * .515;
  orbit.minDistance = .20;
  orbit.maxDistance = 5;
  scene.add(new THREE.HemisphereLight('#f6f4ff', '#8c91a4', 1.5));
  function light(color, power, position) {
    const lamp = new THREE.DirectionalLight(color, power);
    lamp.position.set(...position);
    scene.add(lamp);
    return lamp;
  }
  const key = light('#fff3e3', 3.2, [-1.15, 2.2, 1.1]);
  key.castShadow = true;
  key.shadow.mapSize.set(1536, 1536);
  Object.assign(key.shadow.camera, { left:-1.25, right:1.25, top:1.25, bottom:-1.25, near:.45, far:4.6 });
  key.shadow.bias = -.0002;
  key.shadow.normalBias = .004;
  light('#bfd7ff', 1.25, [1.2, .75, -1]);
  const clay = new THREE.MeshStandardMaterial({ color:'#b4afa6', roughness:.83, metalness:0 });
  const tabletop = new THREE.MeshStandardMaterial({ color:'#596575', roughness:.94, metalness:0 });
  const wire = new THREE.MeshBasicMaterial({ color:'#d5e2ed', wireframe:true, opacity:.37, transparent:true });
  const response = await fetch('kitchen/Kitchen-Course.glb');
  if (!response.ok) throw new Error('GLB ' + response.status);
  const { scene: asset } = await new GLTFLoader().parseAsync(await response.arrayBuffer(), '');
  const car = asset.getObjectByName('Bulldozer');
  const table = asset.getObjectByName('Tabletop');
  if (!car?.isMesh || !table?.isMesh) throw new Error('Missing editable geometry nodes');
  const modes = {
    color: { label: '彩色 PBR', car: car.material, table: table.material },
    clay: { label: '灰模', car: clay, table: tabletop },
    wire: { label: '线框', car: wire, table: tabletop },
  };
  car.castShadow = true;
  car.receiveShadow = false;
  table.receiveShadow = true;
  scene.add(asset);
  const bounds = new THREE.Box3().setFromObject(car);
  const centre = bounds.getCenter(new THREE.Vector3());
  const box = bounds.getSize(new THREE.Vector3());
  // Measured feature centres in exported GLB coordinates.
  const closeups = {
    tread: { target: new THREE.Vector3(.188, .114, -.019), distance: .205 },
    bucket: { target: new THREE.Vector3(.260, .083, .371), distance: .325 },
  };
  let current = 'front';
  function selectView(name) {
    current = name;
    const close = closeups[name];
    orbit.target.copy(close?.target ?? centre);
    const aspect = stage.clientWidth / Math.max(stage.clientHeight,1);
    const distance = close ? close.distance * Math.max(1,1.05/aspect)
      : Math.max(box.x,box.z) * (aspect<1.3 ? 2.45 : 1.7);
    camera.position.copy(orbit.target).addScaledVector(views[name].clone().normalize(), distance);
    orbit.update();
    document.querySelectorAll('[data-view]').forEach((el)=>el.setAttribute('aria-pressed',String(el.dataset.view===current)));
  }
  const fit = () => {
    const {clientWidth:w,clientHeight:h} = stage;
    if (!w || !h) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  };
  new ResizeObserver(fit).observe(stage);
  fit();
  for (const el of document.querySelectorAll('[data-view]')) {
    el.disabled = false;
    el.onclick = () => selectView(el.dataset.view);
  }
  const modeButtons = document.querySelectorAll('[data-mode]');
  for (const button of modeButtons) {
    button.disabled = false;
    button.onclick = () => {
      const mode = modes[button.dataset.mode];
      car.material = mode.car;
      table.material = mode.table;
      car.castShadow = mode.car !== wire;
      for (const item of modeButtons) item.setAttribute('aria-pressed', String(item === button));
      $('#mode-label').textContent = mode.label + ' · 实时预览';
    };
  }
  $('#table').disabled = false;
  $('#table').onclick = (ev) => {
    table.visible = !table.visible;
    ev.currentTarget.setAttribute('aria-pressed',String(table.visible));
  };
  $('#triangles').textContent = ((car.geometry.index?.count ?? car.geometry.attributes.position.count)/3).toLocaleString('zh-CN');
  selectView('front');
  renderer.setAnimationLoop(() => { orbit.update(); renderer.render(scene,camera); });
  $('#status').textContent = '';
  document.body.dataset.ready = 'true';
}
start().catch((err) => {
  $('#status').textContent='无法在此浏览器显示三维画面；可下载 GLB 后在 Blender 中打开。';
  console.error(err);
});
