// Run with node --test Web.Tests/sync-flow.test.cjs after building Web in Debug.
// Uses disposable SQLite databases and the real inventory UI with simulated native transports.
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const fs=require('node:fs'),path=require('node:path');
const {randomUUID}=require('node:crypto'), C=require('../InventoryUi/core.js');
const app=['icons.js','app.js'].map(file=>fs.readFileSync(path.join(__dirname,'../InventoryUi',file),'utf8')).join('\n;');
test('shared sign-in, read-only preview, explicit additions, refresh and stale-save protection',async t=>{
 const base=process.env.TRACKER_TEST_ORIGIN;
 if(!base){
  const configuration=process.env.SYNC_TEST_CONFIGURATION==='Release'?'Release':'Debug';
  const run=require('node:child_process').spawnSync('dotnet',['test',path.join(__dirname,'SiteSyncTracker.Web.Tests.csproj'),'-c',configuration,'--no-restore','--filter','FullyQualifiedName~CrossDeviceUi'],{encoding:'utf8',env:{...process.env,TRACKER_RUN_NODE:'1'}});
  assert.equal(run.status,0,run.stdout+run.stderr);
  return;
 }
 assert.match(base,/^http:\/\/(127\.0\.0\.1|localhost):[0-9]+$/);
 const credentials={email:randomUUID()+'@example.com',password:'Aa1!'+randomUUID()};
 const request=(url,init)=>fetch(base+url,init);
 const register=await request('/api/auth/register',{method:'POST',body:JSON.stringify(credentials),headers:{'Content-Type':'application/json'}});
 assert.equal(register.status,201);
 function client(kind,sku){
  const local={schema:1,revision:1,items:[{sku,name:sku,category:'Test',unit:'pcs',openingQuantity:3,reorderLevel:1,barcode:''}],movements:[]};
  const nodes={},operations=[];
  function nodeField(){return {addEventListener(){}}}
  function node(){return {value:'',hidden:true,children:[],elements:{password:{},sku:nodeField(),name:nodeField(),category:nodeField()},style:{},click(){return this.onclick()},setAttribute(){},after(){},prepend(){},addEventListener(){},getContext:()=>({}),
   append(...a){this.children.push(...a)},replaceChildren(...a){this.children=a},showModal(){this.open=true},close(){this.open=false}}}
  const el=id=>nodes[id]??=node();
  const win={scrollTo(){},addEventListener(){}};
  const bridge=async raw=>{
   const {action,id,payload}=JSON.parse(raw);
   if(action==='load')return win.stockNativeResult({id,value:structuredClone(local)});
   if(action==='dashboardReady')return;
   assert.equal(action,'cloud');
   const {operation,token,body}=payload;operations.push(operation);
   if(operation==='route')return win.stockNativeResult({id,value:{status:200,data:{revision:0,start:null,stops:[]}}});
   const headers={'Content-Type':'application/json'};if(token)headers.Authorization='Bearer '+token;
   const r=await request(operation==='login'?'/login':'/api/workspace',{method:{login:'POST',load:'GET',save:'PUT'}[operation],headers,body:JSON.stringify(body)});
   win.stockNativeResult({id,value:{status:r.status,data:await r.json()}});
  };
  if(kind==='android')win.StockNative={postMessage:bridge};
  if(kind==='windows')win.HybridWebView={SendRawMessage:bridge};
  let poll;
  const ready=vm.runInNewContext(app,{StockCore:C,window:win,crypto:{randomUUID},location:{pathname:'/workspace/index.html',search:'?mode=client'},
   requestAnimationFrame:fn=>fn(),URLSearchParams,fetch:(url,init)=>url==='/api/billing'?Promise.resolve(Response.json({ready:true,active:true})):request(url,init),Option:class{},FormData:class{constructor(form){return Object.entries(form.values)}},
   document:{getElementById:el,createElement:node,querySelectorAll:()=>[],querySelector:s=>s==='dialog[open]'?Object.values(nodes).find(n=>n.open):node(),addEventListener(){}},
   setInterval:fn=>{poll=fn},setTimeout:()=>{},alert:()=>{}});
  return {el,operations,local,refresh:()=>poll(),async login(){
   await ready;if(kind!=='website')el('connect').onclick();
   const form=el('loginForm');form.values=credentials;
   await form.onsubmit({target:form,preventDefault(){}});
   assert.equal(el('skuCount').textContent,0,el('message').textContent);
  }};
 }
 const phone=client('android','PHONE'),pc=client('windows','DESKTOP'),web=client('website','WEB');
 await phone.login();await pc.login();await web.login();
 await phone.el('reviewSync').onclick();await pc.el('reviewSync').onclick();
 assert.deepEqual(phone.operations,['login','load','route','load']);
 assert.equal(phone.el('syncDialog').open,true,phone.el('message').textContent);
 await phone.el('applySync').onclick();
 assert.equal(phone.el('skuCount').textContent,1,phone.el('message').textContent);
 await pc.el('applySync').onclick();
 assert.match(pc.el('message').textContent,/Another device/);
 await pc.el('reload').onclick();await pc.el('reviewSync').onclick();await pc.el('applySync').onclick();
 await web.refresh();await phone.refresh();
 for(const ui of [phone,pc,web])assert.equal(ui.el('skuCount').textContent,2,ui.el('message').textContent);
 await phone.el('reviewSync').onclick();
 assert.match(phone.el('message').textContent,/No new device/);
 assert.equal(phone.local.items.length,1);
 assert.equal(pc.local.items.length,1);
});
