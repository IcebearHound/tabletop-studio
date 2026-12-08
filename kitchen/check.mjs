import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { chromium } from 'playwright-core';
import {fileURLToPath} from 'node:url';

const root = resolve(fileURLToPath(new URL('../', import.meta.url)));
const formats = {'.js':'text/javascript','.html':'text/html; charset=utf-8','.css':'text/css','.glb':'model/gltf-binary'};
const remote = process.argv[2];
let server;
try {
  if (!remote) {
    server = createServer(async (req,res)=>{
      const rel=decodeURIComponent(new URL(req.url,'http://localhost').pathname.slice(1));
      const file=resolve(root,rel.endsWith('/')?rel+'index.html':rel);
      if (!file.startsWith(root+sep)) {res.writeHead(400).end(); return;}
      try { const bytes=await readFile(file); res.writeHead(200,{'content-type':formats[extname(file)] ?? 'application/octet-stream'}).end(bytes); }
      catch {res.writeHead(404).end();}
    });
    await new Promise((ok)=>server.listen(0,'127.0.0.1',ok));
  }
  const url=remote || 'http://127.0.0.1:'+server.address().port+'/kitchen/';
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  try {
    const page=await browser.newPage({viewport:{width:1440,height:970},acceptDownloads:true});
    const errors=[];
    page.on('pageerror',(e)=>errors.push(String(e)));
    const response=await page.goto(url);
    assert.equal(response.status(),200);
    await page.locator('body[data-ready="true"]').waitFor();
    await mkdir(join(root,'qa'),{recursive:true});
    await page.screenshot({path:join(root,'qa',remote?'kitchen-live.png':'kitchen-local.png')});
    const canvas=page.locator('canvas');
    const start=await canvas.screenshot();
    await page.getByRole('button',{name:'车尾'}).click();
    assert.equal(await page.getByRole('button',{name:'车尾'}).getAttribute('aria-pressed'),'true');
    const rear = await canvas.screenshot();
    assert.ok(!start.equals(rear));
    const tread = page.getByRole('button',{name:'履带近景', exact:true});
    await tread.click();
    assert.equal(await tread.getAttribute('aria-pressed'),'true');
    const treadFrame = await canvas.screenshot({path:join(root,'qa',remote?'kitchen-live-tread.png':'kitchen-local-tread.png')});
    assert.ok(!rear.equals(treadFrame));
    const bucket = page.getByRole('button',{name:'铲斗近景', exact:true});
    await bucket.click();
    assert.equal(await bucket.getAttribute('aria-pressed'),'true');
    assert.ok(!treadFrame.equals(await canvas.screenshot({path:join(root,'qa',remote?'kitchen-live-bucket.png':'kitchen-local-bucket.png')})));
    await page.getByRole('button',{name:'线框'}).click();
    assert.match(await page.locator('#mode-label').textContent(),/线框/);
    await page.getByRole('button',{name:'显示桌面'}).click();
    assert.equal(await page.getByRole('button',{name:'显示桌面'}).getAttribute('aria-pressed'),'false');
    const pending=page.waitForEvent('download');
    await page.getByRole('link',{name:'下载几何 GLB'}).click();
    const download=await pending;
    assert.equal(download.suggestedFilename(),'Kitchen-Geometry.glb');
    const bytes=await readFile(await download.path());
    assert.ok(bytes.equals(await readFile(join(root,'kitchen','Kitchen-Geometry.glb'))));
    const data=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString());
    assert.deepEqual(data.nodes.filter(n=>n.mesh!==undefined).map(n=>n.name).sort(),['Bulldozer','Tabletop']);
    assert.equal(data.images?.length||0,0);
    assert.equal(data.textures?.length||0,0);
    await page.setViewportSize({width:390,height:844});
    await page.getByRole('button',{name:'前斜'}).click();
    await page.getByRole('button',{name:'线框'}).click();
    await page.getByRole('button',{name:'显示桌面'}).click();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
    await page.screenshot({path:join(root,'qa',remote?'kitchen-live-mobile.png':'kitchen-local-mobile.png'),fullPage:true});
    await tread.click();
    assert.equal(await tread.getAttribute('aria-pressed'),'true');
    await page.screenshot({path:join(root,'qa',remote?'kitchen-live-tread-mobile.png':'kitchen-local-tread-mobile.png')});
    await bucket.click();
    assert.equal(await bucket.getAttribute('aria-pressed'),'true');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
    await page.screenshot({path:join(root,'qa',remote?'kitchen-live-bucket-mobile.png':'kitchen-local-bucket-mobile.png')});
    assert.deepEqual(errors,[]);
    console.log('Loaded Kitchen, checked tread and bucket close-ups, toggled wireframe and table, and downloaded texture-free GLB.');
  } finally {await browser.close();}
} finally {await new Promise(ok=>server?server.close(ok):ok());}
