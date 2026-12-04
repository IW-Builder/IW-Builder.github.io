// Builds debug/index.html from the template and the readable bookmarklet source.
// Run from the repo root: npm i --no-save terser@5 && node debug/build.js
// The exporter is minified, then deflated and base64-encoded inside a small
// loader, because Edge's favorites editor cuts bookmarks off at about 10,000
// characters. The page also offers the minified code for the browser console.
// Phones get a short bookmark instead (Chrome on Android keeps only the first
// 5,000 characters): it fetches debug/builds/<sha12>.js from this site, checks
// its SHA-256, and runs it. Each build's file is kept, so older phone bookmarks
// keep working.
const fs = require('fs');
const zlib = require('zlib');
const crypto = require('crypto');
let terser;
try { terser = require('terser'); }
catch { console.error('Needs terser: npm i --no-save terser@5'); process.exit(1); }

const encode = loader => 'javascript:' + loader.replace(/[%\s"<>#\\^`{|}]/g, c => '%' + c.charCodeAt(0).toString(16).padStart(2, '0').toUpperCase());

(async () => {
  const src = fs.readFileSync('debug/IW-Debug-Exporter-bookmarklet.js', 'utf8');
  new Function(src); // syntax check
  const { code } = await terser.minify(src, { compress: false, mangle: true, format: { ascii_only: true } });
  new Function(code);
  const packed = zlib.deflateRawSync(code, { level: 9 }).toString('base64');
  if (zlib.inflateRawSync(Buffer.from(packed, 'base64')).toString() !== code) throw new Error('packing does not round-trip');
  const loader = '(async()=>{try{Function(await new Response(new Blob([Uint8Array.from(atob("' + packed +
    '"),c=>c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text())()}' +
    'catch(e){alert("IW Debug Exporter could not start ("+e.message+"). Use the console method on the install page.")}})()';
  new Function(loader);
  const bookmark = encode(loader);

  const hash = crypto.createHash('sha256').update(code, 'utf8').digest('hex');
  const file = 'debug/builds/' + hash.slice(0, 12) + '.js';
  fs.mkdirSync('debug/builds', { recursive: true });
  fs.writeFileSync(file, code);
  const short = '(async()=>{const u="https://iw-builder.github.io/' + file + '";try{const r=await fetch(u);if(!r.ok)throw Error("HTTP "+r.status);' +
    'const t=await r.text(),h=[...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(t)))].map(b=>b.toString(16).padStart(2,"0")).join("");' +
    'if(h!=="' + hash + '")throw Error("the file is not the expected build");Function(t)()}' +
    'catch(e){alert("IW Debug Exporter could not load "+u+" ("+e.message+"). Check your connection, or reinstall the bookmark from iw-builder.github.io/debug.")}})()';
  new Function(short);
  const phone = encode(short);

  const html = fs.readFileSync('debug/index.template.html', 'utf8')
    .replace('"__BOOKMARK__"', () => JSON.stringify(bookmark))
    .replace('"__PHONE__"', () => JSON.stringify(phone))
    .replace('"__CONSOLE__"', () => JSON.stringify(code));
  fs.writeFileSync('debug/index.html', html);
  console.log('debug/index.html written, bookmark', bookmark.length, 'chars, phone bookmark', phone.length, 'chars,', file);
})();
