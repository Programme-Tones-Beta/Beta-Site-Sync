/* One workflow, with replaceable device and authenticated cloud storage. */
(async function () {
'use strict';
const $ = id => document.getElementById(id), C = StockCore;
let state, token = null, editing = null, coordinates = null, signed = false, stream = null, scanner = null, pending = new Map();
const hybrid = () => window.HybridWebView && typeof window.HybridWebView.SendRawMessage === 'function';
const native = () => !!window.StockNative || !!hybrid();
const webWorkspace = !native() && location.pathname.startsWith('/workspace');
const copy = v => JSON.parse(JSON.stringify(v));
const tell = s => { $('message').textContent = s; };
const fail = e => tell(e.message || String(e));
window.stockNativeResult = function (result) { const p = pending.get(result.id); if (!p) return; pending.delete(result.id); result.error ? p.reject(Error(result.error)) : p.resolve(result.value); };
function callNative(action, payload) {
 return new Promise((resolve,reject) => {
  const id = crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random();
  pending.set(id,{resolve:resolve,reject:reject});
  const message = JSON.stringify({id:id,action:action,payload:payload});
  if (window.StockNative) window.StockNative.postMessage(message);
  else if (hybrid()) window.HybridWebView.SendRawMessage(message);
  else if (window.hybridWebViewHost) window.hybridWebViewHost.sendMessage('__RawMessage|' + message);
  else if (window.chrome && window.chrome.webview) window.chrome.webview.postMessage('__RawMessage|' + message);
  else window.webkit.messageHandlers.webwindowinterop.postMessage('__RawMessage|' + message);
  setTimeout(() => { if (pending.has(id)) { pending.delete(id); reject(Error('Action timed out. No change has been confirmed; reload before retrying.')); } },120000);
 });
}
let busy=false, account='', generation=0, preview=null, refreshing=false, uncertain=false;
async function cloud(operation, body, bearer=token,day) {
 const routing=operation==='route'||operation==='saveRoute';
 const login=operation==='login';
 let status,data;
 if(native()) {
  ({status,data}=await callNative('cloud',{operation,body,day,token:bearer}));
 } else {
  const headers={'Content-Type':'application/json'};
  if(!login) headers.Authorization='Bearer '+bearer;
  const response=await fetch(login?'/login':routing?'/api/routes/'+day:'/api/workspace',{
   method:login?'POST':(operation==='save'||operation==='saveRoute')?'PUT':'GET', headers, credentials:'omit',
   cache:'no-store',redirect:'error',body:body===undefined?undefined:JSON.stringify(body)
  });
  status=response.status;
  if(status===200)data=await response.json();
 }
 if(status===402)throw Error('Cloud subscription required. Local inventory remains available in the app.');
 if(status===503)throw Error('Cloud access is temporarily unavailable. Try again later or use device inventory.');
 if(status===401) throw Error(login?'Check your email and password.':'Session expired. Sign out and sign in again.');
 if(routing&&status===409)throw Error('Route changed on another device. Reopen the planner to refresh.');
 if(routing&&status===404)throw Error('Daily routes are unavailable on this server.');
 if(routing&&status===200){
  if(!Array.isArray(data?.stops)||data.stops.length>100||!Number.isInteger(data.revision))throw Error('Invalid route response.');
  return data;
 }
 if(status===409) throw Error('Another device changed stock. Close the editor and reload before retrying.');
 if(status!==200) throw Error('Cloud request failed ('+status+'). Check your connection and reload.');
 if(login){if(!data.accessToken)throw Error('Sign-in failed.');return data.accessToken;}
 C.validate(data);
 return data;
}
async function exclusive(fn) {
 if(busy)throw Error('A workspace action is already running.');
 busy=true;generation++;
 const sections=['workspace','login','connect','local','reviewSync'];
 for(const id of sections)$(id).inert=true;
 try{return await fn();}finally{
  busy=false;
  for(const id of sections)$(id).inert=false;
 }
}
function statusLine(note='') {
 $('sourceLabel').textContent=token?'Shared inventory':native()?'Device inventory':'Browser inventory';
 $('storage').textContent=token?'Shared inventory · '+account:native()?'Device inventory · saved only on this device':'Private client workspace';
 $('syncStatus').textContent=token?(note||'Cloud revision '+state.revision+' · checked '+new Date().toLocaleTimeString()):'';
 $('connect').hidden=!native()||!!token||!$('login').hidden;
 $('local').hidden=!native()||!!token||$('login').hidden;
 $('reviewSync').hidden=!native()||!token;
 $('logout').hidden=!token;
}
function show(doc) {
 C.validate(doc);state=doc;uncertain=false;
 const opening=$('workspace').hidden;
 $('workspace').hidden=false;$('login').hidden=true;
 if(opening){lowOnly=false;$('search').value='';$('codeSearch').value='';$('category').value='';navigate('overview');}
 $('retry').hidden=true;
 if(!opening)render();
 statusLine();
}
async function refreshCloud() {
 if(!token||busy||refreshing||uncertain||document.hidden||document.querySelector('dialog[open]'))return;
 const epoch=generation;
 refreshing=true;
 try {
  const latest=await cloud('load');
  if(epoch!==generation||busy||document.querySelector('dialog[open]'))return;
  if(latest.revision>state.revision) {show(latest);tell('Shared inventory updated.');}
  else if(latest.revision<state.revision){
   uncertain=true;statusLine('Older cloud revision detected. Export your view and check the account before reloading.');
  }else statusLine();
 } catch(e){if(epoch===generation)statusLine('Refresh failed. '+e.message);}
 finally{refreshing=false;}
}
const adapter = {
 async load() {
  if (token) return cloud('load');
  if (native()) return callNative('load');
  throw Error('Sign in to access cloud inventory.');
 },
 async save(next) {
  C.validate(next,state);
  if (token) {
   if(uncertain)throw Error('Reload and check the last save before making more changes.');
   try {
    const saved=await cloud('save',next);
    if(saved.revision!==next.revision+1)throw Error('Unexpected cloud revision.');
    return saved;
   } catch(e){uncertain=true;statusLine('Reload to check the last save.');throw e;}
  }
  if (native()) return callNative('save',next);
  throw Error('Sign in to save cloud inventory.');
 },
 async file(name,type,contents,share) {
  if (native()) return callNative('export',{name:name,type:type,contents:contents,share:!!share});
  const file=new File([contents],name,{type:type});
  if(share && navigator.canShare && navigator.canShare({files:[file]})) { await navigator.share({files:[file],title:'SiteSync inventory'});return; }
  if(share) tell('File sharing is unavailable in this browser. Downloading the file so you can attach it in your chosen app.');
  const url=URL.createObjectURL(file),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
};
async function save(next,msg) {
 await exclusive(async()=>{show(await adapter.save(next));tell(msg);});
}
async function load() {
 await exclusive(async()=>{show(await adapter.load());tell('Inventory loaded.');});
}
function button(text,fn) {const b=document.createElement('button');b.type='button';b.textContent=text;b.onclick=()=>Promise.resolve().then(fn).catch(fail);return b;}

function receiptHtml(m) {
 const escape = v => String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const item=state.items.find(i=>i.sku===m.sku);
 const fields=[['Record',m.id],['Movement',m.kind],['Item',m.sku+' - '+item.name],['Quantity',m.quantity+' '+item.unit],['Reference',m.reference],['Condition',m.condition],['Accepted by',m.signer],['Location',m.location],['Goods time',new Date(m.occurredAt).toLocaleString()],['Recorded time',new Date(m.recordedAt).toISOString()],['Notes',m.notes||'None']];
 if(m.coordinates)fields.push(['GPS',m.coordinates.latitude+', '+m.coordinates.longitude+' (accuracy '+m.coordinates.accuracy+' m)']);
 return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SiteSync goods receipt</title></head><body style="font-family:system-ui;max-width:800px;margin:32px auto;padding:20px;color:#12334b"><h1>SiteSync goods receipt</h1><table style="width:100%;text-align:left">'+fields.map(f=>'<tr><th style="padding:8px">'+escape(f[0])+'</th><td style="padding:8px">'+escape(f[1])+'</td></tr>').join('')+'</table><h2>Acknowledgement signature</h2><img alt="Acknowledgement signature" style="max-width:100%;width:500px" src="'+m.signature+'"><p>The named signer acknowledged the item, actual quantity, condition and location recorded above. This is a record copy, not a safety certification or verified digital identity.</p><p>Print this page to save a PDF copy.</p></body></html>';
}

let lowOnly=false;
const pages=['overview','inventory','activity','tools'];
function navigate(page,low=false) {
 if(!state)return;
 for(const id of pages) $(id).hidden=id!==page;
 document.querySelectorAll('[data-page]').forEach(b=>b.setAttribute('aria-current',b.dataset.page===page?'page':'false'));
 if(page==='inventory'){
  lowOnly=low;
  $('search').value='';$('codeSearch').value='';$('category').value='';
 }
 render();
 window.scrollTo(0,0);
}
function openWireless(){
 const session=generation, key='tracker.kit.v1.'+(token?'account:'+account.trim().toLowerCase():'device');
 const dialog=document.createElement('dialog');
 const add=(tag,text,parent=dialog)=>{
  const el=document.createElement(tag);el.textContent=text;parent.append(el);return el;
 };
 let kit=JSON.parse(localStorage.getItem(key)||'[]'), signals={}, stamp='', scanning=false;
 const checked=new Set();
 const active=()=>dialog.open && generation===session;
 const close=()=>dialog.close();
 dialog.onclose=()=>dialog.remove();
 dialog.setAttribute('aria-label','Connections');
 dialog.className='efficiency';
 dialog.append(button('Close',close));

 add('h2','Connections');
 add('h3','Scanners & readers');
 const readers=add('div','');
 readers.className='toolbar';
 for(const [id,title] of [['scan','Scan QR / barcode'],['nfc','Tap NFC tag']]){
  readers.append(button(title,()=>{close();$(id).click();}));
 }
 const code=add('input','');
 code.placeholder='USB or Bluetooth scanner';
 code.setAttribute('aria-label','Scanner input');
 code.autocomplete='off';
 const read=()=>{
  const value=code.value.trim();
  if(value){close();scanned(value);}
 };
 code.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();read();}};
 dialog.append(button('Look up code',read));
 add('p','For a paired keyboard scanner, select the field and scan a label.');
 add('h3','Wireless & network');
 const network=add('p','Checking connection…');
 async function refresh(){
  try{network.textContent=hybrid()?await callNative('network'):navigator.onLine?'Browser online · network type unverified':'Browser offline';}
  catch(e){network.textContent=e.message;}
 }
 dialog.append(button('Refresh connection',refresh));
 add('h3','Equipment checklist');
 add('p','Saved on this device. Verify each item in person. Checkmarks reset on close.');
 const select=add('select','');
 select.setAttribute('aria-label','Equipment');
 for(const i of state.items)select.add(new Option(i.sku+' · '+i.name,i.sku));
 const note=add('p','');
 note.setAttribute('role','status');
 const save=next=>{
  if(!active())return;
  try{localStorage.setItem(key,JSON.stringify(next));kit=next;draw();}
  catch(e){note.textContent='Could not save this list on the device.';}
 };
 dialog.append(button('Add to checklist',()=>{
  if(select.value && !kit.some(i=>i.sku===select.value))save([...kit,{sku:select.value}]);
 }));
 if(hybrid()){
  add('h3','Bluetooth equipment');
  add('p','Scan nearby Bluetooth LE tags for 8 seconds. Link only your own verified tags. Signals can be missed and identifiers can change.');
  const scan=button('Scan Bluetooth tags',async()=>{
   if(scanning)return;
   scanning=scan.disabled=true;signals={};stamp='';draw();
   note.textContent='Scanning… Allow Nearby devices if prompted.';
   try{
    signals=await callNative('ble');
    stamp=new Date().toLocaleTimeString();
    note.textContent=Object.keys(signals).length+' signals at '+stamp;
   }catch(e){note.textContent=e.message;}
   finally{scanning=scan.disabled=false;if(active())draw();}
  });
  dialog.append(scan);
 }else add('p','Use the Android or Windows app to scan Bluetooth tags.');
 const results=add('div',''),summary=add('h3',''),list=add('div','');
 function draw(){
  results.replaceChildren();list.replaceChildren();
  const ids=Object.keys(signals).sort((a,b)=>signals[b]-signals[a]);
  if(ids.length){
   const tags=add('select','',results);
   tags.setAttribute('aria-label','Detected tag');
   tags.add(new Option('Choose a tag',''));
   for(const id of ids)tags.add(new Option(id+' · '+signals[id]+' dBm',id));
   results.append(button('Link tag to selected item',()=>{
    const id=tags.value,sku=select.value;
    if(!id||!sku){note.textContent='Choose an item and a tag first.';return;}
    if(kit.some(i=>i.id===id||i.sku===sku&&i.id)){note.textContent='Remove the existing link before reassigning.';return;}
    checked.delete(sku);save([...kit.filter(i=>i.sku!==sku),{sku,id}]);
   }));
  }
  const count=()=>summary.textContent=kit.filter(i=>checked.has(i.sku)).length+' / '+kit.length+' stock lines checked';
  count();
  for(const i of kit){
   const item=state.items.find(x=>x.sku===i.sku);
   const row=add('section','',list);
   const label=add('label','',row),box=add('input','',label);
   box.type='checkbox';box.checked=checked.has(i.sku);box.disabled=!item;
   box.onchange=()=>{if(box.checked)checked.add(i.sku);else checked.delete(i.sku);count();};
   add('strong',i.sku+' · '+(item?.name||'No longer in inventory'),label);
   if(i.id){
    add('p',i.id+' · '+(!stamp?'Not scanned':(Object.hasOwn(signals,i.id)?signals[i.id]+' dBm':'Not detected')+' at '+stamp),row);
    row.append(button('Unlink tag',()=>save(kit.map(x=>x===i?{sku:i.sku}:x))));
   }
   row.append(button('Remove from list',()=>{checked.delete(i.sku);save(kit.filter(x=>x!==i));}));
  }
 }
 document.body.append(dialog);dialog.showModal();draw();refresh();
}
const localDay=()=>{
 const d=new Date();
 return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10);
};
function planStops(start,stops){
 const rad=Math.PI/180;
 function distance(a,b){
  const h=Math.sin((a.lat-b.lat)*rad/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin((a.lon-b.lon)*rad/2)**2;
  return 12742*Math.asin(Math.sqrt(Math.min(1,h)));
 }
 const remaining=stops.slice(),path=[start];
 while(remaining.length){
  const last=path.at(-1);
  remaining.sort((a,b)=>distance(last,a)-distance(last,b));
  path.push(remaining.shift());
 }
 // Shorten crossings while keeping the start fixed and the last stop flexible.
 for(let pass=0;pass<10;pass++){
  let changed=false;
  for(let i=1;i<path.length-1;i++)for(let j=i+1;j<path.length;j++){
   const [a,b,c,d]=[path[i-1],path[i],path[j],path[j+1]];
   if(distance(a,c)+(d?distance(b,d):0)+0.001<distance(a,b)+(d?distance(c,d):0)){
    path.splice(i,j-i+1,...path.slice(i,j+1).reverse());changed=true;
   }
  }
  if(!changed)break;
 }
 return path;
}
let lastRouteDay='';
document.addEventListener('visibilitychange',()=>{
 if(!document.hidden&&token&&lastRouteDay!==localDay())loadToday();
});
const dayCard=document.createElement('section');
dayCard.hidden=true;
$('overview').prepend(dayCard);
let requestNumber=0;
async function loadToday(){
 const ticket=++requestNumber,day=localDay();lastRouteDay=day;
 dayCard.hidden=false;dayCard.textContent='Loading today’s work route…';
 try{
  const data=await cloud('route',undefined,token,day);
  if(ticket!==requestNumber||!token||day!==localDay())return;
  const path=data.start?planStops(data.start,data.stops):[];
  dayCard.textContent=path.length?'A2B · '+data.stops.length+' stops · First stop: '+path[1].name:'A2B · No stops scheduled for today.';
  dayCard.append(button(path.length?'Review route':'Plan today',()=>openDay(day)));
 }catch(e){
  if(ticket===requestNumber&&token){
   dayCard.textContent='A2B · '+e.message;
   dayCard.append(button('Open planner',()=>openDay(day)));
  }
 }
}
async function openDay(initial=localDay()){
 const d=document.createElement('dialog');
 d.className='dayPlan';
 d.setAttribute('aria-label','A2B');
 document.body.append(d);
 const add=(tag,text,parent=d)=>{const el=document.createElement(tag);el.textContent=text;parent.append(el);return el;};
 const field=(label,tag='input')=>add(tag,'',add('label',label));
 d.append(button('Close',()=>d.close()));
 d.onclose=()=>d.remove();
 add('h2','A2B · Work route');
 if(hybrid())d.append(button('Point A to Point B',()=>{d.close();return callNative('tools');}));
 else{
  const from=field('Point A'),to=field('Point B');
  d.append(button('Open directions',()=>{if(from.value.trim()&&to.value.trim())directions(from.value,to.value);}));
 }
 if(!token&&native())d.append(button('Connect to Server',()=>{d.close();$('connect').click();}));
 const date=field('Work date');date.type='date';date.value=initial;
 const message=add('p','');message.setAttribute('role','status');
 const start=field('Start · name | latitude, longitude');
 start.placeholder='Depot | -33.870, 151.210';
 const stops=field('Stops · one per line','textarea');
 stops.rows=5;stops.placeholder='Site name | latitude, longitude';
 add('p','Use verified coordinates. Suggested order uses straight-line distance and ignores traffic, access restrictions and time windows. Review before driving.');
 const controls=add('div','');controls.className='toolbar';
 const output=add('div','');
 let revision=0,ready=false,sequence=0,dirty=false;
 const localKey=()=> 'tracker.day.v1.'+date.value;
 const format=p=>p.name+' | '+p.lat+', '+p.lon;
 function parse(line){
  const m=line.match(/^([^|]+)\|\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
  if(!m||!m[1].trim()||m[1].trim().length>100||Math.abs(+m[2])>90||Math.abs(+m[3])>180)throw Error('Each location needs a name | latitude, longitude.');
  return {name:m[1].trim(),lat:+m[2],lon:+m[3]};
 }
 async function directions(a,b){
  const url='https://www.google.com/maps/dir/?api=1&travelmode=driving&origin='+encodeURIComponent(a)+'&destination='+encodeURIComponent(b);
  if(native()){if(!await callNative('directions',url))message.textContent='Could not open Maps.';}
  else window.open(url,'_blank','noopener,noreferrer');
 }
 function display(data){
  output.replaceChildren();
  if(!data.start)return;
  const route=planStops(data.start,data.stops);
  add('h3','Suggested route',output);
  add('p','Start at '+route[0].name,output);
  const coord=p=>p.lat+','+p.lon;
  for(let i=1;i<route.length;i++){
   const row=add('div','',output);
   add('strong',i+'. '+route[i].name,row);
   row.append(button('Directions',()=>directions(coord(route[i-1]),coord(route[i]))));
  }
 }
 function read(){
  const lines=stops.value.split(/\r?\n/).filter(l=>l.trim());
  if(lines.length<1||lines.length>100)throw Error('Enter 1 to 100 stops.');
  return {revision,start:parse(start.value),stops:lines.map(parse)};
 }
 async function reload(){
  const n=++sequence;
  output.replaceChildren();start.value=stops.value='';ready=false;dirty=false;
  start.disabled=stops.disabled=true;
  message.textContent='Loading…';
  try{
   if(!date.value)throw Error('Select a work date.');
   const data=token?await cloud('route',undefined,token,date.value):JSON.parse(localStorage.getItem(localKey())||'{"revision":0,"stops":[]}');
   if(n!==sequence||!d.open)return;
   revision=data.revision;ready=true;
   if(data.start){start.value=format(data.start);stops.value=data.stops.map(format).join('\n');display(data);}
   message.textContent=(token?'Server':'This device only')+' · '+data.stops.length+' stops';
  }catch(e){if(n===sequence)message.textContent=e.message+' You can preview an unsaved route.';}
  finally{if(n===sequence){start.disabled=stops.disabled=false;save.disabled=!ready;}}
 }
 start.oninput=stops.oninput=()=>{dirty=true;output.replaceChildren();message.textContent='Unsaved changes';};
 let selected=date.value;
 date.onchange=()=>{
  if(dirty&&!confirm('Discard unsaved route changes?')){date.value=selected;return;}
  selected=date.value;reload();
 };
 const save=button(token?'Save to server':'Save on device',async()=>{
  try{
   const data=read();if(!ready)return;
   save.disabled=start.disabled=stops.disabled=date.disabled=true;
   if(token)revision=(await cloud('saveRoute',data,token,date.value)).revision;
   else localStorage.setItem(localKey(),JSON.stringify(data));
   display(data);dirty=false;message.textContent=token?'Saved to server':'Saved on this device';
   if(token&&date.value===localDay())loadToday();
  }catch(e){message.textContent=e.message;}
  finally{save.disabled=!ready;start.disabled=stops.disabled=date.disabled=false;}
 });
 controls.append(button('Plan route',()=>{try{display(read());message.textContent='Route preview';}catch(e){message.textContent=e.message;}}),save);
 d.showModal();await reload();
}


const shortcuts=document.createElement('div');
shortcuts.className='toolbar efficiencyLinks';
shortcuts.append(button('A2B',()=>openDay()));
shortcuts.append(button('Connections',openWireless));
document.querySelector('#overview .cover').after(shortcuts);
$('travel').after(button('Connections',openWireless));
$('findStock').onclick=()=>{navigate('inventory');$('search').focus();};
$('addStock').onclick=()=>openItem();

function panelRow(icon,title,description,fn){
 const row=button('',fn);row.className='panelRow';
 const glyph=document.createElement('span'),label=document.createElement('span'),sub=document.createElement('small');
 glyph.innerHTML=icons[icon]||'';label.textContent=title;sub.textContent=description;
 label.append(sub);row.append(glyph,label);return row;
}
function dashboard(balances){
 const alerts=state.items.filter(i=>balances[i.sku]<i.reorderLevel);
 const watch=$('attention'),recent=$('recent');
 watch.replaceChildren();recent.replaceChildren();
 for(const i of alerts.slice(0,3))watch.append(panelRow('triangle-alert',i.name,balances[i.sku]+' '+i.unit+' · Reorder at '+i.reorderLevel,()=>openMovement(i.sku)));
 if(alerts.length>3)watch.append(button('View all '+alerts.length+' shortages',()=>navigate('inventory',true)));
 if(!state.items.length)watch.append(panelRow('boxes','Add your first stock line','Enter your own item number and opening count',()=>openItem()));
 else if(!alerts.length){
  const item=state.items.find(i=>i.reorderLevel===0 && balances[i.sku]===0);
  if(item)watch.append(panelRow('clipboard-list','Check opening stock','Count items and set reorder levels',()=>navigate('inventory')));
  else watch.append(panelRow('circle-check','No reorder alerts','Review inventory',()=>navigate('inventory')));
 }
 watch.append(panelRow('boxes','Browse stock',state.items.length+' lines · Search by code or name',()=>navigate('inventory')));
 for(const m of state.movements.slice(-3).reverse())recent.append(panelRow(m.kind==='receive'?'arrow-down-left':'arrow-up-right',
  (m.kind==='receive'?'Received ':'Issued ')+m.quantity+' · '+m.sku,m.signer+' · '+m.reference,()=>navigate('activity')));
 if(!state.movements.length)recent.append(panelRow('truck','Record the first delivery','Check quantities and sign for goods',()=>openMovement()));
}
for(const b of document.querySelectorAll('[data-icon]'))b.insertAdjacentHTML('afterbegin',icons[b.dataset.icon]||'');
document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>navigate(b.dataset.page));
$('allLines').onclick=()=>navigate('inventory');
$('lowLines').onclick=()=>navigate('inventory',true);
$('history').onclick=()=>navigate('activity');
$('lowToggle').onclick=()=>{lowOnly=!lowOnly;render();};
$('receive').onclick=()=>openMovement();
$('issue').onclick=()=>{openMovement();if($('movementDialog').open)$('movementForm').elements.kind.value='issue';};
$('quickScan').onclick=$('tabScan').onclick=()=>$('scan').click();
$('newLine').onclick=()=>openItem();
$('travel').hidden=false;
$('pageSpeedTools').hidden=!hybrid();
$('pageSpeed').onclick=()=>callNative('pageSpeed').catch(fail);
$('travel').onclick=()=>openDay().catch(fail);
$('homeLink').hidden=!webWorkspace;
$('clientLink').hidden=true;
$('retry').onclick=()=>location.reload();
function productMatches(item, query) {
  const clean = value => String(value).toLowerCase()
    .replace(/(\d)\s*[x×]\s*(?=\d)/g, '$1x')
    .replace(/(\d)\s+(mm|cm|kg|ml)\b/g,'$1$2')
    .replace(/[-\s]+/g,' ').trim();
  const fields = [item.name, item.sku, item.category, item.barcode, item.nfcId].filter(Boolean);
  const text = clean(fields.join(' '));
  const codes = [item.sku, item.barcode, item.nfcId].filter(Boolean).map(s=>clean(s).replaceAll(' ',''));
  return clean(query).split(' ').every(word => text.includes(word) || codes.some(code=>code.includes(word)));
}

function render() {
 const balances=C.balances(state),category=$('category').value,query=$('search').value.toLowerCase(),code=normalCode($('codeSearch').value);
 $('skuCount').textContent=state.items.length;$('lowCount').textContent=state.items.filter(i=>balances[i.sku]<i.reorderLevel).length;$('recordCount').textContent=state.movements.length;
 if(!$('overview').hidden)dashboard(balances);
 if(!$('activity').hidden)renderActivity();
 if($('inventory').hidden)return;
 const categories=[...new Set(state.items.map(i=>i.category))].sort();$('category').replaceChildren(new Option('All categories',''),...categories.map(c=>new Option(c,c)));$('category').value=categories.includes(category)?category:'';
 $('lowToggle').setAttribute('aria-pressed',String(lowOnly));
 const rows=state.items.filter(i=>(!lowOnly||balances[i.sku]<i.reorderLevel)&&(!category||i.category===category)&&productMatches(i,query)&&(!code||[i.sku,i.barcode,i.nfcId].some(v=>normalCode(v).includes(code))));
 $('items').replaceChildren(...rows.map(i=>{
  const tr=document.createElement('tr'),name=document.createElement('td');name.textContent=i.name;const small=document.createElement('small');small.textContent=i.sku+(i.barcode?' · '+i.barcode:'');name.append(small);tr.append(name);
  [i.category,balances[i.sku],i.unit].forEach((v,n)=>{const td=document.createElement('td');td.textContent=v;if(n===1&&balances[i.sku]<i.reorderLevel)td.className='low';tr.append(td);});
  const actions=document.createElement('td');actions.append(button('Edit',()=>openItem(i)),button('Goods',()=>openMovement(i.sku)));tr.append(actions);return tr;
 }));
 if(!rows.length){
  const cell=$('items').insertRow().insertCell();cell.colSpan=5;cell.textContent='No matching stock lines.';
 }
}
function renderActivity(){
 $('records').replaceChildren(...state.movements.slice(-100).reverse().map(m=>{
  const div=document.createElement('article');div.className='record';const info=document.createElement('div'),strong=document.createElement('strong');strong.textContent=(m.kind==='receive'?'Received ':'Issued ')+m.quantity+' · '+m.sku;info.append(strong);
  [m.reference+' · '+m.condition,m.signer+' · '+m.location,'Goods time: '+new Date(m.occurredAt).toLocaleString(),'Recorded: '+new Date(m.recordedAt).toLocaleString(),m.notes].filter(Boolean).forEach(v=>{const p=document.createElement('p');p.textContent=v;info.append(p);});
  if(m.coordinates){const p=document.createElement('p');p.textContent='GPS '+m.coordinates.latitude.toFixed(5)+', '+m.coordinates.longitude.toFixed(5)+' ±'+Math.round(m.coordinates.accuracy)+' m';info.append(p);}
  const img=document.createElement('img');img.src=m.signature;img.alt='Acknowledgement signature by '+m.signer;div.append(info,img,button('Share receipt',()=>{if(!confirm('Share this receipt, including the signature, signer name and location, with your chosen recipient?'))return;return adapter.file('goods-'+m.id+'.html','text/html',receiptHtml(m),true);}));return div;
 }));
}
const stockForm=$('itemForm'), choices=document.createElement('div');
choices.setAttribute('aria-live','polite');
choices.style.cssText='display:grid;gap:4px;max-height:14rem;overflow:auto';
let paired=null;
function resetLookup(){
 choices.replaceChildren();
 paired=null;
 stockForm.elements.sku.setCustomValidity('');
}
for(const key of ['sku','name','category']){
 const field=stockForm.elements[key];
 field.autocomplete='off';
 field.addEventListener('input',()=>{
  if(editing && key!=='category')return;
  const fields=stockForm.elements;
  choices.replaceChildren();
  field.closest('label').after(choices);
  const norm=s=>String(s||'').trim().toLowerCase();
  const q=norm(field.value);
  if(key==='category'){
   if(q)for(const c of [...new Set(state.items.map(i=>i.category))].filter(c=>norm(c).includes(q)).slice(0,8)){
    choices.append(button(c,()=>{field.value=c;choices.replaceChildren();}));
   }
   return;
  }
  if(paired && paired!==field)paired.value='';
  resetLookup();
  const matches=q?state.items.filter(i=>[i.name,i.sku,i.category].some(v=>norm(v).includes(q))):[];
  const rank=i=>norm(i[key])===q?0:norm(i[key]).startsWith(q)?1:2;
  matches.sort((a,b)=>rank(a)-rank(b));
  const exact=matches.filter(i=>rank(i)===0);
  const other=key==='sku'?'name':'sku';
  if(exact.length===1 && (!fields[other].value || norm(fields[other].value)===norm(exact[0][other]))){
   paired=fields[other];
   paired.value=exact[0][other];
  }
  const existing=state.items.find(i=>norm(i.sku)===norm(fields.sku.value));
  if(existing){
   fields.sku.setCustomValidity('Choose the existing stock line to edit it, or enter a new code.');
   if(!matches.includes(existing))matches.unshift(existing);
  }
  for(const i of matches.slice(0,8)){
   choices.append(button(i.name+' · '+i.sku+' · '+i.category,()=>openItem(i)));
  }
 });
}
function openItem(item) {
 resetLookup();
 stockForm.querySelector('h2').textContent=item?'Edit stock line':'Add stock line';
 editing=item?item.sku:null;const f=$('itemForm');f.reset();
 if(item)Object.keys(item).forEach(k=>{if(f.elements[k])f.elements[k].value=item[k];});
 f.elements.sku.readOnly=!!item;
 const locked=item&&state.movements.some(m=>m.sku===item.sku);f.elements.openingQuantity.readOnly=!!locked;f.elements.unit.readOnly=!!locked;
 $('itemDialog').showModal();
}
function openMovement(sku) {
 if(!state.items.length){tell('Add your first stock line before recording goods.');openItem();return;}
 const f=$('movementForm');f.reset();coordinates=null;signed=false;$('gps').textContent='GPS is optional. Enter the site location even when GPS is unavailable.';
 f.elements.sku.replaceChildren(...state.items.map(i=>new Option(i.sku+' · '+i.name,i.sku)));if(sku)f.elements.sku.value=sku;
 const now=new Date();f.elements.occurredAt.value=new Date(now-now.getTimezoneOffset()*60000).toISOString().slice(0,16);
 context.clearRect(0,0,640,200);$('movementDialog').showModal();
}
const canvas=$('signature'),context=canvas.getContext('2d');context.lineWidth=3;context.lineCap='round';context.strokeStyle='#15364a';let drawing=false,points=0;
function point(e){const r=canvas.getBoundingClientRect();return [(e.clientX-r.left)*640/r.width,(e.clientY-r.top)*200/r.height];}
canvas.onpointerdown=e=>{drawing=true;points=0;canvas.setPointerCapture(e.pointerId);context.beginPath();context.moveTo(...point(e));};
canvas.onpointermove=e=>{if(!drawing)return;context.lineTo(...point(e));context.stroke();points++;if(points>3)signed=true;};
canvas.onpointerup=()=>drawing=false;canvas.onpointercancel=()=>drawing=false;
$('clear').onclick=()=>{context.clearRect(0,0,640,200);signed=false;};
$('itemForm').onsubmit=async e=>{e.preventDefault();try{
 const values=Object.fromEntries(new FormData(e.target));const item={sku:values.sku.trim(),name:values.name.trim(),category:values.category.trim(),unit:values.unit.trim(),barcode:values.barcode.trim(),openingQuantity:Number(values.openingQuantity),reorderLevel:Number(values.reorderLevel)};
 const next=copy(state);if(editing)next.items[next.items.findIndex(i=>i.sku===editing)]=item;else next.items.push(item);
 await save(next,'Stock line saved.');$('itemDialog').close();
 }catch(e){fail(e);alert(e.message);}};
$('movementForm').onsubmit=async e=>{e.preventDefault();const b=$('saveMovement');b.disabled=true;try{
 if(!signed)throw Error('Draw the accepting person’s signature first.');
 const v=Object.fromEntries(new FormData(e.target)),next=copy(state),m={id:crypto.randomUUID(),sku:v.sku,kind:v.kind,quantity:Number(v.quantity),reference:v.reference.trim(),condition:v.condition,signer:v.signer.trim(),location:v.location.trim(),coordinates:coordinates,occurredAt:new Date(v.occurredAt).toISOString(),recordedAt:new Date().toISOString(),notes:v.notes.trim(),acknowledged:true,signature:canvas.toDataURL('image/png')};
 next.movements.push(m);await save(next,'Signed goods record saved.');$('movementDialog').close();
 }catch(e){fail(e);alert(e.message);}finally{b.disabled=false;}};
$('location').onclick=async()=>{try{
 coordinates=native()?await callNative('location'):await new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(p=>resolve({latitude:p.coords.latitude,longitude:p.coords.longitude,accuracy:p.coords.accuracy}),reject,{enableHighAccuracy:true,timeout:20000,maximumAge:0}));
 $('gps').textContent='GPS attached: '+coordinates.latitude.toFixed(5)+', '+coordinates.longitude.toFixed(5)+' ±'+Math.round(coordinates.accuracy)+' m. Only saved with this signed record.';
 }catch(e){coordinates=null;fail(e);$('gps').textContent='GPS unavailable. Enter the handover location manually.';}};
