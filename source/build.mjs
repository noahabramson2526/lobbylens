import {build} from 'esbuild';import fs from 'fs';
const w=await build({entryPoints:['src/worker.js'],bundle:true,minify:true,format:'iife',write:false,target:'safari16'});
const src=w.outputFiles[0].text;
const a=await build({entryPoints:['src/app.js'],bundle:true,minify:true,format:'esm',write:false,target:'safari16',plugins:[{name:'w',setup(b){b.onResolve({filter:/^worker-source$/},()=>({path:'w',namespace:'w'}));b.onLoad({filter:/.*/,namespace:'w'},()=>({contents:src,loader:'text'}))}}]});
const js=a.outputFiles[0].text.replace(/<\/script/gi,'<\\/script').replace(/<!--/g,'<\\!--');
fs.mkdirSync('dist',{recursive:true});fs.writeFileSync('dist/index.html',fs.readFileSync('src/index.html','utf8').replace('/*APP*/',()=>js));
fs.copyFileSync('src/icon.png','dist/icon.png');console.log('index.html',(fs.statSync('dist/index.html').size/1024|0)+' KB','worker',(src.length/1024|0)+' KB');
