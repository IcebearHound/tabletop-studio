import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const el = id => document.getElementById(id);
const catalog = window.EXHIBIT;
const tabs = [...document.querySelectorAll('[data-case]')];
const controlsBar = ['clay','topview','reset'].map(el);
const canvas = el('canvas');
const viewport = el('viewport');
const status = el('render-status');
const scripts = new Map();
const incoming = new Map();

window.exhibitReceive = (id, encoding) => {
  const task = incoming.get(id);
  if (!task) return;
  incoming.delete(id);
  try {
    const bytes = Uint8Array.from(atob(encoding), character => character.charCodeAt(0));
    task.resolve(bytes);
  } catch (error) { task.reject(error); }
};

function bytesFor(id) {
  if (scripts.has(id)) return scripts.get(id);
  const promise = new Promise((resolve,reject)=>{
    incoming.set(id,{resolve,reject});
    const script=document.createElement('script');
    script.src='assets/'+id+'-model.js';
    script.onload=()=> {
      if (incoming.has(id)) {
        incoming.delete(id);
        reject(new Error('Empty model asset'));
      }
      script.remove();
    };
    script.onerror=()=> {
      incoming.delete(id);
      script.remove();
      reject(new Error('Missing model asset'));
    };
    document.head.append(script);
  });
  scripts.set(id,promise);
  promise.catch(()=>scripts.delete(id));
  return promise;
}

