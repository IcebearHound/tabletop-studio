import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
const path = (name) => fileURLToPath(new URL(name, import.meta.url));
const local = process.argv.includes('--local-color');
await build({entryPoints:[path(local?'local-color-view.js':'view.js')],outfile:path(local?'local-color.js':'viewer.js'),bundle:true,minify:true,format:'iife',
  target:['chrome105','firefox105','safari16'],legalComments:'inline'});
