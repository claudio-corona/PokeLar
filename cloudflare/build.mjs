import {build} from 'vite';
import {readFile, readdir} from 'node:fs/promises';
import {join} from 'node:path';

// Never copy the PHP application, uploads or local configuration into Workers Assets.
const outDir = process.env.CF_BUILD_DIR || 'dist-cloudflare';
process.env.VITE_API_BASE_URL = '';
process.env.VITE_CF_SYNC = '1';
const files = [];
for (const name of await readdir('public')) {
  if (/^(Silph[^/]*|apple-touch-icon|pwa-[\w-]+|screensaver)\.png$/i.test(name))
    files.push(name);
}
for (const name of await readdir('public/assets/aistudio')) {
  if (/\.png$/i.test(name)) files.push('assets/aistudio/'+name);
}
await build({
  build: {outDir, copyPublicDir: false},
  plugins: [{
    name: 'pokelar-public-images',
    async buildStart() {
      for(const name of ['draco_decoder.js','draco_decoder.wasm','draco_wasm_wrapper.js']){
        this.emitFile({type:'asset',fileName:'studio-draco/'+name,source:await readFile(join('node_modules/three/examples/jsm/libs/draco/gltf',name))});
      }
      for (const fileName of files) this.emitFile({type:'asset', fileName, source:await readFile(join('public',fileName))});
    }
  }]
});
for (const path of await readdir(outDir,{recursive:true})) {
  if (/(^|\/)(api|uploads|\.[^/]+)(\/|$)|\.(php|sql|env|log|map)$/i.test(path)) throw Error('File riservato: '+path);
}
