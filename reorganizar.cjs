const fs = require('node:fs');
const path = require('node:path');
const root = __dirname;
const read = name => fs.readFileSync(path.join(root,name),'utf8');
const write = (name, text) => fs.writeFileSync(path.join(root,name),text);
if (!fs.existsSync(path.join(root,'masajes.html'))) {
  write('masajes.html',read('index.html'));
}
let full = read('masajes.html');
full = full.replaceAll('src="assets/', 'src="/assets/').replaceAll('href="assets/', 'href="/assets/').replace('href="styles.css"','href="/styles.css"').replace('src="script.js"','src="/script.js"');
if (!full.includes('Todos mis enlaces')) full = full.replace('<nav class="nav" data-nav>', '<nav class="nav" data-nav>\n        <a href="/">Todos mis enlaces</a>');
write('masajes.html',full);
let hub = read('enlaces.html');
hub = hub.replaceAll('href="./#turnos"','href="/masajes#turnos"').replaceAll('href="./"','href="/masajes"').replaceAll('src="assets/','src="/assets/').replaceAll('href="assets/','href="/assets/').replaceAll("url('assets/", "url('/assets/");
write('enlaces.html',hub);
write('index.html',hub);
let server = read('serve-tosilab.js');
if(!server.includes('["/masajes",')) server = server.replace('const files = new Map([','const files = new Map([\n  ["/masajes", ["masajes.html", "text/html; charset=utf-8"]],\n  ["/masajes.html", ["masajes.html", "text/html; charset=utf-8"]],');
write('serve-tosilab.js',server);
const output = path.join(root,'.cloudflare-public');
fs.mkdirSync(output,{recursive:true});
for(const name of ['index.html','enlaces.html','masajes.html','styles.css','script.js','agenda.html','agenda-admin.js']) fs.copyFileSync(path.join(root,name),path.join(output,name));
fs.cpSync(path.join(root,'assets'),path.join(output,'assets'),{recursive:true});
console.log('Portada, tratamientos y agenda preparados para Cloudflare.');
