import {execFileSync} from 'node:child_process';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const here=dirname(fileURLToPath(import.meta.url));
const args=process.argv.slice(2);
if (args.length && (args.length!==1 || args[0]!=='--refresh-assets')) {
  throw new Error('Usage: node build.mjs [--refresh-assets]');
}
if (args.length) {
  const python=process.env.EXHIBIT_PYTHON||(process.platform==='win32'?'python':'python3');
  execFileSync(python,[join(here,'prepare_assets.py')],{stdio:'inherit',env:{...process.env,PYTHONUTF8:'1'}});
}
await build({entryPoints:[join(here,'app.js')],bundle:true,minify:true,format:'iife',
  target:['chrome105','firefox105','safari16'],outfile:join(here,'assets/exhibit.js'),
  legalComments:'inline'});
console.log('Open index.html; no server required.');
