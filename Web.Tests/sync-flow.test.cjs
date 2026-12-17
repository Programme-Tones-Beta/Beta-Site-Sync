// Run with node --test Web.Tests/sync-flow.test.cjs after building Web in Debug.
// Uses disposable SQLite databases and the real inventory UI with simulated native transports.
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawn}=require('node:child_process');
const {randomUUID}=require('node:crypto'), C=require('../InventoryUi/core.js');
const app=['icons.js','app.js'].map(file=>fs.readFileSync(path.join(__dirname,'../InventoryUi',file),'utf8')).join('\n;');
test('shared sign-in, read-only preview, explicit additions, refresh and stale-save protection',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sitesync-sync-'));
 const configuration=process.env.SYNC_TEST_CONFIGURATION==='Release'?'Release':'Debug';
 const server=spawn('dotnet',['bin/'+configuration+'/net10.0/SiteSyncTracker.Web.dll'],{
  cwd:path.join(__dirname,'../Web'),windowsHide:true,
  env:{...process.env,ASPNETCORE_ENVIRONMENT:'Testing',DOTNET_ENVIRONMENT:'Testing',
   ASPNETCORE_URLS:'http://127.0.0.1:0',DisableHttpsRedirection:'true',
   SiteSync__DataDirectory:dir,SiteSync__BackupContainer:'',Admin__Email:'',Admin__Password:'',
   ConnectionStrings__Inventory:'Data Source='+path.join(dir,'inventory.db'),
   ConnectionStrings__Identity:'Data Source='+path.join(dir,'identity.db'),Logging__LogLevel__Default:'Information'}
 });
 t.after(()=>server.kill());
 const base=await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('Test server did not start')),20000);
  server.on('exit',()=>{clearTimeout(timer);reject(Error('Test server stopped'));});
  server.stdout.on('data',chunk=>{const m=String(chunk).match(/Now listening on: (http:\/\/127\.0\.0\.1:\d+)/);if(m){clearTimeout(timer);resolve(m[1]);}});
 });
 const credentials={email:randomUUID()+'@example.com',password:'Aa1!'+randomUUID()};
 const request=(url,init)=>fetch(base+url,init);
 const register=await request('/api/auth/register',{method:'POST',body:JSON.stringify(credentials),headers:{'Content-Type':'application/json'}});
 assert.equal(register.status,201);
 function client(kind,sku){
  const local={schema:1,revision:1,items:[{sku,name:sku,category:'Test',unit:'pcs',openingQuantity:3,reorderLevel:1,barcode:''}],movements:[]};
  const nodes={},operations=[];
  function node(){return {value:'',hidden:true,children:[],elements:{password:{}},getContext:()=>({}),
   append(...a){this.children.push(...a)},replaceChildren(...a){this.children=a},showModal(){this.open=true},close(){this.open=false}}}
  const el=id=>nodes[id]??=node();
  const win={addEventListener(){}};
  const bridge=async raw=>{
   const {action,id,payload}=JSON.parse(raw);
   if(action==='load')return win.stockNativeResult({id,value:structuredClone(local)});
   assert.equal(action,'cloud');
   const {operation,token,body}=payload;operations.push(operation);
   const headers={'Content-Type':'application/json'};if(token)headers.Authorization='Bearer '+token;
   const r=await request(operation==='login'?'/login':'/api/workspace',{method:{login:'POST',load:'GET',save:'PUT'}[operation],headers,body:JSON.stringify(body)});
   win.stockNativeResult({id,value:{status:r.status,data:await r.json()}});
  };
  if(kind==='android')win.StockNative={postMessage:bridge};
  if(kind==='windows')win.HybridWebView={SendRawMessage:bridge};
  let poll;
  const ready=vm.runInNewContext(app,{StockCore:C,window:win,crypto:{randomUUID},location:{pathname:'/workspace/index.html',search:'?mode=client'},
   URLSearchParams,fetch:request,Option:class{},FormData:class{constructor(form){return Object.entries(form.values)}},
   document:{getElementById:el,createElement:node,querySelectorAll:()=>[],querySelector:()=>Object.values(nodes).find(n=>n.open),addEventListener(){}},
   setInterval:fn=>{poll=fn},setTimeout:()=>{},alert:()=>{}});
  return {el,operations,local,refresh:()=>poll(),async login(){
   await ready;if(kind!=='website')el('connect').onclick();
   const form=el('loginForm');form.values=credentials;
   await form.onsubmit({target:form,preventDefault(){}});
   assert.equal(el('skuCount').textContent,72,el('message').textContent);
  }};
 }
 const phone=client('android','PHONE'),pc=client('windows','DESKTOP'),web=client('website','WEB');
 await phone.login();await pc.login();await web.login();
 await phone.el('reviewSync').onclick();await pc.el('reviewSync').onclick();
 assert.deepEqual(phone.operations,['login','load','load']);
 assert.equal(phone.el('syncDialog').open,true,phone.el('message').textContent);
 await phone.el('applySync').onclick();
 assert.equal(phone.el('skuCount').textContent,73,phone.el('message').textContent);
 await pc.el('applySync').onclick();
 assert.match(pc.el('message').textContent,/Another device/);
 await pc.el('reload').onclick();await pc.el('reviewSync').onclick();await pc.el('applySync').onclick();
 await web.refresh();await phone.refresh();
 for(const ui of [phone,pc,web])assert.equal(ui.el('skuCount').textContent,74,ui.el('message').textContent);
 await phone.el('reviewSync').onclick();
 assert.match(phone.el('message').textContent,/No new device/);
 assert.equal(phone.local.items.length,1);
 assert.equal(pc.local.items.length,1);
});
