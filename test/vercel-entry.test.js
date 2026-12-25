import assert from 'node:assert/strict';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { test } from 'node:test';

// Use an actual module import, as the hosted runtime does. The child reports
// the ephemeral port via an instrumented listen call, never by parsing logs.
test('hosting entry starts on import and serves the real app with family sandbox off', {timeout:10000}, async () => {
  const child=spawn(process.execPath,['--input-type=module','-e',`
    import http from 'node:http';
    const listen=http.Server.prototype.listen;
    http.Server.prototype.listen=function (...args) {
      this.once('listening',()=>process.send(this.address().port));
      return listen.apply(this,args);
    };
    await import('./server.js');
  `],{stdio:['ignore','ignore','pipe','ipc'],env:{...process.env,PORT:'0',PAGEPAL_AI_PROVIDER:'anthropic',PAGEPAL_TEACHING_PROVIDER:'anthropic',ANTHROPIC_API_KEY:'',PAGEPAL_FAMILY_MODE:'sandbox'}});
  const exit=once(child,'exit');
  try {
    const port=await Promise.race([once(child,'message').then(([p])=>p),exit.then(([code])=>{throw new Error(`Entrypoint exited (${code}) before listen`);})]);
    assert.ok(Number.isInteger(port));
    const origin=`http://127.0.0.1:${port}`;
    const root=await fetch(origin);assert.equal(root.status,200);assert.match(await root.text(),/Page to Lesson/);
    const info=await fetch(`${origin}/api/capabilities`);assert.equal(info.status,200);assert.equal((await info.json()).vision,false);
    assert.equal((await fetch(`${origin}/styles.css`)).status,200);
    assert.equal((await fetch(`${origin}/api/parent/me`)).status,503);
  } finally {child.kill();await exit;}
});

test('hosting includeFiles packages the dynamically selected OCR binaries',async()=>{
  const {readFile,access}=await import('node:fs/promises');
  const {createRequire}=await import('node:module');
  const config=JSON.parse(await readFile(new URL('../vercel.json',import.meta.url),'utf8'));
  assert.match(config.functions['server.js'].includeFiles,/node_modules\/tesseract\.js-core\/\*\.wasm/);
  const require=createRequire(import.meta.url);
  for(const suffix of ['','-simd','-relaxedsimd','-lstm','-simd-lstm','-relaxedsimd-lstm'])await access(require.resolve(`tesseract.js-core/tesseract-core${suffix}`).replace(/\.js$/,'.wasm'));
});

test('the main-based preview build refuses Vercel Production', {timeout:10000}, async () => {
  const child=spawn(process.execPath,['--input-type=module','-e',`
    import http from 'node:http';
    const listen=http.Server.prototype.listen;
    http.Server.prototype.listen=function (...args) {
      this.once('listening',()=>process.send(this.address().port));
      return listen.apply(this,args);
    };
    await import('./server.js');
  `],{stdio:['ignore','ignore','pipe','ipc'],env:{...process.env,PORT:'0',VERCEL:'1',VERCEL_ENV:'production'}});
  const exit=once(child,'exit');
  try {
    const port=await Promise.race([once(child,'message').then(([p])=>p),exit.then(([code])=>{throw new Error(`Entrypoint exited (${code}) before listen`);})]);
    const res=await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(res.status,503);
    assert.match((await res.json()).error,/restricted to Preview/);
  } finally {child.kill();await exit;}
});
