import fs from "node:fs";
import { createHash } from "node:crypto";
const files = fs
  .readdirSync("dist", { recursive: true })
  .filter((f) => fs.statSync("dist/" + f).isFile() && f !== "sw.js")
  .map((f) => "/" + f.replaceAll("\\", "/"));
const hash = createHash("sha256");
for (const file of files) hash.update(fs.readFileSync("dist" + file));
fs.writeFileSync(
  "dist/sw.js",
  `
const name='cougar-'+ '${hash.digest("hex").slice(0, 16)}'
const files=${JSON.stringify(["/", ...files])}
self.oninstall=e=>e.waitUntil(caches.open(name).then(c=>c.addAll(files)))
self.onactivate=e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('cougar-')&&k!==name).map(k=>caches.delete(k)))).then(()=>clients.claim()))
self.onfetch=e=>{
 const url=new URL(e.request.url)
 if(url.origin===location.origin&&files.includes(url.pathname)&&e.request.method==='GET')
 e.respondWith(caches.open(name).then(c=>c.match(url.pathname)).then(r=>r||fetch(e.request)))
}
`,
);