function createDisplay() {
  const renderer = new T.WebGLRenderer({canvas,antialias:true,alpha:true});
  renderer.outputColorSpace=T.SRGBColorSpace;
  renderer.setClearColor(0,0);
  const scene=new T.Scene();
  scene.add(new T.HemisphereLight('#e3f1ff','#566675',2.12));
  function lamp(color,intensity,x,y,z) {
    const light=new T.DirectionalLight(color,intensity);
    light.position.set(x,y,z);
    scene.add(light);
  }
  lamp('#ecfcff',3.1,-4,8,4);
  lamp('#a0beff',1.65,5,4,-5);
  const camera=new T.PerspectiveCamera(44,1,.003,50);
  const orbit=new OrbitControls(camera,canvas);
  orbit.enableDamping=true;
  orbit.dampingFactor=.12;
  orbit.enablePan=false;
  orbit.minPolarAngle=.04;
  orbit.maxPolarAngle=Math.PI*.49;
  orbit.zoomSpeed=.87;
  orbit.rotateSpeed=.64;
  const loader=new GLTFLoader();
  const models=new Map();
  const origin=new T.Vector3();
  const orientations={overview:new T.Vector3(-1,.82,.66).normalize(),
    top:new T.Vector3(-.09,1,.09).normalize()};
  let model=null, view='overview', clay=false, frame=0, width=0, height=0;

  function refresh() {
    if (frame) return;
    frame=requestAnimationFrame(()=>{
      frame=0;
      if (model && width && height) {
        const moving=orbit.update();
        renderer.render(scene,camera);
        if (moving) refresh();
      }
    });
  }
  function size() {
    width=viewport.clientWidth;
    height=viewport.clientHeight;
    if (!width || !height) return;
    const dpr=Math.min(window.devicePixelRatio||1,1.85,Math.sqrt(1500000/(width*height)));
    renderer.setPixelRatio(dpr);
    renderer.setSize(width,height,false);
    camera.aspect=width/height;
    camera.updateProjectionMatrix();
  }
  function position(next='overview') {
    if (!model) return;
    view=next;
    const direction=orientations[view];
    const right=new T.Vector3().crossVectors(camera.up,direction).normalize();
    const up=new T.Vector3().crossVectors(direction,right);
    const ty=Math.tan(T.MathUtils.degToRad(camera.fov/2))*.79;
    const tx=ty*camera.aspect;
    let lx=Infinity,ly=Infinity,hx=-Infinity,hy=-Infinity,near=-Infinity;
    for (const layout of model.layouts) for (let i=0;i<layout.length;i+=3) {
      origin.fromArray(layout,i);
      const a=origin.dot(right),b=origin.dot(up),d=origin.dot(direction);
      lx=Math.min(lx,a-tx*d);hx=Math.max(hx,a+tx*d);
      ly=Math.min(ly,b-ty*d);hy=Math.max(hy,b+ty*d);
      near=Math.max(near,d);
    }
    const depth=model.center.dot(direction);
    const distance=Math.max((hx-lx)/(2*tx),(hy-ly)/(2*ty),near+camera.near);
    orbit.target.copy(direction).multiplyScalar(depth)
      .addScaledVector(right,(lx+hx)/2).addScaledVector(up,(ly+hy)/2);
    camera.position.copy(orbit.target).addScaledVector(direction,distance-depth);
    orbit.update();
    el('topview').setAttribute('aria-pressed',String(view==='top'));
    refresh();
  }
  function setClay(state) {
    clay=state;
    el('clay').setAttribute('aria-pressed',String(state));
    if (model) for (const m of model.materials) m.mesh.material=state?m.clay:m.photo;
    refresh();
  }
  async function load(id, bytes) {
    if (!models.has(id)) models.set(id,loader.parseAsync(bytes.buffer,'').then(({scene:root})=>{
      root.updateMatrixWorld(true);
      const layouts=[],materials=[];
      const anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
      root.traverse(mesh=>{
        if (!mesh.isMesh) return;
        const position=mesh.geometry.getAttribute('position');
        const layout=new Float32Array(position.count*3);
        for (let i=0;i<position.count;i++) origin.fromBufferAttribute(position,i).applyMatrix4(mesh.matrixWorld).toArray(layout,3*i);
        layouts.push(layout);
        const source=Array.isArray(mesh.material)?mesh.material:[mesh.material];
        const choose=list=>Array.isArray(mesh.material)?list:list[0];
        const photo=choose(source.map(m=>{
          if (m.map) m.map.anisotropy=anisotropy;
          return new T.MeshBasicMaterial({map:m.map||null,color:m.color||0xffffff,side:m.side,
            vertexColors:m.vertexColors,transparent:m.transparent,opacity:m.opacity});
        }));
        const clayMaterials=choose(source.map(m=>new T.MeshStandardMaterial({
          color:'#9faece',roughness:.78,metalness:.04,side:m.side
        })));
        materials.push({mesh,photo,clay:clayMaterials});
      });
      const box=new T.Box3().setFromObject(root);
      return {root,layouts,materials,center:box.getCenter(new T.Vector3()),
        radius:box.getBoundingSphere(new T.Sphere()).radius};
    }).catch(error=>{models.delete(id);throw error;}));
    return models.get(id);
  }
  function activate(next) {
    if (model) scene.remove(model.root);
    model=next;scene.add(model.root);
    camera.near=model.radius/200;
    camera.far=model.radius*25;
    camera.updateProjectionMatrix();
    orbit.minDistance=model.radius*.24;
    orbit.maxDistance=model.radius*7.5;
    size();
    setClay(false);
    position();
    renderer.render(scene,camera);
  }
  orbit.addEventListener('change',refresh);
  new ResizeObserver(()=>{
    const oldWidth=width,oldHeight=height;
    size();
    if (oldWidth&&oldHeight&& Math.abs(oldWidth/oldHeight-width/height)>.20) position(view);
    refresh();
  }).observe(viewport);
  el('clay').onclick=()=>setClay(!clay);
  el('topview').onclick=()=>position(view==='top'?'overview':'top');
  el('reset').onclick=()=>position();
  canvas.addEventListener('keydown',event=>{
    if (!model || !['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','+','=','-','Home'].includes(event.key)) return;
    event.preventDefault();
    if (event.key==='Home') { position(); return; }
    const offset=new T.Vector3().subVectors(camera.position,orbit.target);
    const turn=new T.Spherical().setFromVector3(offset);
    if (event.key==='ArrowLeft') turn.theta+=.15;
    if (event.key==='ArrowRight') turn.theta-=.15;
    if (event.key==='ArrowUp') turn.phi=Math.max(.05,turn.phi-.13);
    if (event.key==='ArrowDown') turn.phi=Math.min(1.525,turn.phi+.13);
    if (event.key==='+'||event.key==='=') turn.radius*=.88;
    if (event.key==='-') turn.radius*=1.13;
    camera.position.copy(orbit.target).add(offset.setFromSpherical(turn));
    orbit.update();
    refresh();
  });
  return {load,activate,refresh};
}

