/* Title CRM · direction A · base.js — shared mockup behaviours. Needs icons.js and audit.js before it. API on window.TC (see README.md). */
(function(){
var TC=window.TC={},D=document,KEY='tc-mock-v2';
var THEMES=TC.THEMES=window.TCAudit.THEMES;
TC.STAGES=window.TCAudit.STAGES;
var state=TC.state={theme:'system',dayTheme:'day',nightTheme:'night',text:'normal',density:'comfortable',role:'staff',device:innerWidth<900?'phone':'desktop',screen:''};
try{var saved=JSON.parse(localStorage.getItem(KEY)||'{}');['theme','dayTheme','nightTheme','text','density','role'].forEach(function(k){if(saved[k])state[k]=saved[k]})}catch(e){}
function save(){try{localStorage.setItem(KEY,JSON.stringify(state))}catch(e){}}
function $(s,r){return (r||D).querySelector(s)}
function $$(s,r){return [].slice.call((r||D).querySelectorAll(s))}
function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
TC.$=$;TC.$$=$$;TC.esc=esc;
TC.ic=function(n,cls){return '<svg class="ic'+(cls?' '+cls:'')+'" aria-hidden="true"><use href="#i-'+n+'"/></svg>'};
TC.pill=function(kind,text){return '<span class="pill p-'+kind+'">'+esc(text)+'</span>'};
TC.stagePill=function(n){return TC.pill('st'+n,TC.STAGES[n-1])};
TC.initials=function(n){var w=n.trim().split(/\s+/);return (w.length>1?w[0][0]+w[1][0]:n.slice(0,2)).toUpperCase()};
TC.avatar=function(n,cls,st){return '<i class="avatar'+(cls?' '+cls:'')+'"'+(st?' data-state="'+st+'"':'')+' aria-hidden="true">'+TC.initials(n)+'</i>'};

/* ----- people and navigation by role (brief v2 + product-map 5.2) ----- */
TC.PEOPLE={staff:{name:'Sathya Moorthy',job:'Search'},qc:{name:'Uma',job:'QC'},lead:{name:'Ashok S',job:'Typing lead'},admin:{name:'Priya N',job:'Admin'}};
TC.ROLES=[['staff','Staff'],['qc','QC'],['lead','Lead'],['admin','Admin']];
var I={overview:['Overview','overview'],work:['My work','work',6],orders:['Orders','orders'],counties:['Counties','counties'],team:['Team','team'],approvals:['Approvals','approvals',7],reports:['Reports','reports'],
 mytime:['My time','time'],mypay:['My pay','pay'],clients:['Clients','clients'],billing:['Billing','billing'],people:['People','people'],teamtime:['Team time','teamtime'],payroll:['Payroll','payroll'],hiring:['Hiring','hiring'],petty:['Petty cash','petty'],config:['Settings','settings']};
TC.NAV={staff:[['',['work','orders','counties','mytime','mypay']]],
 qc:[['',['work','orders','team','mytime','mypay']]],
 lead:[['',['overview','work','orders','team','approvals','reports']],['Me',['mytime','mypay']]],
 admin:[['',['overview','orders','team','approvals']],['Business',['clients','billing']],['People',['people','teamtime','payroll','hiring']],['Office',['petty','reports']],['',['config']],['Me',['mytime','mypay']]]};
TC.BAR={staff:['work','orders','mytime','mypay'],qc:['work','orders','mytime','mypay'],lead:['overview','orders','approvals','team'],admin:['overview','orders','approvals','team']};
TC.COUNTS={staff:{work:6},qc:{work:9},lead:{work:2,approvals:7},admin:{approvals:11}};
TC.navLabel=function(id){return I[id]?I[id][0]:id};

function buildShell(app){
 var sheet=$(':scope > .sheet, :scope > .main > .sheet',app);if(!sheet||app._shell)return;app._shell=1;
 var side=D.createElement('aside');side.className='side';side.setAttribute('aria-label','Main menu');
 var main=D.createElement('div');main.className='main';var top=D.createElement('header');top.className='top';
 var bar=D.createElement('nav');bar.className='tabbar';bar.setAttribute('aria-label','Main menu');
 var layer=D.createElement('div');layer.className='layer';layer.innerHTML='<div class="toasts" role="status" aria-live="polite"></div>';
 var scr=D.createElement('button');scr.className='drawer-scrim';scr.type='button';scr.setAttribute('aria-label','Close menu');scr.dataset.drawer='close';
 app.insertBefore(side,sheet);main.appendChild(top);main.appendChild(sheet);app.appendChild(main);app.appendChild(bar);app.appendChild(scr);app.appendChild(layer);
 app._side=side;app._top=top;app._bar=bar;drawShell(app)}
function navBtn(id,cur,counts){var it=I[id],c=counts[id];return '<a class="nav" href="#" data-nav="'+id+'"'+(id===cur?' aria-current="page"':'')+'>'+TC.ic(it[1])+'<span>'+it[0]+'</span>'+(c?'<b class="count" aria-label="'+c+' waiting">'+c+'</b>':'')+'</a>'}
function drawShell(app){
 var role=state.role,cur=app.dataset.current||'',me=TC.PEOPLE[role],counts=TC.COUNTS[role]||{};
 app._side.innerHTML='<div class="brand"><i>T</i>Title CRM</div>'+TC.NAV[role].map(function(g){return (g[0]?'<p class="navgroup">'+g[0]+'</p>':'')+g[1].map(function(id){return navBtn(id,cur,counts)}).join('')}).join('')+
  '<p class="side-foot">Night shift · 8:00 PM – 5:00 AM IST</p>';
 app._top.innerHTML='<button type="button" class="iconbtn menu-btn" data-drawer="open" aria-label="Open menu">'+TC.ic('menu')+'</button>'+
  '<button type="button" class="searchbox" data-palette>'+TC.ic('search')+'<span class="grow">Search orders, people, pages</span><kbd>Ctrl K</kbd></button>'+
  '<div class="clocks" aria-label="Clocks"><span><b data-clock="Asia/Kolkata">2:14 AM</b>IST · your time</span><span><b data-clock="America/New_York">3:44 PM</b>ET · client time</span></div>'+
  '<button type="button" class="iconbtn phone-only" data-palette aria-label="Search">'+TC.ic('search')+'</button>'+
  '<button type="button" class="iconbtn" data-menu="tc-bell" data-align="end" aria-label="Notifications, 3 new" data-tip="Notifications" data-tip-side="left">'+TC.ic('bell')+'<span class="badge" aria-hidden="true">3</span></button>'+
  '<button type="button" class="account" data-menu="tc-account" data-align="end" aria-label="Account: '+me.name+'">'+TC.avatar(me.name)+'<span><b>'+me.name+'</b>'+me.job+'</span></button>';
 app._bar.innerHTML=TC.BAR[role].map(function(id){var it=I[id],c=counts[id];return '<button type="button" class="tab" data-nav="'+id+'"'+(id===cur?' aria-current="page"':'')+'><span>'+TC.ic(it[1])+(c?'<b class="badge">'+c+'</b>':'')+'</span>'+it[0]+'</button>'}).join('')+
  '<button type="button" class="tab" data-drawer="open"'+(cur&&TC.BAR[role].indexOf(cur)<0?' aria-current="page"':'')+'><span>'+TC.ic('more')+'</span>More</button>';
 tick()}
TC.drawShells=function(){$$('.app[data-shell]').forEach(function(a){buildShell(a);drawShell(a)})};
function tick(){$$('[data-clock]').forEach(function(b){try{b.textContent=new Intl.DateTimeFormat('en-US',{hour:'numeric',minute:'2-digit',timeZone:b.dataset.clock}).format(new Date())}catch(e){}})}
setInterval(tick,30000);
function sharedMenus(){
 if($('#tc-account'))return;var me=function(){return TC.PEOPLE[state.role]};
 var d=D.createElement('div');d.hidden=true;
 d.innerHTML='<div class="menu" id="tc-account" role="menu" hidden><div class="menu-who" data-me></div><div class="menu-sep"></div>'+
  [['people','My profile'],['shield','Security'],['bell','Notifications'],['palette','Appearance','appearance'],['keyboard','Keyboard shortcuts']].map(function(m){return '<button type="button" class="menu-item" role="menuitem"'+(m[2]?' data-go="'+m[2]+'"':'')+'>'+TC.ic(m[0])+m[1]+'</button>'}).join('')+
  '<div class="menu-sep"></div><button type="button" class="menu-item" role="menuitem">'+TC.ic('logout')+'Sign out</button></div>'+
  '<div class="menu" id="tc-bell" role="menu" hidden style="width:340px"><p class="menu-label">New</p>'+
  [['QC sent 4192254-2 back to you','Uma · “Chain of title is missing the 2019 deed” · 6 min ago'],['Your leave on 24–26 Nov was approved','Ashok S · 1 h ago'],['Order 4192301-1 is due in 2 hours','118 Sara Ln, Johnstown, PA · due 6:00 PM ET']].map(function(n){return '<button type="button" class="menu-item" role="menuitem"><span><b style="display:block;font-weight:600">'+n[0]+'</b><span class="meta">'+n[1]+'</span></span></button>'}).join('')+
  '<div class="menu-sep"></div><button type="button" class="menu-item" role="menuitem">See all notifications</button></div>';
 D.body.appendChild(d)}

/* ----- settings: theme, text size, density, role, device ----- */
function hostDark(){var t=D.documentElement.getAttribute('data-theme');return t==='dark'||(t!=='light'&&window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches)}
TC.resolveTheme=function(){return state.theme==='system'?(hostDark()?state.nightTheme:state.dayTheme):state.theme};
function apply(){
 var b=D.body,r=D.documentElement;b.setAttribute('data-theme',TC.resolveTheme());
 r.setAttribute('data-text',state.text);r.setAttribute('data-density',state.density);b.setAttribute('data-role',state.role);
 $$('.frame').forEach(function(f){if(!f.hasAttribute('data-device-fixed'))f.setAttribute('data-device',state.device)});
 $$('[data-roles]').forEach(function(e){e.hidden=e.getAttribute('data-roles').split(' ').indexOf(state.role)<0||(e.hasAttribute('data-screen')&&e.dataset.screen!==state.screen)});
 $$('[data-devices]').forEach(function(e){e.hidden=e.getAttribute('data-devices')!==state.device});
 $$('[data-set]').forEach(function(e){var k=e.dataset.set,v=e.dataset.value;
  if(e.matches('button'))e.setAttribute('aria-pressed',String(state[k]===v));
  else if(e.matches('input[type=radio]'))e.checked=state[k]===e.value;
  else if(e.matches('input[type=checkbox]'))e.checked=state[k]===(e.dataset.on||'system');
  else if(e.matches('select'))e.value=state[k]});
 $$('[data-me]').forEach(function(e){var me=TC.PEOPLE[state.role];e.innerHTML=TC.avatar(me.name,'big')+'<span class="who-line"><span><b>'+me.name+'</b><span>'+me.job+' · Title CRM</span></span></span>'});
 $$('[data-bind]').forEach(function(e){var k=e.dataset.bind;e.textContent=k==='themeName'?themeName(TC.resolveTheme()):k==='person'?TC.PEOPLE[state.role].name:state[k]})}
function themeName(id){var t=THEMES.filter(function(x){return x.id===id})[0];return t?t.name:id}
TC.themeName=themeName;
TC.set=function(k,v){if(state[k]===v&&k!=='screen')return;state[k]=v;
 if(k==='theme'&&v!=='system'){var t=THEMES.filter(function(x){return x.id===v})[0];if(t)state[t.mode==='day'?'dayTheme':'nightTheme']=v}
 save();if(k==='screen')showScreen();if(k==='role'||k==='screen')TC.drawShells();apply();if(k==='screen'||k==='role'||k==='device')closeAll();else closeMenu();
 D.dispatchEvent(new CustomEvent('tc:change',{detail:{key:k,value:v}}))};
new MutationObserver(function(){if(D.body)apply()}).observe(D.documentElement,{attributes:true,attributeFilter:['data-theme']});
if(window.matchMedia)matchMedia('(prefers-color-scheme: dark)').addEventListener('change',function(){apply();D.dispatchEvent(new CustomEvent('tc:change',{detail:{key:'theme'}}))});

/* ----- screens: <section data-screen="id" data-label="…" data-nav="orders" [data-bare] [data-roles="lead admin"]> ----- */
function screens(){return $$('[data-screen]')}
function showScreen(){var list=screens();if(!list.length)return;
 var ok=list.filter(function(s){return s.dataset.screen===state.screen&&(!s.dataset.roles||s.dataset.roles.split(' ').indexOf(state.role)>=0)})[0];
 if(!ok){ok=list.filter(function(s){return !s.dataset.roles||s.dataset.roles.split(' ').indexOf(state.role)>=0})[0];state.screen=ok.dataset.screen}
 list.forEach(function(s){s.hidden=s!==ok});
 var app=ok.closest('.app');if(app){app.dataset.current=ok.dataset.nav||'';app.classList.toggle('bare',ok.hasAttribute('data-bare'));var sh=$('.sheet',app);if(sh)sh.scrollTop=0}
 try{if(location.hash.slice(1)!==state.screen)history.replaceState(null,'','#'+state.screen)}catch(e){}}
TC.go=function(id){if(screens().some(function(s){return s.dataset.screen===id}))TC.set('screen',id);else TC.toast('This mockup does not draw “'+id+'”.')};
addEventListener('hashchange',function(){var h=location.hash.slice(1);if(h&&h!==state.screen&&screens().some(function(s){return s.dataset.screen===h}))TC.set('screen',h)});

/* ----- mock bar: <div id="mockbar" data-title="…" [data-roles="off"]></div> ----- */
function seg(label,key,opts){return '<div class="ctl"><span id="mb-'+key+'">'+label+'</span><div class="seg" role="group" aria-labelledby="mb-'+key+'">'+opts.map(function(o){return '<button type="button" data-set="'+key+'" data-value="'+o[0]+'">'+(o[2]?TC.ic(o[2]):'')+o[1]+'</button>'}).join('')+'</div></div>'}
function drawMockbar(){var bar=$('#mockbar');if(!bar)return;var sc=screens().map(function(s){return [s.dataset.screen,s.dataset.label||s.dataset.screen]});
 bar.className='mockbar';
 bar.innerHTML='<div class="mock-id"><b>'+esc(bar.dataset.title||'Title CRM')+'</b><span>Design mockup · direction A</span></div>'+
  (sc.length>1?(sc.length>6?'<div class="ctl"><label for="mb-screen">Screen</label><div class="control select"><select class="input" id="mb-screen" data-set="screen">'+sc.map(function(o){return '<option value="'+o[0]+'">'+esc(o[1])+'</option>'}).join('')+'</select></div></div>':seg('Screen','screen',sc)):'')+
  (bar.dataset.roles==='off'?'':seg('Signed in as','role',TC.ROLES))+
  seg('Width','device',[['desktop','Desktop','system'],['phone','Phone','phone']])+
  '<div class="ctl"><label for="mb-theme">Theme</label><div class="control select"><select class="input" id="mb-theme" data-set="theme"><option value="system">Match system</option>'+
  ['day','night'].map(function(m){return '<optgroup label="'+(m==='day'?'Light':'Dark')+'">'+THEMES.filter(function(t){return t.mode===m}).map(function(t){return '<option value="'+t.id+'">'+t.name+'</option>'}).join('')+'</optgroup>'}).join('')+'</select></div></div>'}

/* ----- overlays: menus, dialogs, peek, toast ----- */
function layerOf(el){var app=el&&el.closest?el.closest('.app'):null;app=app||$('.app');return app?$(':scope > .layer',app):null}
var openMenu=null,stack=[];
function closeMenu(){if(!openMenu)return;openMenu.m.hidden=true;if(openMenu.temp)openMenu.m.remove();openMenu.btn.setAttribute('aria-expanded','false');openMenu=null}
function placeMenu(btn,m){var layer=layerOf(btn);if(!layer)return;layer.appendChild(m);m.hidden=false;m.style.left='0';m.style.top='0';
 var a=layer.getBoundingClientRect(),b=btn.getBoundingClientRect(),w=m.offsetWidth,h=m.offsetHeight;
 var left=btn.dataset.align==='end'?b.right-a.left-w:b.left-a.left;if(left+w>a.width-8)left=a.width-8-w;if(left<8)left=8;
 var top=b.bottom-a.top+6;if(top+h>a.height-8)top=Math.max(8,b.top-a.top-h-6);
 m.style.left=left+'px';m.style.top=top+'px';btn.setAttribute('aria-expanded','true');
 var first=$('.menu-item,[tabindex],input',m);if(first)first.focus({preventScroll:true})}
TC.menu=function(btn,items){ /* items: {label,icon,checked,keep,danger,kbd,onClick} | {sep:1} | {heading:''} */
 if(openMenu&&openMenu.btn===btn){closeMenu();return}closeMenu();
 var m=D.createElement('div');m.className='menu';m.setAttribute('role','menu');
 function draw(){m.innerHTML=items.map(function(it,i){if(it.sep)return '<div class="menu-sep"></div>';if(it.heading)return '<p class="menu-label">'+esc(it.heading)+'</p>';
  var ck='checked' in it;return '<button type="button" class="menu-item'+(it.danger?' danger':'')+'" role="'+(ck?(it.radio?'menuitemradio':'menuitemcheckbox'):'menuitem')+'"'+(ck?' aria-checked="'+!!it.checked+'"':'')+' data-i="'+i+'">'+(it.icon?TC.ic(it.icon):'')+'<span class="grow">'+esc(it.label)+'</span>'+(it.meta?'<span class="meta num">'+esc(it.meta)+'</span>':'')+'</button>'}).join('')}
 draw();m.addEventListener('click',function(e){var b=e.target.closest('.menu-item');if(!b)return;var it=items[+b.dataset.i];
  if(it.keep){if(it.radio)items.forEach(function(o){if(o.radio===it.radio)o.checked=false});it.checked=it.radio?true:!it.checked;if(it.onClick)it.onClick(it.checked);var i=b.dataset.i;draw();var nb=$('[data-i="'+i+'"]',m);if(nb)nb.focus();e.stopPropagation()}
  else{closeMenu();btn.focus();if(it.onClick)it.onClick()}});
 placeMenu(btn,m);openMenu={btn:btn,m:m,temp:true}};
function toggleStatic(btn){var m=D.getElementById(btn.dataset.menu);if(!m)return;if(openMenu&&openMenu.btn===btn){closeMenu();return}closeMenu();placeMenu(btn,m);openMenu={btn:btn,m:m}}
TC.open=function(id,from){var el=typeof id==='string'?D.getElementById(id):id;if(!el)return;closeMenu();var layer=layerOf(from||el)||layerOf();
 var isPeek=el.classList.contains('peek'),sc=null;
 if(isPeek){stack.filter(function(s){return s.el.classList.contains('peek')}).forEach(function(s){TC.close(s.el)});sc=D.createElement('div');sc.className='peek-scrim';sc.addEventListener('click',function(){TC.close(el)});layer.appendChild(sc)}
 el._home=el._home||el.parentNode;layer.appendChild(el);el.hidden=false;
 $$('[data-step]',el).forEach(function(s){s.hidden=s.dataset.step!=='1'});
 stack.push({el:el,sc:sc,back:D.activeElement});
 var f=$('[autofocus]',el)||$('.dlg-foot .btn.primary, .peek-foot .btn.primary',el)||$('button,input,select,textarea,a[href]',el);if(f)f.focus({preventScroll:true});
 D.dispatchEvent(new CustomEvent('tc:open',{detail:{id:el.id}}));return el};
TC.peek=TC.open;
TC.close=function(el){var i=el?stack.map(function(s){return s.el}).indexOf(el):stack.length-1;if(i<0)return;var s=stack.splice(i,1)[0];s.el.hidden=true;if(s.sc)s.sc.remove();if(s.el._temp)s.el.remove();else if(s.el._home)s.el._home.appendChild(s.el);if(s.back&&s.back.focus&&D.contains(s.back))s.back.focus({preventScroll:true})};
function closeAll(){closeMenu();while(stack.length)TC.close();$$('.toasts').forEach(function(t){t.innerHTML=''})}
TC.toast=function(o){if(typeof o==='string')o={text:o};var layer=layerOf(o.from)||layerOf();if(!layer)return;var box=$('.toasts',layer),t=D.createElement('div');t.className='toast';
 t.innerHTML=(o.icon===false?'':TC.ic(o.icon||'ok'))+'<span class="grow">'+esc(o.text)+'</span>'+(o.undo?'<button type="button" class="btn text" data-u>'+esc(o.undoLabel||'Undo')+'</button>':'')+'<button type="button" class="iconbtn" aria-label="Dismiss" data-x style="color:inherit">'+TC.ic('x')+'</button>';
 var timer=setTimeout(kill,o.ms||7000);function kill(){clearTimeout(timer);t.remove()}
 t.addEventListener('click',function(e){if(e.target.closest('[data-u]')){kill();o.undo();TC.toast({text:o.undone||'Undone',icon:'undo'})}else if(e.target.closest('[data-x]'))kill()});
 while(box.children.length>2)box.firstChild.remove();box.appendChild(t);return t};
TC.confirm=function(o){ /* {kind:'check'|'override'|'loss', title, text, losses:[], reasonLabel, action, cancel, onYes(reason)} */
 var el=D.createElement('div');el.className='scrim';el._temp=true;var k=o.kind||'check',id='cf'+Date.now();
 el.innerHTML='<div class="dlg" role="alertdialog" aria-modal="true" aria-labelledby="'+id+'"><span class="grab"></span><div class="dlg-head"><h2 id="'+id+'">'+esc(o.title)+'</h2></div>'+(o.text?'<p>'+esc(o.text)+'</p>':'')+
  (o.losses?'<ul class="losses">'+o.losses.map(function(l){return '<li>'+TC.ic(k==='loss'?'stop':'info')+'<span>'+esc(l)+'</span></li>'}).join('')+'</ul>':'')+
  (k==='override'?'<div class="field"><label for="'+id+'r">'+esc(o.reasonLabel||'Reason')+'</label><div class="control"><input class="input" id="'+id+'r" placeholder="'+esc(o.reasonHint||'')+'"></div><p class="help">'+esc(o.reasonHelp||'Saved on the record with your name.')+'</p></div>':'')+
  '<div class="dlg-foot">'+(k==='override'?'<p class="reason" data-why>'+TC.ic('info')+'Write a reason to continue.</p>':'')+'<button type="button" class="btn text" data-no>'+esc(o.cancel||'Cancel')+'</button><button type="button" class="btn '+(k==='loss'?'danger':'primary')+'" data-yes'+(k==='override'?' aria-disabled="true"':'')+'>'+esc(o.action||'Continue')+'</button></div></div>';
 var yes=$('[data-yes]',el),inp=$('input',el);
 if(inp)inp.addEventListener('input',function(){var ok=inp.value.trim().length>2;yes.setAttribute('aria-disabled',String(!ok));$('[data-why]',el).hidden=ok});
 el.addEventListener('click',function(e){if(e.target.closest('[data-no]')||e.target===el){TC.close(el);el.remove()}
  else if(e.target.closest('[data-yes]')){if(yes.getAttribute('aria-disabled')==='true'){inp.focus();return}var r=inp?inp.value.trim():'';TC.close(el);el.remove();if(o.onYes)o.onYes(r)}});
 (layerOf(o.from)||layerOf()).appendChild(el);TC.open(el,o.from);if(k==='loss')$('[data-no]',el).focus();else if(inp)inp.focus()};
TC.palette=function(from){var role=state.role,ids=[];TC.NAV[role].forEach(function(g){ids=ids.concat(g[1])});
 var el=D.createElement('div');el.className='scrim';el._temp=true;el.style.alignItems='flex-start';
 el.innerHTML='<div class="dlg" role="dialog" aria-modal="true" aria-label="Search" style="margin-top:6vh;padding:12px;gap:8px"><div class="control" style="border-radius:999px"><span class="addon" style="border:0">'+TC.ic('search')+'</span><input class="input" id="tc-pal" placeholder="Order number, address, person or page" autofocus></div>'+
  '<p class="menu-label">Recent</p><button class="option" type="button"><span class="who"><b>4192254-2 · 118 Sara Ln, Johnstown, PA</b><span>Order · Cambria County · MGR</span></span>'+TC.stagePill(1)+'</button>'+
  '<p class="menu-label">Go to</p>'+ids.map(function(id){return '<button class="option" type="button" data-nav="'+id+'">'+TC.ic(I[id][1])+'<span class="who">'+I[id][0]+'</span></button>'}).join('')+'</div>';
 el.addEventListener('click',function(e){if(e.target===el||e.target.closest('.option')){TC.close(el);el.remove()}});
 (layerOf(from)||layerOf()).appendChild(el);TC.open(el,from)};

/* ----- delegated behaviours ----- */
D.addEventListener('click',function(e){var t=e.target,b;
 if(openMenu&&!t.closest('.menu')&&!openMenu.btn.contains(t))closeMenu();
 if((b=t.closest('[data-set]'))&&b.matches('button')){TC.set(b.dataset.set,b.dataset.value);return}
 if(b=t.closest('[data-menu]')){toggleStatic(b);return}
 if(b=t.closest('[data-go]')){closeMenu();TC.go(b.dataset.go);return}
 if(b=t.closest('[data-palette]')){TC.palette(b);return}
 if(b=t.closest('button[data-drawer]')){var app=b.closest('.app');app.dataset.drawer=b.dataset.drawer==='open'?'open':'';if(b.dataset.drawer==='open'){var n=$('.nav',app._side);if(n)n.focus()}return}
 if(b=t.closest('a[data-nav],button[data-nav]')){e.preventDefault();var ap=b.closest('.app');if(ap)ap.dataset.drawer='';var hit=screens().filter(function(s){return s.dataset.nav===b.dataset.nav})[0];
  if(hit)TC.set('screen',hit.dataset.screen);else D.dispatchEvent(new CustomEvent('tc:nav',{detail:{id:b.dataset.nav}}));return}
 if(b=t.closest('[data-open]')){TC.open(b.dataset.open,b);return}
 if(b=t.closest('[data-peek]')){TC.open(b.dataset.peek,b);return}
 if(b=t.closest('[data-close]')){var o=b.closest('.scrim,.peek');if(o)TC.close(o);return}
 if(t.classList&&t.classList.contains('scrim')&&!t.hasAttribute('data-strict')&&stack.length&&stack[stack.length-1].el===t){TC.close(t);return}
 if(b=t.closest('[data-step-go]')){var dl=b.closest('.dlg,.peek,[data-steps]');$$('[data-step]',dl).forEach(function(s){s.hidden=s.dataset.step!==b.dataset.stepGo});var f=$('[data-step]:not([hidden]) :is(input,select,textarea,button)',dl);if(f)f.focus({preventScroll:true});return}
 if(b=t.closest('.tabs button[aria-controls]')){$$('button',b.parentNode).forEach(function(x){var on=x===b;x.setAttribute('aria-selected',String(on));x.tabIndex=on?0:-1;var p=D.getElementById(x.getAttribute('aria-controls'));if(p)p.hidden=!on});D.dispatchEvent(new CustomEvent('tc:tab',{detail:{id:b.getAttribute('aria-controls')}}));return}
 if((b=t.closest('.seg button'))&&!b.dataset.set){$$('button',b.parentNode).forEach(function(x){x.setAttribute('aria-pressed',String(x===b))});b.parentNode.dispatchEvent(new CustomEvent('tc:pick',{bubbles:true,detail:{value:b.dataset.value}}));return}
 if((b=t.closest('.chips[data-single] .chip'))){$$('.chip',b.parentNode).forEach(function(x){x.setAttribute('aria-pressed',String(x===b))});b.parentNode.dispatchEvent(new CustomEvent('tc:pick',{bubbles:true,detail:{value:b.dataset.value}}));return}
 if(b=t.closest('.chip[data-toggle]')){b.setAttribute('aria-pressed',String(b.getAttribute('aria-pressed')!=='true'));return}
 if(b=t.closest('[data-busy]')){b.setAttribute('aria-busy','true');var say=b.dataset.busy;setTimeout(function(){b.removeAttribute('aria-busy');if(say)TC.toast({text:say,from:b})},1100);return}
 if(b=t.closest('[data-toast]')){TC.toast({text:b.dataset.toast,from:b,undo:b.hasAttribute('data-undo')?function(){}:null});return}
 if((b=t.closest('.menu-item'))&&openMenu&&!openMenu.temp)closeMenu()});
D.addEventListener('change',function(e){var t=e.target;if(!t.dataset||!t.dataset.set)return;
 if(t.type==='checkbox')TC.set(t.dataset.set,t.checked?(t.dataset.on||'system'):(t.dataset.off||TC.resolveTheme()));else TC.set(t.dataset.set,t.value)});
D.addEventListener('keydown',function(e){
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();if(!$('#tc-pal'))TC.palette();return}
 if(e.key==='Escape'){if(openMenu){var b=openMenu.btn;closeMenu();b.focus();e.preventDefault()}else if(stack.length){var top=stack[stack.length-1].el;TC.close(top);e.preventDefault()}else{var ap=$('.app[data-drawer=open]');if(ap)ap.dataset.drawer=''}return}
 if(openMenu&&(e.key==='ArrowDown'||e.key==='ArrowUp')){var its=$$('.menu-item',openMenu.m),i=its.indexOf(D.activeElement);i=(i+(e.key==='ArrowDown'?1:-1)+its.length)%its.length;its[i].focus();e.preventDefault();return}
 var tb=e.target.closest&&e.target.closest('.tabs');if(tb&&(e.key==='ArrowRight'||e.key==='ArrowLeft')){var bs=$$('button',tb),j=bs.indexOf(e.target);j=(j+(e.key==='ArrowRight'?1:-1)+bs.length)%bs.length;bs[j].focus();bs[j].click();e.preventDefault();return}
 if(e.key==='Tab'&&stack.length){var el=stack[stack.length-1].el,fs=$$('button,input,select,textarea,a[href],[tabindex="0"]',el).filter(function(x){return x.offsetParent!==null&&!x.disabled});if(!fs.length)return;
  if(e.shiftKey&&D.activeElement===fs[0]){fs[fs.length-1].focus();e.preventDefault()}else if(!e.shiftKey&&D.activeElement===fs[fs.length-1]){fs[0].focus();e.preventDefault()}else if(!el.contains(D.activeElement)){fs[0].focus();e.preventDefault()}}});

TC.icons=function(r){$$('i[data-ic]',r).forEach(function(i){i.outerHTML=TC.ic(i.dataset.ic,i.className)})};
TC.init=function(){TC.icons();sharedMenus();var h=location.hash.slice(1);if(h)state.screen=h;drawMockbar();showScreen();TC.drawShells();apply();D.dispatchEvent(new CustomEvent('tc:ready'))};
if(D.body)D.body.setAttribute('data-theme',TC.resolveTheme());
if(D.readyState==='loading')D.addEventListener('DOMContentLoaded',TC.init);else setTimeout(TC.init,0);
})();
