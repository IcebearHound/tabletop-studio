import assert from 'node:assert/strict';
import {mkdir,readFile} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {chromium} from 'playwright-core';
const here=dirname(fileURLToPath(import.meta.url));
const qa=resolve(here,'qa');
await mkdir(qa,{recursive:true});
const browser=await chromium.launch({
  executablePath:process.env.CHROME_PATH||({
    win32:'C:/Program Files/Google/Chrome/Application/chrome.exe',
    darwin:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    linux:'/usr/bin/google-chrome',
  })[process.platform],
  headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader'],
});
const url=pathToFileURL(resolve(here,'index.html')).href;
const errors=[];
async function open(width,height){
  const ctx=await browser.newContext({viewport:{width,height},offline:true,acceptDownloads:true});
  const page=await ctx.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(url);
  await page.locator('#viewport.is-ready').waitFor({timeout:25000});
  const loaded=await page.locator('img').evaluateAll(images=>Promise.all(images.map(im=>im.decode().then(()=>im.naturalWidth>0))));
  assert.ok(loaded.every(Boolean));
  return {ctx,page};
}
try {
  const {ctx,page}=await open(1440,1000);
  const screenshot=()=>page.locator('#canvas').screenshot({animations:'disabled'});
  await page.screenshot({path:resolve(qa,'desktop.png'),fullPage:true,animations:'disabled'});
  const before=await screenshot();
  const dim=await page.locator('#canvas').boundingBox();
  await page.mouse.move(dim.x+dim.width*.51,dim.y+dim.height*.52);
  await page.mouse.down(); await page.mouse.move(dim.x+dim.width*.64,dim.y+dim.height*.63,{steps:8}); await page.mouse.up();
  assert.ok(!(await screenshot()).equals(before),'Dragging must rotate the actual mesh');
  await page.locator('#topview').click();
  assert.equal(await page.locator('#topview').getAttribute('aria-pressed'),'true');
  const top=await screenshot();
  await page.locator('#clay').click();
  assert.equal(await page.locator('#clay').getAttribute('aria-pressed'),'true');
  assert.ok(!(await screenshot()).equals(top),'Gray material must change the frame');
  await page.locator('#reset').click();
  assert.equal(await page.locator('#topview').getAttribute('aria-pressed'),'false');
  const slider=page.locator('#reveal');
  await slider.focus(); await slider.press('End');
  assert.equal(await page.locator('#split').evaluate(e=>e.style.getPropertyValue('--cut')),'100%');
  await slider.press('Home');
  assert.equal(await page.locator('#split').evaluate(e=>e.style.getPropertyValue('--cut')),'0%');
  const second=page.getByRole('button',{name:'28 细件与圆杯'});
  await second.click();
  await page.locator('#viewport.is-ready').waitFor();
  assert.equal(await page.locator('#stage-title').textContent(),'HILO 28');
  assert.match(await page.locator('#metric-f').textContent(),/^92\.83/);
  await page.locator('#real-photo').evaluate(img=>img.decode());
  await page.locator('#render-photo').evaluate(img=>img.decode());
  await page.locator('#detail-img').evaluate(img=>img.decode());
  const [picked]=await Promise.all([page.waitForEvent('download'),page.locator('#download').click()]);
  assert.equal(picked.suggestedFilename(),'HILO-28-tabletop.glb');
  const downloaded=await readFile(await picked.path());
  const packaged=await readFile(resolve(here,'assets/hilo28-model.js'),'utf8');
  const [,payload]=packaged.match(/^window\.exhibitReceive\("hilo28","([A-Za-z0-9+/=]+)"\);\s*$/);
  assert.equal(downloaded.subarray(0,4).toString(),'glTF');
  assert.ok(downloaded.equals(Buffer.from(payload,'base64')),'Download must match the packaged model');
  await page.locator('#stage').screenshot({path:resolve(qa,'scene-28.png'),animations:'disabled'});
  await ctx.close();
  const mobile=await open(390,844);
  assert.equal(await mobile.page.evaluate(()=>document.documentElement.scrollWidth),390);
  await mobile.page.screenshot({path:resolve(qa,'mobile.png'),fullPage:true,animations:'disabled'});
  await mobile.ctx.close();
  assert.deepEqual(errors,[]);
  console.log('Offline: two models, real orbit/gray rendering, compare keyboard controls, GLB download, desktop and mobile passed.');
} finally {
  await browser.close();
}