function normalCode(value){return String(value||'').toLowerCase().replace(/[-\s]+/g,'');}
function lookupStock(byCode){
 const name=$('search'),code=$('codeSearch');
 const q=byCode?normalCode(code.value):name.value.trim().toLowerCase();
 const matches=q?state.items.filter(i=>byCode?[i.sku,i.barcode,i.nfcId].some(v=>normalCode(v)===q):i.name.trim().toLowerCase()===q):[];
 const match=matches.length===1?matches[0]:null;
 if(byCode)name.value=match?.name||'';
 else code.value=match?.sku||'';
 render();
}
$('search').oninput=()=>lookupStock(false);
$('codeSearch').oninput=()=>lookupStock(true);
$('category').onchange=render;
$('add').onclick=()=>openItem();$('movement').onclick=()=>openMovement();$('reload').onclick=()=>load().catch(fail);
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
$('scanDialog').onclose=()=>{if(stream)stream.getTracks().forEach(t=>t.stop());stream=null;};
function scanned(value){navigate('inventory');$('codeSearch').value=value;lookupStock(true);const item=state.items.find(i=>i.sku===value||i.barcode===value);render();if(item)openMovement(item.sku);else tell('Code read: '+value+'. No matching item yet. Add an item and place this code in its barcode / NFC ID field.');}
$('scan').onclick=async()=>{try{
 if(native()){scanned(await callNative('scan'));return;}
 if(!('BarcodeDetector' in window))throw Error('Camera decoding is unavailable in this browser. Use an Android app or a USB/Bluetooth scanner, or enter the code.');
 const detector=new BarcodeDetector();stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});$('camera').srcObject=stream;$('scanDialog').showModal();
 const detect=async()=>{if(!stream)return;try{const codes=await detector.detect($('camera'));if(codes.length){$('scanDialog').close();scanned(codes[0].rawValue);return;}}catch{}requestAnimationFrame(detect);};detect();
 }catch(e){if(stream)stream.getTracks().forEach(t=>t.stop());stream=null;fail(e);}};