let live=null;
try { live=createDisplay(); } catch (error) { console.warn('Offline poster mode:',error.message); }

let generation=0;
let selection='hilo06';
let readyBytes=null;
const typed=(id,lead,tail)=>{
  const sup=document.createElement('span');sup.textContent=tail;
  el(id).replaceChildren(document.createTextNode(lead),sup);
};

function showData(id) {
  const info=catalog[id];
  const notches={f:'metric-f',iou:'metric-iou',count:'metric-count'};
  for (const [key,target] of Object.entries(notches)) typed(target,...info[key]);
  el('held').textContent=info.held;
  el('stage-title').textContent=info.title;
  for (const [key,field] of [['detail-scene','title'],['detail-title','detailTitle'],
    ['detail-copy','detailCopy'],['detail-label','detailLabel'],['gain-label','gainLabel'],['gain','gain'],
    ['compare-label','compareLabel']]) el(key).textContent=info[field];
  for (const [key,suffix,alt] of [['poster','poster',''],['detail-img','detail',info.detailAlt],
    ['real-photo','photo','留出机位实拍桌面'],['render-photo','render','同机位渲染的三维桌面']]) {
    const image=el(key);image.src='assets/'+id+'-'+suffix+'.webp';image.alt=alt;
  }
  tabs.forEach(tab=>tab.setAttribute('aria-pressed',String(tab.dataset.case===id)));
}

async function choose(id) {
  selection=id;
  const ticket=++generation;
  readyBytes=null;
  el('download').disabled=true;
  controlsBar.forEach(button=>button.disabled=true);
  viewport.classList.remove('is-ready','is-error');
  viewport.setAttribute('aria-busy','true');
  status.textContent='正在载入展件…';
  showData(id);
  try {
    const bytes=await bytesFor(id);
    if (ticket!==generation) return;
    readyBytes=bytes;
    el('download').disabled=false;
    if (live) {
      const next=await live.load(id,bytes);
      if (ticket!==generation) return;
      live.activate(next);
      controlsBar.forEach(button=>button.disabled=false);
      viewport.classList.add('is-ready');
      status.textContent='带贴图 GLB · 实时渲染';
    } else {
      viewport.classList.add('is-error');
      status.textContent='静态预览 · 可下载 GLB';
    }
  } catch (error) {
    if (ticket!==generation) return;
    viewport.classList.add('is-error');
    status.textContent='3D 未加载 · 可查看下方对照';
    console.error(error);
  } finally {
    if (ticket===generation) viewport.removeAttribute('aria-busy');
  }
}

el('download').onclick=()=>{
  if (!readyBytes) return;
  const url=URL.createObjectURL(new Blob([readyBytes],{type:'model/gltf-binary'}));
  const a=document.createElement('a');a.href=url;a.download=catalog[selection].title.replace(' ','-')+'-tabletop.glb';
  a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};

el('reveal').oninput=event=>{
  const value=event.target.value;
  el('split').style.setProperty('--cut',value+'%');
  event.target.setAttribute('aria-valuetext','实拍占 '+value+'%');
};
tabs.forEach(tab=>{tab.onclick=()=>{if (selection!==tab.dataset.case || viewport.classList.contains('is-error')) choose(tab.dataset.case);};});
canvas.addEventListener('webglcontextlost',event=>{
  event.preventDefault();
  viewport.classList.remove('is-ready');
  viewport.classList.add('is-error');
  controlsBar.forEach(button=>button.disabled=true);
  status.textContent='渲染暂停 · 请刷新页面重试';
});
choose(selection);
