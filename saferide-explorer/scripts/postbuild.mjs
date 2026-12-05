import {readFile,mkdir,writeFile} from 'node:fs/promises';
await mkdir('dist/showcase',{recursive:true});
const html=await readFile('dist/index.html','utf8');
await writeFile('dist/showcase/index.html',html.replace('<head>','<head><base href="../">'));