$('nfc').onclick=async()=>{try{
 if(native()){tell('Hold a compatible NFC tag near the phone.');scanned(await callNative('nfc'));return;}
 if(!('NDEFReader' in window))throw Error('Web NFC is unavailable. Use an NFC-capable Android app/Chrome, or an external reader in keyboard mode. UHF RFID needs a separate reader.');
 const abort=new AbortController(),reader=new NDEFReader();await reader.scan({signal:abort.signal});tell('Hold a compatible NFC tag near the phone.');
 reader.onreading=e=>{abort.abort();const id=e.serialNumber.replace(/:/g,'').toUpperCase();if(!id)fail(Error('This NFC tag did not expose an ID.'));else scanned(id);};setTimeout(()=>abort.abort(),30000);
 }catch(e){fail(e);}};
$('export').onclick=()=>$('exportDialog').showModal();
const stamp=()=>new Date().toISOString().slice(0,10);
$('json').onclick=()=>adapter.file('sitesync-'+stamp()+'.json','application/json',JSON.stringify(state,null,2),false).catch(fail);
$('share').onclick=()=>adapter.file('sitesync-'+stamp()+'.json','application/json',JSON.stringify(state,null,2),true).catch(fail);
$('csv').onclick=()=>{const b=C.balances(state);adapter.file('stock-'+stamp()+'.csv','text/csv',C.csv(state.items.map(i=>Object.assign({},i,{openingQuantity:b[i.sku]}))),false).catch(fail);};
$('template').onclick=()=>adapter.file('stock-template.csv','text/csv',C.csv([{sku:'YOUR-CODE',name:'Your stock item',category:'Your category',unit:'pcs',barcode:'',openingQuantity:0,reorderLevel:0}]),false).catch(fail);
async function importText(text) {const trimmed=text.trim(),incoming=trimmed.startsWith('{')?JSON.parse(trimmed):C.parseCsv(text),merge=C.merge(state,incoming);
 if(!confirm('Add '+merge.added+' new stock lines and merge new signed records? '+merge.skipped+' existing definitions differ and will be kept unchanged.'))return;
 await save(merge.document,'Import complete. Existing stock definitions and signed records were preserved.');
}
$('import').onclick=async()=>{try{if(native()){const text=await callNative('import');if(text)await importText(text);}else $('file').click();}catch(e){fail(e);}};
$('file').onchange=async e=>{try{const f=e.target.files[0];if(!f)return;if(f.size>20000000)throw Error('Import file exceeds 20 MB.');await importText(await f.text());}catch(e){fail(e);}finally{e.target.value='';}};
$('connect').onclick=()=>{
 if(busy)return;
 $('workspace').hidden=true;$('login').hidden=false;$('register').hidden=true;statusLine();
 tell('Use your website client account. Signing in leaves your device inventory unchanged.');
};
$('local').onclick=()=>{if(!busy){$('loginForm').reset();load().catch(fail);}};
async function subscription(access){
 const headers={Authorization:'Bearer '+access};
 const current=await fetch('/api/billing',{headers,credentials:'omit',cache:'no-store',redirect:'error'});
 if(current.status===404)return true;
 if(!current.ok)throw Error('Cannot check your cloud subscription.');
 const status=await current.json();
 const panel=document.createElement('section');
 panel.id='subscription';
 const title=document.createElement('h2');title.textContent='Tracker Cloud · Test mode';panel.append(title);
 const note=document.createElement('p');
 note.textContent='Local use is free in the installed app. Cloud inventory and daily routes require a subscription. Test checkout does not take real payments.';
 panel.append(note);
 async function checkout(plan){
  const response=await fetch('/api/billing/'+plan,{method:'POST',headers,credentials:'omit',redirect:'error'});
  if(!response.ok){note.textContent=response.status===409?'An active plan or another checkout already exists. Reopen the same plan or sign in again.':'Checkout unavailable. Please try again later.';return;}
  const url=new URL((await response.json()).url);
  if(url.protocol!=='https:'||!['checkout.stripe.com','billing.stripe.com'].includes(url.hostname))throw Error('Unexpected checkout address.');
  location.assign(url.href);
 }
 if(!status.ready)throw Error('Stripe test checkout is not configured on this server.');
 if(status.active){
  $('tools').append(button('Manage test subscription',()=>checkout('manage')));
  return true;
 }
 panel.append(button('US$9.99 monthly',()=>checkout('month')),button('US$99.99 yearly',()=>checkout('year')),button('Sign out',()=>location.reload()));
 $('login').hidden=true;$('login').after(panel);tell('Choose a test subscription.');return false;
}
$('loginForm').onsubmit=async e=>{
 e.preventDefault();
 const form=e.target;
 try{await exclusive(async()=>{
  const credentials=Object.fromEntries(new FormData(form));
  form.elements.password.value='';
  const access=await cloud('login',credentials);
  if(webWorkspace&&!await subscription(access))return;
  const doc=await cloud('load',undefined,access);
  account=credentials.email;token=access;
  show(doc);navigate('overview');loadToday();tell('Connected. Changes save to this account. Device inventory stays separate.');
 });}catch(e){fail(e);}
};
$('reviewSync').onclick=()=>exclusive(async()=>{
 if(!token||uncertain)throw Error('Reload shared inventory before comparing.');
 const device=await callNative('load');
 const current=await cloud('load');
 show(current);
 preview=C.planAdditions(current,device);
 if(!preview.items&&!preview.movements){tell('No new device records to add.');return;}
 $('syncSummary').textContent='Add '+preview.items+' stock lines and '+preview.movements+' signed records to '+account+' at revision '+current.revision+'?';
 const additions=preview.document.items.slice(current.items.length).map(i=>i.sku+' · '+i.name+' · opening '+i.openingQuantity+' '+i.unit);
 const receipts=preview.document.movements.slice(current.movements.length).map(m=>m.sku+' · '+m.kind+' '+m.quantity+' · '+m.reference);
 $('syncDetails').replaceChildren(...additions.concat(receipts).map(text=>{
  const li=document.createElement('li');li.textContent=text;return li;
 }));
 $('syncDialog').showModal();
}).catch(fail);
$('cancelSync').onclick=()=>{preview=null;$('syncDialog').close();};
$('syncDialog').oncancel=()=>{preview=null;};
$('applySync').onclick=async()=>{
 if(busy||!preview||!token)return;
 const next=preview.document;preview=null;$('syncDialog').close();
 try{await save(next,'Device additions saved to the shared account.');}catch(e){fail(e);}
};
$('register').onclick=async()=>{try{const f=$('loginForm'),v=Object.fromEntries(new FormData(f));if(!f.reportValidity())return;const r=await fetch('/api/auth/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(v)});if(!r.ok)throw Error('Could not create account. Use a unique email and a password of at least 12 characters including upper/lower case, a number and a symbol.');tell('Account created. Sign in to open your private client inventory.');}catch(e){fail(e);}};
$('logout').onclick=()=>{
 if(busy){tell('Wait for the current operation to finish.');return;}
 generation++;token=null;state=null;preview=null;account='';
 if(webWorkspace)location.replace('/workspace/index.html?mode=client');
 else location.reload();
};
setInterval(refreshCloud,30000);
document.addEventListener('visibilitychange',refreshCloud);
window.addEventListener('focus',refreshCloud);
if(native()){
 $('local').textContent='Use free local inventory';
 $('login').append($('local'));
 $('connect').click();
 $('storage').textContent='Stock management';
 tell('Sign in for shared stock or work offline on this device.');
 if(hybrid())requestAnimationFrame(()=>window.HybridWebView.SendRawMessage(JSON.stringify({id:'startup',action:'dashboardReady'})));
}
else if(webWorkspace){
 $('login').hidden=false;statusLine();tell('Sign in to access your inventory.');
}else tell('Open the Tracker workspace to sign in.');
})();
