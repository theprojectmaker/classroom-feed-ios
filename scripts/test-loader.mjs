// A tiny Node module loader for the unit tests: lets plain Node read app files that import React and the device storage (src/lib.js),
// by giving them stand-ins, and fills in the ".js" the app's own imports leave out. Used by study-v4-test.mjs.
// The storage stand-in keeps everything in globalThis.__mem, so a test can see what the app "saved".
const STUBS = {
  react: 'export const useEffect=()=>{};export const useMemo=(f)=>f();export const useState=(v)=>[typeof v==="function"?v():v,()=>{}];export const useSyncExternalStore=(s,g)=>g();export default {};',
  lib: 'const m=(globalThis.__mem=globalThis.__mem||{});export const load=async(k,f)=>(k in m?JSON.parse(JSON.stringify(m[k])):f);export const save=async(k,v)=>{m[k]=JSON.parse(JSON.stringify(v));};export const drop=async(k)=>{delete m[k];};',
};
export async function resolve(specifier, context, next) {
  if (specifier === 'react') return { url: 'data:text/javascript,' + encodeURIComponent(STUBS.react), shortCircuit: true };
  if (/^\.\/lib(\.js)?$/.test(specifier) && /\/src\//.test(context.parentURL || '')) return { url: 'data:text/javascript,' + encodeURIComponent(STUBS.lib), shortCircuit: true };
  if (specifier.startsWith('.') && !/\.[cm]?js$/.test(specifier)) { try { return await next(specifier + '.js', context); } catch { /* fall through */ } }
  return next(specifier, context);
}
