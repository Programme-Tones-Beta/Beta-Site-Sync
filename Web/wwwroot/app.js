const $=id=>document.getElementById(id),I=name=>icons[name]||'',mobile=document.body.classList.contains('mobile')
const mark='<svg viewBox="0 0 40 44" fill="#ccfc45" aria-hidden="true"><path d="M20 1 39 11 31 16 20 10 9 16 28 26 20 31 1 21V11Z"/><path d="M20 43 1 33l8-5 11 6 11-6-19-10 8-5 19 10v10Z"/></svg>'
if(mobile)$('solo').append($('device'))
document.querySelectorAll('[data-i]').forEach(n=>n.outerHTML=I(n.dataset.i))
document.querySelector('.symbol').innerHTML=mark
const seed=[
['TD-018','Cordless drill','drill','Tool cage A','',1],
['EX-042','Tracked excavator','construction','West yard','Mia Chen',1],
['GL-104','Work gloves · L','hand','Stores B','',6,12],
['LS-024','Laser level','crosshair','Tool cage A','Noah Bell',1],
['SS-016','Safety glasses','glasses','Stores B','',18,10],
['GN-008','Generator · 6 kVA','zap','West yard','',1],
['TK-012','Socket set','wrench','Tool cage A','',1],
['HR-087','Safety harness','shield-check','Tool cage C','Sam Blake',1],
['BP-061','Battery pack','battery-charging','Charging bay','',1],
['HV-032','Hi-vis vests','shirt','Stores B','',24,10],
['RS-009','Rotary saw','disc','Tool cage C','',1],
['FL-036','Floodlight','lamp','West yard','',1]]
const start=()=>({items:seed.map(([id,name,icon,loc,who,qty,min])=>({id,name,icon,loc,who,qty,min})),due:24,log:[['Laser level issued','Noah Bell · Tool cage A','08:42','arrow-up-right'],['Battery pack returned','Charging bay · BP-061','08:16','arrow-down-left'],['Excavator issued','Mia Chen · West yard','07:31','arrow-up-right']]})
let db=start(),screen='home',selected=0,filter='All',query='',note='',last='',flash=false
const low=a=>a.qty<a.min,out=a=>!!a.who,available=a=>!a.who&&!a.min
const stat=a=>a.who?'Issued':low(a)?'Low stock':a.min?'In stock':'Available'
const badge=a=>'<span class="badge '+(a.who?'out':low(a)?'warn':'')+'">'+stat(a)+'</span>'
const tile=(i,cls='')=>'<div class="tile '+cls+'">'+I(i)+'</div>'
const row=(i,title,desc,action='',cls='',end='')=>`<${action?'button':'div'} class="row" ${action?'onclick="'+action+'"':''}>${tile(i,cls)}<div class="grow"><b>${title}</b><span class="mut">${desc}</span></div>${end||(action?I('chevron-right'):'')}</${action?'button':'div'}>`
const data=(k,v)=>`<div class="line data"><span class="mut">${k}</span><b>${v}</b></div>`
const hist=n=>db.log.slice(0,n).map(([a,b,c,d])=>row(d,a,b,'','',`<span class="mut">${c}</span>`)).join('')
const head=(s,other='')=>`<div class="heading"><h4>${s}</h4>${other}</div>`
const primary=(s,f,i='arrow-right')=>`<button class="primary" onclick="${f}">${s}${I(i)}</button>`
function jump(s){go(s);focusDevice()}
function focusDevice(){if(!mobile)$('device').scrollIntoView({block:'center'})}
function showMachine(){detail(1);focusDevice()}
function detail(i){selected=i;go('item')}
function openBoard(i){detail(i);focusDevice()}
function go(s,f='All'){screen=s;filter=f;query='';render()}
function board(){
const A=db.items,issued=A.filter(out),lows=A.filter(low),ready=A.filter(available)
$('machine').textContent=A[1].who?'●  With '+A[1].who:'●  Available in yard'
$('board').innerHTML=`<div class="heading"><div><div class="mono live">Kwinana · Demo data</div><h3>Site overview</h3></div><button class="smallbtn" onclick="go('reset');focusDevice()">${I('rotate-ccw')} Reset demo</button></div>
<div class="stats"><div><span>Tools available</span><b>${ready.length}</b></div><div><span>Issued</span><b>${issued.length}</b></div><div><span>Low stock</span><b>${lows.length}</b></div></div>
<div class="panel"><div class="line"><h4>Equipment & stock</h4><button class="smallbtn" onclick="jump('stock')">View all 12 ↗</button></div>
${[...new Set([last!==''?last:0,1,2,3,0])].slice(0,4).map(i=>{let a=A[i];return row(a.icon,a.name,a.id+' · '+(a.who||a.loc)+(a.min?' · '+a.qty+' units':''),'openBoard('+i+')','',badge(a))}).join('')}</div>
<div class="panel"><div class="line"><h4>Shift activity</h4><button class="smallbtn" onclick="report()">${I('download')} Report</button></div>${hist(3)}</div><div class="mut">Phone and board share this demo session. No live inventory is connected.</div>`
if(flash){$('board').querySelectorAll('.panel .row:first-of-type').forEach(e=>e.classList.add('tick'));flash=false}
}
function home(){
let a=db.items,ls=a.filter(low)
return `<div class="cover"><div class="line"><div class="mono">Day shift &nbsp; / &nbsp; WA</div></div><h3>Kwinana<br>West Yard</h3><div class="counts">${[['Available',a.filter(available).length],['Issued',a.filter(out).length],['Low stock',ls.length]].map(([l,n])=>`<button onclick="go('stock','${l}')"><b>${n}</b>${l}</button>`).join('')}</div></div>
<div class="actions"><button onclick="go('scan')">${I('scan-line')} Scan tag</button><button onclick="go('delivery')">${I('package-open')} Receive</button></div>
${head('Shift tasks',`<span class="alertCount">${ls.length+Number(!!db.due)} open</span>`)}
<div class="block">${db.due?row('truck','Delivery waiting',db.due+' pairs of gloves · PO-2091',"go('delivery')",'lime'):''}${ls.map(x=>row('triangle-alert',x.name,x.qty+' left · Minimum '+x.min,'detail('+a.indexOf(x)+')','alert')).join('')}${!ls.length&&!db.due?row('circle-check','All caught up','No deliveries or shortages','','lime'):''}</div>
${head('Recent activity','<button class="link" onclick="go(\'log\')">See all →</button>')}<div>${hist(3)}</div>`
}
function stockRows(){let a=db.items.filter(a=>(filter==='All'||stat(a)===filter)&&[a.id,a.name,a.who,a.loc].join(' ').toLowerCase().includes(query.toLowerCase().trim()))
return a.map(x=>row(x.icon,x.name,x.id+' · '+(x.who||x.loc)+(x.min?' · '+x.qty+' units':''),'detail('+db.items.indexOf(x)+')',low(x)?'alert':'',badge(x))).join('')||'<p class="info">No matching items. Try another filter or search.</p>'}
function page(){
let a=db.items[selected],btn=primary
switch(screen){
case 'home':return home()
case 'stock':return `<h3>Inventory</h3><p class="info">12 lines · Kwinana West Yard</p><input type="search" aria-label="Search inventory" placeholder="Search tools, tags or people" oninput="query=this.value;$('matches').innerHTML=stockRows()"><div class="chips">${['All','Available','Issued','Low stock'].map(f=>`<button class="${filter===f?'on':''}" onclick="go('stock','${f}')">${f}</button>`).join('')}</div><div id="matches">${stockRows()}</div>`
case 'scan':return `<h3>Scan a tag</h3><p class="info">Demo scanner · Choose a sample tag below. No camera needed.</p><div class="finder"><div class="barcode">SITESYNC · TD-018</div></div>${btn('Scan drill · TD-018','detail(0)','scan-line')}${head('Other sample tags')}${[1,2,3].map(i=>row(db.items[i].icon,db.items[i].name,db.items[i].id,'detail('+i+')')).join('')}`
case 'item':return `<div class="line"><span class="mono">${a.id}</span>${badge(a)}</div><div class="largeIcon">${I(a.icon)}</div><h3>${a.name}</h3>${data('Site','Kwinana')}${data('Storage',a.loc)}${a.min?data('In stock',a.qty)+data('Minimum',a.min):data('Assigned to',a.who||'Unassigned')}
${a.min?`<form onsubmit="event.preventDefault();consume()"><p class="info">Record supplies used by the crew.</p><label>Quantity used<input id="qty" type="number" min="1" max="${a.qty}" value="1" required></label>${a.qty?'<button class="primary">Record use</button>':''}</form>${selected===2&&db.due?btn('Receive delivery',"go('delivery')",'truck'):''}`:a.who?btn('Confirm return','moveTool()','arrow-down-left'):`<p class="info">Select a crew member to take this item.</p><label>Issue to<select id="who"><option>Alex Morgan</option><option>Sam Blake</option><option>Noah Bell</option><option>Mia Chen</option></select></label>${btn('Confirm checkout','moveTool()','arrow-up-right')}`}`
case 'delivery':return `<h3>Receive stock</h3>${db.due?`<p class="info">Match the quantity delivered to the outstanding order. Partial deliveries stay open.</p><div class="block">${row('truck','PO-2091','West Coast Supplies','','lime')}${data('Item','Work gloves · L')}${data('Still due',db.due+' pairs')}${data('On shelf',db.items[2].qty+' pairs')}</div><form onsubmit="event.preventDefault();receive()"><br><label>Pairs received<input id="qty" min="1" max="${db.due}" type="number" required value="${db.due}"></label><button class="primary">Confirm delivery ${I('check')}</button></form>`:`<div class="done">${I('package-check')}<h3>Delivery complete</h3><p class="info">All 24 pairs received.</p></div>${btn('View gloves','detail(2)')}`}`
case 'log':return '<h3>Shift activity</h3><p class="info">Kwinana West Yard · Demo shift</p>'+btn('Download shift report','report()','download')+hist(db.log.length)
case 'more':return '<h3>Demo workspace</h3><p class="info">Explore the field app with sample equipment and a fictional crew. Changes last until you reload this page.</p>'+row('clipboard-list','Shift report','Download a text summary','report()')+row('rotate-ccw','Reset demo','Restore the opening shift',"go('reset')")+'<a class="wide" style="display:block" href="index.html#home">Visit homepage ↗</a><p class="info">SiteSync Tracker · Beta-Tech_sync<br>Interactive concept · No camera or server connection</p>'
case 'reset':return '<h3>Reset this demo?</h3><p class="info">Restores the original equipment, activity and stock counts on this page.</p>'+btn('Reset shift','resetDemo()','rotate-ccw')+'<button class="wide" onclick="go(\'home\')">Cancel</button>'
case 'done':return `<div class="done">${I('circle-check')}<h3>${note}</h3><p class="info">${db.log[0][1]}</p></div><div class="block">${row(a.icon,a.name,a.id,'detail('+selected+')','lime')}${data('Now',a.min?a.qty+' in stock':a.who||'Available')}${data('Updated','Demo site board')}</div>${btn('Back to dashboard',"go('home')")}<button class="wide" onclick="detail(${selected})">View item</button>`
}}
function render(){board();$('app').innerHTML=`<div class="bar"><span class="symbol">${mark}</span><div class="grow"><b>SiteSync Tracker</b><small>Field workspace</small></div><button class="tag" onclick="go('more')">DEMO</button><button class="avatar" onclick="go('more')" aria-label="Demo settings">TW</button></div>
<div class="scroll">${['item','delivery','reset'].includes(screen)?'<button class="back" onclick="go(\'home\')">← Dashboard</button>':''}${page()}</div>
<div class="tabs">${[['home','house','Home'],['stock','boxes','Inventory'],['scan','scan-line','Scan'],['log','history','Activity'],['more','menu','More']].map(([s,i,t])=>`<button class="${screen===s?'on ':''}${s==='scan'?'scan':''}" aria-label="${t}" onclick="go('${s}')">${I(i)}${s==='scan'?'':t}</button>`).join('')}</div>`}
function record(title,desc,icon){let time=new Date().toLocaleTimeString('en-AU',{hour:'2-digit',minute:'2-digit',hour12:false});note=title;last=selected;flash=true;db.log.unshift([title,desc,time,icon]);go('done')}
function moveTool(){let a=db.items[selected],from=a.who;a.who=from?'':$('who').value;record(a.name+(from?' returned':' issued'),(from||a.who)+' · '+a.id,from?'arrow-down-left':'arrow-up-right')}
function receive(){let n=Number($('qty').value);if(!Number.isInteger(n)||n<1||n>db.due)return;selected=2;db.items[2].qty+=n;db.due-=n;record('Delivery received',n+' pairs of gloves · PO-2091','truck')}
function consume(){let a=db.items[selected],n=Number($('qty').value);if(!Number.isInteger(n)||n<1||n>a.qty)return;a.qty-=n;record('Stock updated',a.name+' · '+n+' used','package-minus')}
function resetDemo(){db=start();last='';go('home')}
function report(){let content=['SiteSync Tracker | Kwinana West Yard | DEMO ONLY','Shift handover',new Date().toLocaleString('en-AU'),'','Open delivery PO-2091 | '+db.due+' pairs due','','Inventory',...db.items.map(a=>[a.id,a.name,a.qty,a.who||a.loc,stat(a)].join(' | ')),'','Activity (latest first)',...db.log.map(([t,d,h])=>h+' | '+t+' | '+d)].join('\r\n');let a=document.createElement('a');a.href=URL.createObjectURL(new Blob([content],{type:'text/plain'}));a.download='SiteSync-demo-handover.txt';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)}
// On phones the hero uses a lossless crop. Delay the full demo photo until the demo approaches.
if (!mobile && matchMedia('(max-width:520px)').matches && 'IntersectionObserver' in window) {
  const device = $('device')
  device.style.setProperty('--demo-photo', 'none')
  const preview = new IntersectionObserver(entries => {
    if (entries.some(entry => entry.isIntersecting)) {
      device.style.removeProperty('--demo-photo')
      preview.disconnect()
    }
  }, {rootMargin:'80px'})
  preview.observe(device)
}
render()
