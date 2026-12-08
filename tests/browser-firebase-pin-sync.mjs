import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const root = process.cwd();
const baseline = process.env.CAMPOBASE_BASELINE_SHA;
const { recordEnvelope } = await import(pathToFileURL(root + '/js/firebase-model.js'));
const { PIN_IDENTITIES } = await import(pathToFileURL(root + '/js/firebase-config.js'));
const url = 'http://127.0.0.1:4296/';
const team = 'prueba';
const prefix = 'teams/' + team;
const ownerId = 'titular-original';
const adminAuthUid = 'campobase-pin-owner-test';
const delegateAuthUid = 'campobase-pin-delegate-test';
const demoAuthUid = 'campobase-pin-demo-test';
const early = Date.now() - 300000;
const ownerPin = '48973';
const delegatePin = '53291';
const demoPin = '13849';
const accounts = new Map([
 [PIN_IDENTITIES.ownerEmail, [adminAuthUid, ownerPin, PIN_IDENTITIES.pinSalt]],
 [PIN_IDENTITIES.delegateEmail, [delegateAuthUid, delegatePin, PIN_IDENTITIES.pinSalt]],
 [PIN_IDENTITIES.demoEmail, [demoAuthUid, demoPin, PIN_IDENTITIES.demoPinSalt]],
]);
const documents = new Map([
 ['users/' + adminAuthUid, {teamId:team,pinOwnerUid:ownerId,pinRole:'owner'}],
 ['users/' + delegateAuthUid, {teamId:team,pinOwnerUid:ownerId,pinRole:'delegate'}],
 [prefix, {ownerUid:ownerId,memberRoles:{[adminAuthUid]:'owner',[delegateAuthUid]:'delegate'},delegatePermissions:['calendario'],accessState:'gift_free'}],
 [prefix+'/settings/entrenador', recordEnvelope({store:'settings',recordId:'entrenador',updatedAt:early,payload:{id:'entrenador',recordType:'staffMember',name:'Titular ficticio',role:'head_coach',photo:''}})],
 [prefix+'/settings/main', recordEnvelope({store:'settings',recordId:'main',updatedAt:early,payload:{id:'main',teamName:'Equipo ficticio',format:'F7',theme:{fontColor:'#123456'}}})],
 [prefix+'/players/ficticio', recordEnvelope({store:'players',recordId:'ficticio',updatedAt:early,payload:{id:'ficticio',name:'Jugador ficticio',number:7}})],
 [prefix+'/players/ficticio/privateProfile/profile', {payload:{fatherPhone:'000000001'},_cb:{updatedAt:early}}],
 [prefix+'/syncMeta/deleted', {payload:{matches:{'baja-previa':early}}}],
 [prefix+'/matches/m1', recordEnvelope({store:'matches',recordId:'m1',updatedAt:early,payload:{id:'m1',opponent:'Visitante',date:'2026-12-20',notes:'Original'}})],
]);
let commits = 0;
let heldSettingsRead;
const authCode = `
const key = 'fake-firebase-auth';
let active = JSON.parse(sessionStorage.getItem(key) || 'null');
const listeners = new Set();
const auth = {get currentUser(){return active;},async authStateReady(){}};
export function getAuth(){return auth;}
export const browserLocalPersistence={}, browserSessionPersistence={};
export async function setPersistence(){}
export function onAuthStateChanged(_, fn){listeners.add(fn);queueMicrotask(()=>fn(active));return ()=>listeners.delete(fn);}
export async function signInWithEmailAndPassword(_,email,password){
 const user=await window.fakeBackend({action:'login',email,password});
 if(!user){const e=new Error('PIN de prueba no válido');e.code='auth/invalid-credential';throw e;}
 active=user; sessionStorage.setItem(key,JSON.stringify(user)); for(const fn of listeners)fn(user); return {user};
}
export async function signOut(){active=null;sessionStorage.removeItem(key);for(const fn of listeners)fn(null);}
`;
const firestoreCode = `
import {getAuth} from './firebase-auth.js';
const db = {};
const call = (action, data={})=>window.fakeBackend({action,uid:getAuth().currentUser?.uid,...data});
const snap=(path,data,version)=>({exists:()=>data!==null,data:()=>data,id:path.split('/').at(-1),version});
export function initializeFirestore(){return db;}
export function getFirestore(){return db;}
export const persistentLocalCache=()=>({}), persistentMultipleTabManager=()=>({});
export const doc=(_, ...parts)=>parts.join('/');
export const collection=doc;
export const query=(path,...filters)=>({path,filters});
export const where=(field,op,value)=>({field,op,value});
export const limit=()=>{};
export async function getDoc(path){const {data,version}=await call('get',{path});return snap(path,data,version);}
export const getDocFromServer=getDoc;
export async function getDocs(input, watcher=false){
 return {docs:(await call('list',{input,watcher})).map(({path,data})=>snap(path,data))};
}
export const getDocsFromServer=getDocs;
export async function runTransaction(_,fn){
 for(let attempt=0;attempt<5;attempt++){
  const writes=[],reads={};
  const result=await fn({
   async get(path){if(writes.length)throw Error('Firestore exige leer antes de escribir');const s=await getDoc(path);reads[path]=s.version;return s;},
   set(path,data,options){writes.push({path,data,merge:!!options?.merge});},
   update(path,data){writes.push({path,data,merge:true});},
  });
  if(await call('commit',{writes,reads}))return result;
 }
 throw Error('Conflicto de transacciones de prueba');
}
const watchers = [];
window.fakeEmit = ()=>{
 for (const w of [...watchers])w().catch(()=>{});
};
export function onSnapshot(input,next,error){
 let last='';
 const notify=async ()=>{
  try {
   if(typeof input==='object' || /^teams\\/[^/]+\\/[^/]+$/.test(input)){
    const snapshot=await getDocs(input,true);
    const changed=snapshot.docs.filter(d=>JSON.stringify(d.data())!==JSON.parse(last||'{}')[d.id]);
    last=JSON.stringify(Object.fromEntries(snapshot.docs.map(d=>[d.id,JSON.stringify(d.data())])));
    if(changed.length)next({docChanges:()=>changed.map(doc=>({type:'modified',doc}))});
   }else{
    const snapshot=await getDoc(input);
    const fingerprint=JSON.stringify(snapshot.data());
    if(fingerprint!==last){last=fingerprint;next(snapshot);}
   }
  } catch(e){error(e);}
 };
 watchers.push(notify);void notify();
 return ()=>{const i=watchers.indexOf(notify);if(i>=0)watchers.splice(i,1);};
}
`;
const fileChanges = baseline ? new Set(execFileSync('git', ['diff', '--name-only', baseline], { encoding: 'utf8' }).trim().split('\n')) : new Set();
const pages = [];
function checkAccess(uid,path,write=false) {
 if(path.startsWith('users/')) { assert.equal(path,'users/'+uid); return; }
 assert.ok(path===prefix || path.startsWith(prefix+'/'));
 const role=documents.get(prefix).memberRoles[uid];
 assert.ok(role);
 if(role==='owner') return;
 assert.equal(write,false);
 assert.ok(!path.includes('/private/')&&!path.includes('/privateProfile/'));
}
function backend({page},{action,uid,path,input,watcher,email,password,writes,reads}) {
 if(action==='login'){
  const account=accounts.get(email);
  if(!account || createHash('sha256').update(account[2]+':'+account[1]).digest('hex')!==password) return null;
  return {uid:account[0],email};
 }
 assert.ok(uid,'Una lectura o escritura llegó sin autenticar');
 if(action==='get'){checkAccess(uid,path);const data=documents.get(path)??null;return {data,version:JSON.stringify(data)};}
 if(action==='list'){
  const key=typeof input==='string'? input : input.path;
  checkAccess(uid,key);
  const snapshot = [...documents.entries()].filter(([p,d])=>p.startsWith(key+'/')&&!p.slice(key.length+1).includes('/')
     && (!input.filters || input.filters.every(f=> f.op!=='in'||f.value.includes(d._cb?.recordType))))
     .map(([path,data])=>({path,data:structuredClone(data)}));
  if(!watcher && heldSettingsRead?.page===page && key===prefix+'/settings'){
   const held=heldSettingsRead;
   heldSettingsRead=undefined;
   held.capture();
   return held.release.then(()=>snapshot);
  }
  return snapshot;
 }
 if(action==='commit'){
  if(Object.entries(reads).some(([p,v])=>v!==JSON.stringify(documents.get(p)??null)))return false;
  for(const w of writes){checkAccess(uid,w.path,true);documents.set(w.path,w.merge?{...documents.get(w.path),...w.data}:w.data);}
  if(writes.length){commits++;for(const p of pages)setTimeout(()=>p.evaluate(()=>window.fakeEmit?.()).catch(()=>{}),10);}
  return true;
 }
 throw Error('Acción no implementada');
}
function responseType(path) {
 if(path.endsWith('.js')||path.endsWith('.mjs'))return 'application/javascript';
 if(path.endsWith('.html')) return 'text/html';
 if(path.endsWith('.json')) return 'application/json';
 if(path.endsWith('.css')) return 'text/css';
 return 'application/octet-stream';
}
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
async function newPage(mobile=false) {
 const context=await browser.newContext({viewport:{width:mobile?390:1440,height:mobile?844:900},serviceWorkers:'block'});
 await context.addInitScript(()=>Object.defineProperty(navigator,'onLine',{configurable:true,get:()=>!window.testOffline}));
 await context.exposeBinding('fakeBackend',backend);
 await context.route('**/*',async route=>{
  const parsed=new URL(route.request().url());
  if(parsed.origin!==new URL(url).origin)return route.abort();
  const file=parsed.pathname.slice(1)||'index.html';
  if(file==='vendor/firebase/firebase-app.js')return route.fulfill({contentType:'application/javascript',body:'export function getApps(){return [];} export function initializeApp(options){return {options};}'});
  if(file==='vendor/firebase/firebase-auth.js')return route.fulfill({contentType:'application/javascript',body:authCode});
  if(file==='vendor/firebase/firebase-firestore.js')return route.fulfill({contentType:'application/javascript',body:firestoreCode});
  try {
   const body = baseline && fileChanges.has(file)
     ? execFileSync('git',['show',baseline+':'+file],{maxBuffer:15*1024*1024})
     : await readFile(root+'/'+file);
   await route.fulfill({contentType:responseType(file),body});
  }catch{await route.fulfill({status:404});}
 });
 const p=await context.newPage();
 pages.push(p);
 p.on('pageerror',err=>console.log('Error app',err.message));
 p.on('console',msg=>{if(msg.type()==='error'&&!/Failed to load resource/.test(msg.text()))console.log('Error consola',msg.text().slice(0,200));if(msg.type()==='warning'&&/sync|Firebase|Preparar|Firestor/i.test(msg.text()))console.log('Aviso',msg.text().slice(0,175));});
 const start=Date.now();
 await p.goto(url,{waitUntil:'commit'});
 await p.locator('#auth-dialog[open] #auth-form [name=pin]').waitFor({timeout:15000});
 console.log('Pantalla PIN',mobile?'móvil':'escritorio',Date.now()-start,'ms');
 return p;
}
async function pin(page, code, role){
 const start=Date.now();
 await page.locator('#auth-dialog #auth-form [name=pin]').fill(code);
 await page.locator('#auth-submit-btn').click();
 await page.waitForFunction(r=>window.__campobase?.state.role===r,role,{timeout:13000}).catch(async e=>{
  console.log('Estado acceso',await page.locator('#auth-error').textContent(),await page.evaluate(()=>window.__campobase?.state.cloudError));
  throw e;
 });
 console.log('Datos listos',role,Date.now()-start,'ms');
}
async function db(page, method, ...args){
 return page.evaluate(async ({method,args})=>{
  const store=await import('./js/db.js');
  return store[method](...args);
 },{method,args});
}
async function update(page){
 await page.locator('#manual-refresh').click();
 await page.waitForFunction(()=>!document.querySelector('#manual-refresh')?.disabled,undefined,{timeout:10000});
 assert.match(await page.locator('#manual-refresh').getAttribute('title'),/Sincronizado/);
 assert.equal(await page.locator('#manual-refresh').textContent(),'Actualizar');
}
try{
 const [a,b]=await Promise.all([newPage(true),newPage()]);
 await pin(a,ownerPin,'owner');
 if(baseline)process.exitCode=2;
 else{
  await pin(b,ownerPin,'owner');
  assert.equal(await db(a,'currentDatabaseName'),'campobase_'+ownerId);
  assert.equal(await db(b,'currentDatabaseName'),'campobase_'+ownerId);
  await a.getByRole('button',{name:'Equipo',exact:true}).click();
  await a.locator('#plantilla.active .plantilla-staff-card[data-staff-id="entrenador"]').waitFor({state:'visible'});
  assert.equal(await a.locator('#plantilla .plantilla-staff-card[data-staff-id="entrenador"] img').count(),0);
  const baseStaff=await db(b,'getOne','settings','entrenador');
  const currentMatch=await db(a,'getOne','matches','m1');
  for(const page of [a,b])await page.evaluate(()=>{window.testOffline=true;window.dispatchEvent(new Event('offline'));});
  await db(a,'put','matches',{...currentMatch,notes:'Trabajo del móvil'});
  await db(a,'put','settings',{...await db(a,'getOne','settings','main'),theme:{fontColor:'#006699'}});
  await db(b,'put','settings',{id:'segundo',recordType:'staffMember',name:'Segundo ficticio',role:'assistant_coach'});
  await db(b,'put','settings',{...baseStaff,photo:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR42mNgAAAAAgAB4iG8MwAAAABJRU5ErkJggg=='});
  await db(a,'put','trainings',{id:'alta-offline',date:'2026-12-05',kind:'training',attendance:[{playerId:'ficticio',status:'present'}],completed:true});
  await a.evaluate(()=>sessionStorage.setItem('test-offline-after-load','1'));
  await a.addInitScript(()=>{if(sessionStorage.getItem('test-offline-after-load')==='1')window.testOffline=true;});
  await a.reload({waitUntil:'commit'});
  await a.waitForFunction(()=>window.__campobase?.state.role==='owner',undefined,{timeout:6500});
  assert.equal((await db(a,'getOne','trainings','alta-offline')).completed,true);
  assert.equal((await db(a,'getOne','matches','m1')).notes,'Trabajo del móvil');
  assert.equal(documents.has(prefix+'/trainings/alta-offline'),false);
  await a.locator('#plantilla.active .plantilla-staff-card[data-staff-id="entrenador"]').waitFor({state:'visible',timeout:6500});
  await a.evaluate(()=>{sessionStorage.removeItem('test-offline-after-load');window.testOffline=false;window.dispatchEvent(new Event('online'));});
  await b.evaluate(()=>{window.testOffline=false;window.dispatchEvent(new Event('online'));});
  await b.waitForFunction(async()=>Boolean(await (await import('./js/db.js')).getOne('trainings','alta-offline')),undefined,{timeout:12000});
  console.log('La asistencia guardada sin conexión sobrevive a la reapertura del móvil y se envía al recuperar cobertura');
  await a.locator('#plantilla.active .plantilla-staff-card[data-staff-id="segundo"]').waitFor({state:'visible',timeout:12000});
  const mobilePhoto=a.locator('#plantilla.active .plantilla-staff-card[data-staff-id="entrenador"] img');
  await mobilePhoto.waitFor({state:'visible',timeout:12000});
  assert.equal(await mobilePhoto.getAttribute('src'),documents.get(prefix+'/settings/entrenador').payload.photo);
  await a.locator('#plantilla.active .plantilla-staff-manage').click();
  await a.locator('#cuerpo-tecnico.active .staff-card[data-staff-id="segundo"]').waitFor({state:'visible',timeout:12000});
  const staffPhoto=a.locator('#cuerpo-tecnico.active .staff-card[data-staff-id="entrenador"] img');
  await staffPhoto.waitFor({state:'visible',timeout:12000});
  assert.equal(await staffPhoto.getAttribute('src'),documents.get(prefix+'/settings/entrenador').payload.photo);
  console.log('Equipo recibió automáticamente la ficha y la foto en las dos vistas móviles');
  const currentStaff=await db(b,'getOne','settings','entrenador');
  let releaseSnapshot;
  const release=new Promise(resolve=>{releaseSnapshot=resolve;});
  let capture;
  const captured=new Promise(resolve=>{capture=resolve;});
  heldSettingsRead={page:a,capture,release};
  await a.evaluate(()=>window.dispatchEvent(new Event('focus')));
  const captureTimer=setTimeout(()=>releaseSnapshot(),5000);
  await Promise.race([captured,new Promise((_,reject)=>setTimeout(()=>reject(new Error('No se inició la lectura retenida')),4500))]);
  try {
   await db(b,'put','settings',{...currentStaff,name:'Cambio simultáneo del entrenador'});
   assert.equal(documents.get(prefix+'/settings/entrenador').payload.name,'Cambio simultáneo del entrenador');
   await a.waitForTimeout(900);
  } finally {clearTimeout(captureTimer);releaseSnapshot();}
  await a.locator('#cuerpo-tecnico.active .staff-card[data-staff-id="entrenador"] .staff-name')
   .getByText('Cambio simultáneo del entrenador',{exact:true}).waitFor({state:'visible',timeout:6500});
  console.log('Un aviso recibido durante la descarga provoca una segunda lectura automática');
  for(const page of [a,b]){
   assert.equal((await db(page,'getOne','matches','m1')).notes,'Trabajo del móvil');
   const main=await db(page,'getOne','settings','main');
   assert.match((await db(page,'getOne','settings','entrenador')).photo,/^data:image\/png/);
   assert.equal(main.theme.fontColor,'#006699');
   assert.equal((await db(page,'getOne','settings','segundo')).name,'Segundo ficticio');
   assert.equal((await db(page,'getOne','trainings','alta-offline')).completed,true);
  }
  await db(a,'remove','trainings','alta-offline');
  await update(b);
  assert.equal(await db(b,'getOne','trainings','alta-offline'),undefined);
  assert.ok(documents.get(prefix+'/trainings/alta-offline')._cb.deletedAt);
  await b.goto(url+'modo-campo-directo.html',{waitUntil:'commit'});
  await b.waitForFunction(()=>window.__CAMPOBASE_CACHE__?.fromServer===true,undefined,{timeout:8000}).catch(async error=>{
    console.log('Modo Campo', await b.locator('#sync').textContent());
    throw error;
  });
  assert.equal(await b.locator('#campo-team-name').textContent(),'Equipo ficticio');
  console.log('Modo Campo lee Firebase en el perfil titular');
  await a.evaluate(()=>window.__campobase.logoutUser());
  await pin(a,delegatePin,'delegate');
  assert.equal(await db(a,'currentDatabaseName'),'campobase_'+delegateAuthUid);
  assert.equal((await db(a,'getOne','players','ficticio'))?.fatherPhone,undefined);
  assert.equal(await db(a,'getOne','settings','entrenador'),undefined);
  assert.ok(await db(a,'getOne','matches','m1'));
  documents.get(prefix).delegatePermissions=[];
  await a.evaluate(()=>window.fakeEmit());
  await a.waitForFunction(()=>!window.__campobase.getDelegatePermissions().includes('calendario'),undefined,{timeout:12000});
  await a.evaluate(()=>window.__campobase.logoutUser());
  await pin(a,demoPin,'demo');
  const before=commits;
  await db(a,'put','settings',{id:'demo-aislado',recordType:'staffMember',name:'Demo'});
  assert.equal(commits,before);
  assert.ok(!documents.has(prefix+'/settings/demo-aislado'));
  console.log('OK: dos perfiles, actualización manual, recepción en tiempo real, divergencia, offline con recarga, baja, delegado y demo aislados. Escrituras sintéticas:',commits);
 }
} finally { await browser.close(); }
