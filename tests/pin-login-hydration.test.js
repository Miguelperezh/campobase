import { makeAppPinFixture, sessionFor, tick } from './helpers/firebase-pin-fixture.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const appCode=readFileSync(new URL('../js/app.js',import.meta.url),'utf8');
const authCode=readFileSync(new URL('../js/saas-auth-ui-v2.js',import.meta.url),'utf8');
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
test('PIN titular no revela la app hasta autenticar, descargar y cargar sus datos', async () => {
  const authentication = deferred(), download = deferred();
  const app = await makeAppPinFixture();
  app.context.signInWithCampoBasePin = () => authentication.promise;
  app.context.synchronizeCloud = () => download.promise;
  const pending = app.context.loginWithPin('3472');
  await tick();
  assert.deepEqual(app.events, []);
  authentication.resolve(sessionFor('owner'));
  await tick();
  assert.deepEqual(app.events, ['vincular']);
  assert.equal(app.dialog.open, true);
  download.resolve({ online: true });
  await pending;
  assert.deepEqual(app.events, ['vincular', 'cargar', 'owner', 'cerrar', 'render']);
});

test('restaurar cuenta autenticada no convierte el PIN de delegado en titular ni abre antes de descargar',async()=>{
 const loading=deferred(),events=[];const dialog={open:true,close(){this.open=false;events.push('close');}};
 const app={state:{role:null},synchronizeCloud:async()=>{await loading.promise;events.push('download');},refresh:async()=>events.push('refresh'),renderAll:()=>events.push('render'),applyRole:role=>events.push(role)};
 const context={hasUsableTeamSnapshot:()=>false,isPinAccessLocked:()=>false,getPinAccessRevision:()=>0,getCurrentSession:async()=>({user:{id:'delegate',app_metadata:{campobase_role:'delegate_pin',campobase_owner_id:'owner'}}}),getBoundSaasUserId:()=> 'delegate',markBrowserSessionActive(){},getProfileOrFallback:async()=>({role:'delegate'}),waitForApp:async()=>app,sessionStorage:{getItem:()=> 'delegate',setItem(){}},document:{body:{classList:{remove(){},toggle(){}}},documentElement:{dataset:{}}},$:selector=>selector==='#auth-dialog'?dialog:null,console};
 vm.createContext(context);const start=authCode.indexOf('async function unlockBoundSession(');vm.runInContext(authCode.slice(start,authCode.indexOf('async function handlePersistentSession',start)),context);
 const result=vm.runInContext('unlockBoundSession({})',context);await new Promise(r=>setImmediate(r));assert.equal(dialog.open,true);assert.equal(app.state.role,null);
 loading.resolve();await result;assert.equal(app.state.role,'delegate');assert.equal(app.state.delegateMode,true);assert.equal(dialog.open,false);assert.deepEqual(events,['download','refresh','render','delegate','close']);
});

test('el acceso PIN importa la vinculación real de cuenta',()=>{
 assert.match(appCode,/import \{[^}]*\bsetBoundSaasUserId\b[^}]*\} from '\.\/auth-manager\.js'/);
});

test('una restauración cloud empezada antes de cerrar sesión no reabre ni cambia el rol PIN',async()=>{
 const loading=deferred();let revision=4,locked=false;const events=[];
 const dialog={open:true,close(){events.push('close');}};
 const app={state:{role:null},synchronizeCloud:async()=>loading.promise,refresh:async()=>{},renderAll:()=>events.push('render'),applyRole:()=>events.push('role')};
 const context={hasUsableTeamSnapshot:()=>false,isPinAccessLocked:()=>locked,getPinAccessRevision:()=>revision,getCurrentSession:async()=>({user:{id:'owner'}}),getBoundSaasUserId:()=> 'owner',markBrowserSessionActive(){},getProfileOrFallback:async()=>({role:'coach'}),waitForApp:async()=>app,sessionStorage:{getItem:()=> 'owner',setItem(){}},document:{body:{classList:{remove(){},toggle(){}}},documentElement:{dataset:{}}},$:()=>dialog,console};
 vm.createContext(context);const start=authCode.indexOf('async function unlockBoundSession(');vm.runInContext(authCode.slice(start,authCode.indexOf('async function handlePersistentSession',start)),context);
 const restore=vm.runInContext('unlockBoundSession({})',context);await new Promise(r=>setImmediate(r));locked=true;revision++;loading.resolve();assert.equal(await restore,false);assert.equal(app.state.role,null);assert.deepEqual(events,[]);
});
