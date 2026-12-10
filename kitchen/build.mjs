import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
const path = (name) => fileURLToPath(new URL(name, import.meta.url));
await build({entryPoints:[path('view.js')],outfile:path('viewer.js'),bundle:true,minify:true,format:'iife',
  target:['chrome105','firefox105','safari16'],legalComments:'inline'});
