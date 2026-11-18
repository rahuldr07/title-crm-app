/* Title CRM · direction A · datatable.js — the DataTable in vanilla JS for mockups. Keeps every behaviour of
   web/src/shared/ui/DataTable.tsx. Use: var t=TC.table(el,options) (options in README.md). Needs base.js. */
(function(){
var TC=window.TC,esc=TC.esc,ic=TC.ic,$=TC.$,$$=TC.$$,PREF='tc-dt-prefs';
var prefs={size:25,density:null};try{var p=JSON.parse(localStorage.getItem(PREF)||'{}');if(p.size)prefs.size=p.size;if(p.density)prefs.density=p.density}catch(e){}
function savePrefs(){try{localStorage.setItem(PREF,JSON.stringify(prefs))}catch(e){}}
function cell(c){return c==null?{v:''}:typeof c==='object'?c:{v:c}}
function text(c){c=cell(c);return [c.v,c.s].filter(function(x){return x!=null&&x!==''}).join(' ')}
function sortVal(c){c=cell(c);if(c.sort!==undefined)return c.sort;if(typeof c.v==='number')return c.v;var s=String(c.v==null?'':c.v);return s===''?undefined:s.toLowerCase()}
function body(c,main){c=cell(c);var v=c.raw!=null?c.raw:c.pill?TC.pill(c.pill,c.v):'<span class="'+[main?'dt-main':'',c.mono?'mono':'',c.bad&&!c.s?'dt-bad':''].join(' ').trim()+'">'+esc(c.v)+'</span>';
 return v+(c.s?'<span class="dt-sub'+(c.bad?' dt-bad':'')+'">'+esc(c.s)+'</span>':'')}
function pages(i,n,max){max=max||7;if(n<=max)return range(0,n);var out=[0],lo=Math.max(1,i-1),hi=Math.min(n-2,i+1);if(i<3){lo=1;hi=3}if(i>n-4){lo=n-4;hi=n-2}
 if(lo>1)out.push('gap');out=out.concat(range(lo,hi+1));if(hi<n-2)out.push('gap');out.push(n-1);return out}
function range(a,b){var o=[];for(var i=a;i<b;i++)o.push(i);return o}
function cap(s){return s.charAt(0).toUpperCase()+s.slice(1)}
function one(noun){return noun==='people'?'person':noun.replace(/ies$/,'y').replace(/s$/,'')}

TC.table=function(el,o){
 var cols=o.cols,noun=o.noun||'rows',home=o.homeView||'all';
 var s={view:home,q:'',filters:{},sort:null,page:0,hidden:{},widths:{},picked:{},anchor:null,cursor:null,shown:o.below?o.below.first:0,loading:!!o.loading};
 cols.forEach(function(c,i){if(c.hide)s.hidden[i]=true});
 var feat={select:o.select!==false,menu:o.menu!==false,resize:o.resize!==false,keys:o.keys!==false,sizes:o.paged!==false};
 var phone=function(){var f=el.closest('[data-device]');return !!f&&f.dataset.device==='phone'};
 el.classList.add('dt');if(o.fill)el.classList.add('fill');if(o.frame===false)el.classList.add('bare');
 el.innerHTML='<div class="dt-bar"></div><div class="chips strip dt-strip" data-views></div><div class="dt-summary" aria-live="polite"></div><div class="dt-grid"></div><nav class="dt-foot" aria-label="Pages of '+esc(noun)+'"></nav><span class="sr" aria-live="polite" data-say></span>';
 var bar=$('.dt-bar',el),strip=$('.dt-strip',el),sum=$('.dt-summary',el),grid=$('.dt-grid',el),foot=$('.dt-foot',el),say=$('[data-say]',el);
 if(o.fill){grid.style.cssText='flex:1;min-height:0;display:flex;flex-direction:column'}
 function density(){return prefs.density||o.density||(document.documentElement.dataset.density==='compact'?'compact':'comfortable')}
 function facetVal(f,r){return typeof f.get==='function'?f.get(r):text(r.c[f.col])}
 function setCount(){var n=0;for(var k in s.filters)n+=s.filters[k].length;return n}
 function inView(){return o.rows.filter(function(r){if(s.view!=='all'&&!(Array.isArray(r.k)?r.k.indexOf(s.view)>=0:r.k===s.view))return false;
   for(var k in s.filters){var f=(o.facets||[]).filter(function(x){return x.key===k})[0];if(f&&s.filters[k].length&&s.filters[k].indexOf(facetVal(f,r))<0)return false}return true})}
 function matched(){var q=s.q.trim().toLowerCase(),rows=inView();if(q)rows=rows.filter(function(r){return (r.search||r.c.map(text).join(' ')).toLowerCase().indexOf(q)>=0});
  if(s.sort){var i=s.sort.i,d=s.sort.dir==='desc'?-1:1;rows=rows.slice().sort(function(a,b){var x=sortVal(a.c[i]),y=sortVal(b.c[i]);if(x===undefined)return 1;if(y===undefined)return -1;return (x<y?-1:x>y?1:0)*d})}return rows}
 function size(){return o.paged===false?1e9:prefs.size}
 function filtered(){return !!s.q.trim()||s.view!==home||setCount()>0}
 function clear(){s.q='';s.view=home;s.filters={};s.page=0;var i=$('.dt-search input',bar);if(i)i.value='';draw()}
 function shownCols(){return cols.map(function(c,i){return i}).filter(function(i){return !s.hidden[i]&&!(phone()&&cols[i].hideBelow)})}
 function picked(){return Object.keys(s.picked)}

 function drawBar(){
  if(!(o.search||(o.views||[]).length||(o.facets||[]).length)){bar.hidden=true;strip.hidden=true;return}
  var views=o.views||[],out=views.length>5?views.slice(0,4):views,rest=views.slice(out.length);
  var chips=out.map(function(v){return '<button type="button" class="chip" data-view="'+v.key+'" aria-pressed="'+(v.key===s.view)+'">'+esc(v.label)+(v.count!=null?' <b>'+v.count+'</b>':'')+'</button>'}).join('')+
   (rest.length?'<button type="button" class="chip" data-moreviews aria-pressed="'+rest.some(function(v){return v.key===s.view})+'">'+esc((rest.filter(function(v){return v.key===s.view})[0]||{label:'More'}).label)+ic('chev')+'</button>':'');
  var n=setCount();
  bar.innerHTML=(views.length?'<div class="chips" role="group" aria-label="Quick views">'+chips+'</div>':'')+'<div class="dt-find">'+(o.search?'<div class="control dt-search">'+ic('search')+'<input class="input" type="search" aria-label="'+esc(o.search)+'" placeholder="'+esc(o.search)+'" value="'+esc(s.q)+'"><button type="button" class="iconbtn clear" aria-label="Clear search" data-clearq'+(s.q?'':' hidden')+'>'+ic('x')+'</button></div>':'')+
   ((o.facets||[]).length?'<button type="button" class="chip add" data-filter>'+ic(phone()?'filter':'plus')+(phone()?'Filters':'Filter')+(n?' <b>'+n+'</b>':'')+'</button>':'')+
   (phone()?(o.more||feat.menu?'<button type="button" class="iconbtn" data-more aria-label="More for '+esc(noun)+'">'+ic('more')+'</button>':''):'<button type="button" class="iconbtn" data-view-menu aria-label="View: density and columns" data-tip="View" data-tip-side="left">'+ic('view')+'</button>'+
   ((o.more||[]).length?'<button type="button" class="iconbtn" data-more aria-label="More for '+esc(noun)+'" data-tip="More" data-tip-side="left">'+ic('more')+'</button>':''))+'</div>';
  strip.innerHTML=chips;strip.hidden=!views.length}
 function drawSummary(){
  var m=matched().length,all=o.total!=null&&!filtered()?o.total:o.rows.length,parts=[];
  var chips='';for(var k in s.filters){var f=o.facets.filter(function(x){return x.key===k})[0];s.filters[k].forEach(function(v){chips+='<span class="chip set small">'+esc(f.label)+': '+esc(v)+'<button type="button" class="x" data-unset="'+esc(k)+'" data-v="'+esc(v)+'" aria-label="Remove filter '+esc(f.label)+' '+esc(v)+'">'+ic('x')+'</button></span>'})}
  var line=filtered()?'Showing <b>'+m+'</b> of <b>'+all+'</b> '+esc(noun)+(s.q.trim()?' matching “'+esc(s.q.trim())+'”':''):'<b>'+all+'</b> '+esc(all===1?one(noun):noun);
  sum.innerHTML='<span>'+line+'</span>'+chips+(filtered()?'<button type="button" class="btn text small" data-clear>Clear all</button>':'')}
 function headCell(i,n){var c=cols[i],dir=s.sort&&s.sort.i===i?s.sort.dir:null,can=c.sort!==false&&!c.pin&&o.rows.some(function(r){return sortVal(r.c[i])!==undefined}),w=s.widths[i];
  var canHide=i>0&&!c.pin&&c.l,hasMenu=feat.menu&&c.l&&(can||feat.resize||canHide);
  return '<th scope="col" data-col="'+i+'" class="'+[c.num?'dt-num':'',c.pin?'dt-pin':''].join(' ').trim()+'"'+(can?' aria-sort="'+(dir==='asc'?'ascending':dir==='desc'?'descending':'none')+'"':'')+' style="'+(w?'width:'+w+'px;min-width:'+w+'px':(c.w?'min-width:'+c.w+'px':''))+'"><span class="dt-th">'+
   (can?'<button type="button" class="dt-sort" data-sort="'+i+'">'+(c.num?ic(dir==='desc'?'down':dir==='asc'?'up':'sortable'):'')+esc(c.l)+(c.num?'':ic(dir==='desc'?'down':dir==='asc'?'up':'sortable'))+'</button>':(c.l?esc(c.l):'<span class="sr">Actions</span>'))+
   (hasMenu?'<button type="button" class="dt-hmenu" data-hmenu="'+i+'" aria-label="'+esc(c.l)+' column menu" aria-expanded="false">'+ic('more')+'</button>':'')+'</span>'+
   (feat.resize&&c.l&&!c.pin?'<div class="dt-grip" role="separator" aria-orientation="vertical" tabindex="0" aria-label="Resize '+esc(c.l)+'" aria-valuemin="80" aria-valuemax="640" aria-valuenow="'+(w||c.w||160)+'" data-grip="'+i+'"></div>':'')+'</th>'}
 function drawGrid(){
  var rows=matched(),sz=size(),count=Math.max(1,Math.ceil(rows.length/sz));if(s.page>=count)s.page=count-1;
  var pageRows=o.below?rows.slice(0,s.shown):rows.slice(s.page*sz,(s.page+1)*sz),sc=shownCols(),lead=(feat.select?1:0)+(o.numbered?1:0),span=sc.length+lead;
  s.pageRows=pageRows;s.rows=rows;
  var emptyHtml='<div class="empty">'+'<span class="ring">'+ic(filtered()?'search':'orders')+'</span><h3>'+(filtered()?'Nothing matches':esc(o.emptyTitle||'Nothing here yet'))+'</h3><p>'+esc(filtered()?'No '+noun+' match the filters you set. Clear them to see all '+o.rows.length+'.':o.emptyText||'')+'</p>'+(filtered()?'<button type="button" class="btn" data-clear>Clear filters</button>':(o.emptyAction||''))+'</div>';
  if(phone()&&o.mobile==='cards'){
   var lay=cardLayout(sc);
   grid.innerHTML=s.loading?'<div class="dt-cards">'+range(0,4).map(function(){return '<div class="dt-card"><span class="skel" style="width:60%"></span><span class="skel" style="width:40%;grid-column:1/-1"></span></div>'}).join('')+'</div>':
    pageRows.length?'<ul class="dt-cards" aria-label="'+esc(noun)+'">'+pageRows.map(function(r){return '<li class="dt-card" data-row="'+esc(r.id)+'">'+(o.onOpen?'<button type="button" class="dt-card-open" aria-label="Open '+esc(r.label||text(r.c[lay.primary]))+'"></button>':'')+
     '<div class="dt-card-title">'+body(r.c[lay.primary],true)+'</div>'+(lay.actions>=0?'<div class="dt-card-acts">'+body(r.c[lay.actions])+'</div>':'<span></span>')+
     '<dl>'+lay.secondary.map(function(i){return '<dt>'+esc(cols[i].l)+'</dt><dd>'+body(r.c[i])+'</dd>'}).join('')+'</dl></li>'}).join('')+'</ul>':emptyHtml;return}
  var fixed=Object.keys(s.widths).length>0;
  var head='<tr>'+(feat.select?'<th scope="col" class="dt-tick"><label class="check bare"><input type="checkbox" data-all aria-label="Select all '+rows.length+' '+esc(noun)+'"></label></th>':'')+(o.numbered?'<th scope="col" class="dt-n">#</th>':'')+sc.map(headCell).join('')+'</tr>';
  var bodyHtml=s.loading?range(0,6).map(function(){return '<tr>'+range(0,lead).map(function(){return '<td></td>'}).join('')+sc.map(function(i,n){return '<td><span class="skel" style="width:'+(n?45:65)+'%"></span></td>'}).join('')+'</tr>'}).join(''):
   pageRows.length?pageRows.map(function(r,ri){return '<tr data-row="'+esc(r.id)+'" class="'+[o.onOpen?'is-click':'',ri===s.cursor?'is-focus':''].join(' ').trim()+'"'+(feat.select?' aria-selected="'+!!s.picked[r.id]+'"':'')+'>'+
    (feat.select?'<td class="dt-tick"><label class="check bare"><input type="checkbox" data-tick="'+esc(r.id)+'"'+(s.picked[r.id]?' checked':'')+' aria-label="Select '+esc(r.label||text(r.c[0]))+'"></label></td>':'')+
    (o.numbered?'<td class="dt-n">'+(s.page*sz+ri+1)+'</td>':'')+sc.map(function(i,n){var c=cols[i];return '<td class="'+[c.num?'dt-num':'',c.pin?'dt-pin':'',c.nowrap?'dt-nw':''].join(' ').trim()+'">'+body(r.c[i],n===0)+'</td>'}).join('')+'</tr>'}).join(''):
   '<tr><td colspan="'+span+'" style="height:auto">'+emptyHtml+'</td></tr>';
  var tfoot=o.footer&&pageRows.length&&!s.loading?'<tfoot><tr>'+range(0,lead).map(function(){return '<td></td>'}).join('')+sc.map(function(i){var c=cols[i];return '<td class="'+[c.num?'dt-num':'',c.pin?'dt-pin':''].join(' ').trim()+'">'+(o.footer[i]||'')+'</td>'}).join('')+'</tr></tfoot>':'';
  var left=o.below?rows.length-pageRows.length:0;
  var below=left>0&&!s.loading?'<tbody class="dt-below"><tr><td colspan="'+span+'"><button type="button" class="col-more" style="width:100%" data-showmore>Show '+Math.min(left,o.below.step)+' more · '+left+' left</button></td></tr></tbody>':'';
  var tw=fixed?sc.reduce(function(a,i){return a+(s.widths[i]||cols[i].w||160)},lead*48):0;
  grid.innerHTML='<div class="dt-wrap"><div class="dt-box" tabindex="0" role="region" aria-label="'+esc(cap(noun))+(feat.keys?'. Arrow keys move'+(feat.select?', Space selects':'')+(o.onOpen?', Enter opens':'')+'.':'')+'">'+
   '<table class="dt-table" aria-label="'+esc(noun)+'"'+(s.loading?' aria-busy="true"':'')+' style="'+(fixed?'table-layout:fixed;width:'+tw+'px;min-width:100%':'min-width:'+(phone()?'100%':(o.min||860)+'px'))+'"><thead>'+head+'</thead><tbody>'+bodyHtml+'</tbody>'+tfoot+below+'</table></div>'+
   '<span class="dt-edge"><button type="button" tabindex="-1" data-edge>More columns →</button></span></div>';
  if(o.fill){var w=$('.dt-wrap',grid);w.style.flex='1'}
  var all=$('[data-all]',grid);if(all){var np=picked().length;all.checked=np>0&&np===rows.length;all.indeterminate=np>0&&np<rows.length}
  var box=$('.dt-box',grid);box.addEventListener('scroll',edge);edge()}
 function edge(){var box=$('.dt-box',grid),w=$('.dt-wrap',grid);if(!box)return;if(box.scrollWidth-box.clientWidth-box.scrollLeft>8)w.setAttribute('data-edge','');else w.removeAttribute('data-edge')}
 function cardLayout(sc){var actions=-1,free=[];sc.forEach(function(i){if(cols[i].pin)actions=i;else if(cols[i].card!=='hide')free.push(i)});
  var named=free.filter(function(i){return cols[i].card==='primary'})[0],primary=named!=null?named:free[0],chosen=free.filter(function(i){return i!==primary&&cols[i].card==='secondary'});
  return {primary:primary,secondary:chosen.length?chosen:free.filter(function(i){return i!==primary}).slice(0,3),actions:actions}}
 function drawFoot(){
  var rows=s.rows||matched(),sz=size(),count=Math.ceil(rows.length/sz),np=picked().length,total=rows.length;
  if(!total||s.loading){foot.innerHTML='';return}
  var from=o.below?1:s.page*sz+1,to=o.below?Math.min(s.shown,total):Math.min(total,(s.page+1)*sz);
  var list=pages(s.page,count,phone()?5:7);
  foot.innerHTML='<p>'+esc(cap(noun))+' <b>'+from+'–'+to+'</b> of <b>'+total+'</b>'+(np?' · <b>'+np+'</b> selected':'')+'</p>'+
   (feat.sizes&&!o.below&&o.rows.length>25?'<span class="dt-size"><span>Rows per page</span><span class="control select"><select class="input" aria-label="Rows per page" data-size>'+[25,50,100].map(function(n){return '<option'+(n===prefs.size?' selected':'')+'>'+n+'</option>'}).join('')+'</select></span></span>':'')+
   (count>1&&!o.below?'<div class="dt-pages"><button type="button" aria-label="Previous page" data-page="'+(s.page-1)+'" aria-disabled="'+(s.page===0)+'">'+ic('chev-left')+'</button>'+list.map(function(n){return n==='gap'?'<span aria-hidden="true">…</span>':'<button type="button" aria-label="Page '+(n+1)+'" data-page="'+n+'"'+(n===s.page?' aria-current="page"':'')+'>'+(n+1)+'</button>'}).join('')+'<button type="button" aria-label="Next page" data-page="'+(s.page+1)+'" aria-disabled="'+(s.page>=count-1)+'">'+ic('chev-right')+'</button></div>':'')}
 function drawBulk(){var old=$('.dt-bulk',el);if(old)old.remove();var n=picked().length;if(!n)return;var b=document.createElement('div');b.className='dt-bulk';b.setAttribute('role','region');b.setAttribute('aria-label','Selected '+noun);
  b.innerHTML='<span><b>'+n+'</b> selected</span><button type="button" class="btn text" data-copy>'+ic('copy')+'Copy</button>'+(o.bulk||[]).map(function(a,i){return '<button type="button" class="btn text" data-bulk="'+i+'">'+(a.icon?ic(a.icon):'')+esc(a.label)+'</button>'}).join('')+'<button type="button" class="iconbtn" style="color:inherit" data-unpick aria-label="Clear selection">'+ic('x')+'</button>';el.appendChild(b)}
 function draw(keepBar){if(!keepBar)drawBar();drawSummary();drawGrid();drawFoot();drawBulk();el.setAttribute('data-density',density())}
 function redrawRows(){drawGrid();drawFoot();drawBulk()}

 function pick(ids,to){ids.forEach(function(id){if(to)s.picked[id]=1;else delete s.picked[id]})}
 function tick(id,rangeTo){var ids=s.pageRows.map(function(r){return r.id});
  if(rangeTo&&s.anchor&&ids.indexOf(s.anchor)>=0){var a=ids.indexOf(s.anchor),b=ids.indexOf(id);pick(ids.slice(Math.min(a,b),Math.max(a,b)+1),true)}else pick([id],!s.picked[id]);s.anchor=id;redrawRows()}
 function copy(){var sc=shownCols().filter(function(i){return !cols[i].pin}),rows=(s.rows||[]).filter(function(r){return s.picked[r.id]});
  var tsv=[sc.map(function(i){return cols[i].l}).join('\t')].concat(rows.map(function(r){return sc.map(function(i){return text(r.c[i])}).join('\t')})).join('\n');
  var done=function(){TC.toast({text:'Copied '+rows.length+' '+(rows.length===1?one(noun):noun)+'. Paste into a sheet or a mail.',from:el})},fail=function(){TC.toast({text:'Could not copy. Your browser blocked the clipboard.',icon:'alert',from:el})};
  try{navigator.clipboard.writeText(tsv).then(done,fail)}catch(e){fail()}}
 function fit(i){var n=shownCols().indexOf(i)+(feat.select?1:0)+(o.numbered?1:0)+1,max=0;$$('.dt-table tr > :nth-child('+n+')',grid).forEach(function(td){var r=document.createRange();r.selectNodeContents(td);max=Math.max(max,r.getBoundingClientRect().width)});return Math.max(80,Math.min(640,Math.ceil(max)+40))}
 function freeze(){if(Object.keys(s.widths).length)return;$$('.dt-table thead th[data-col]',grid).forEach(function(th){s.widths[th.dataset.col]=Math.round(th.getBoundingClientRect().width)})}
 function setWidth(i,px){if(px==null){delete s.widths[i]}else{freeze();s.widths[i]=Math.max(80,Math.min(640,Math.round(px)))}redrawRows()}
 function move(to,extend){var n=Math.max(0,Math.min(s.pageRows.length-1,to)),r=s.pageRows[n];if(!r)return;s.cursor=n;
  if(extend&&feat.select){var ids=s.pageRows.map(function(x){return x.id}),a=ids.indexOf(s.anchor||r.id);pick(ids.slice(Math.min(a,n),Math.max(a,n)+1),true);if(!s.anchor)s.anchor=r.id}
  var box=$('.dt-box',grid),sl=box.scrollLeft;redrawRows();box=$('.dt-box',grid);box.scrollLeft=sl;box.focus({preventScroll:true});var tr=$$('tbody tr',box)[n];if(tr&&tr.scrollIntoView)tr.scrollIntoView({block:'nearest'});
  say.textContent='Row '+(n+1)+' of '+s.pageRows.length+': '+(r.label||text(r.c[0]))}
 function filterItems(){var items=[];(o.facets||[]).forEach(function(f){items.push({heading:f.label});
   var opts=f.options||o.rows.map(function(r){return facetVal(f,r)}).filter(function(v,i,a){return v&&a.indexOf(v)===i}).sort();
   opts.forEach(function(v){items.push({label:v,keep:true,checked:(s.filters[f.key]||[]).indexOf(v)>=0,meta:String(o.rows.filter(function(r){return facetVal(f,r)===v}).length),onClick:function(on){var a=s.filters[f.key]||(s.filters[f.key]=[]);if(on)a.push(v);else a.splice(a.indexOf(v),1);if(!a.length)delete s.filters[f.key];s.page=0;drawSummary();redrawRows();
     var fb=$('[data-filter]',bar),n=setCount();if(fb){var b=$('b',fb);if(b)b.remove();if(n)fb.insertAdjacentHTML('beforeend',' <b>'+n+'</b>')}}})})});
  if(setCount())items.push({sep:1},{label:'Clear all filters',icon:'x',onClick:clear});return items}
 function viewItems(){var d=density(),items=[{heading:'Row height'},{label:'Comfortable',radio:'d',keep:true,checked:d==='comfortable',onClick:function(){prefs.density='comfortable';savePrefs();el.setAttribute('data-density','comfortable')}},{label:'Compact',radio:'d',keep:true,checked:d==='compact',onClick:function(){prefs.density='compact';savePrefs();el.setAttribute('data-density','compact')}},{heading:'Columns'}];
  cols.forEach(function(c,i){if(i>0&&!c.pin&&c.l)items.push({label:c.l,keep:true,checked:!s.hidden[i],onClick:function(on){if(on)delete s.hidden[i];else s.hidden[i]=true;s.widths={};redrawRows()}})});
  items.push({sep:1},{label:'Reset columns and widths',icon:'undo',onClick:function(){s.hidden={};cols.forEach(function(c,i){if(c.hide)s.hidden[i]=true});s.widths={};redrawRows()}});return items}

 el.addEventListener('input',function(e){if(e.target.matches('.dt-search input')){s.q=e.target.value;s.page=0;s.cursor=null;$('[data-clearq]',bar).hidden=!s.q;draw(true)}});
 el.addEventListener('change',function(e){var t=e.target;
  if(t.matches('[data-size]')){prefs.size=+t.value;savePrefs();s.page=0;redrawRows();return}
  if(t.matches('[data-all]')){var rows=s.rows||[];if(picked().length===rows.length)s.picked={};else pick(rows.map(function(r){return r.id}),true);redrawRows();return}});
 el.addEventListener('click',function(e){var t=e.target,b;
  if(b=t.closest('[data-tick]')){tick(b.dataset.tick,e.shiftKey);e.stopPropagation();return}
  if(t.closest('.dt-tick'))return;
  if(b=t.closest('[data-view]')){s.view=b.dataset.view;s.page=0;s.cursor=null;draw();return}
  if(b=t.closest('[data-moreviews]')){TC.menu(b,(o.views||[]).slice(4).map(function(v){return {label:v.label,meta:v.count!=null?String(v.count):'',checked:v.key===s.view,radio:'v',onClick:function(){s.view=v.key;s.page=0;draw()}}}));return}
  if(b=t.closest('[data-clearq]')){s.q='';var i=$('.dt-search input',bar);i.value='';i.focus();b.hidden=true;draw(true);return}
  if(b=t.closest('[data-clear]')){clear();return}
  if(b=t.closest('[data-unset]')){var a=s.filters[b.dataset.unset];a.splice(a.indexOf(b.dataset.v),1);if(!a.length)delete s.filters[b.dataset.unset];draw();return}
  if(b=t.closest('[data-filter]')){TC.menu(b,filterItems());return}
  if(b=t.closest('[data-view-menu]')){TC.menu(b,viewItems());return}
  if(b=t.closest('[data-more]')){TC.menu(b,(o.more||[]).map(function(m){return {label:m.label,icon:m.icon,onClick:m.onClick||function(){TC.toast({text:m.label+' started',from:el})}}}).concat(phone()?[{sep:1}].concat(viewItems().slice(0,3)):[]));return}
  if(b=t.closest('[data-sort]')){var i2=+b.dataset.sort;s.sort=!s.sort||s.sort.i!==i2?{i:i2,dir:'asc'}:s.sort.dir==='asc'?{i:i2,dir:'desc'}:null;s.page=0;redrawRows();var nb=$('[data-sort="'+i2+'"]',grid);if(nb)nb.focus();return}
  if(b=t.closest('[data-hmenu]')){var c=+b.dataset.hmenu,col=cols[c],items=[];
   if(col.sort!==false)items.push({label:'Sort ascending',icon:'up',onClick:function(){s.sort={i:c,dir:'asc'};redrawRows()}},{label:'Sort descending',icon:'down',onClick:function(){s.sort={i:c,dir:'desc'};redrawRows()}});
   if(feat.resize)items.push({label:'Fit width',icon:'swap',onClick:function(){setWidth(c,fit(c))}});
   if(c>0)items.push({label:'Hide column',icon:'x',onClick:function(){s.hidden[c]=true;s.widths={};redrawRows();TC.toast({text:'“'+col.l+'” is hidden. Bring it back from the View menu.',from:el,undo:function(){delete s.hidden[c];redrawRows()}})}});
   if(feat.resize)items.push({sep:1},{label:'Reset widths',icon:'undo',onClick:function(){s.widths={};redrawRows()}});TC.menu(b,items);return}
  if(b=t.closest('[data-page]')){if(b.getAttribute('aria-disabled')==='true')return;s.page=+b.dataset.page;s.cursor=null;redrawRows();var bx=$('.dt-box',grid);if(bx)bx.scrollTop=0;say.textContent=cap(noun)+' page '+(s.page+1);return}
  if(b=t.closest('[data-showmore]')){s.shown+=o.below.step;redrawRows();return}
  if(b=t.closest('[data-edge]')){var box=$('.dt-box',grid);box.scrollBy({left:box.clientWidth*.8,behavior:'smooth'});return}
  if(b=t.closest('[data-copy]')){copy();return}
  if(b=t.closest('[data-bulk]')){var act=o.bulk[+b.dataset.bulk];if(act.onClick)act.onClick(picked());return}
  if(b=t.closest('[data-unpick]')){s.picked={};redrawRows();return}
  if(t.closest('button,a,input,select,label,.dt-grip'))return;
  if((b=t.closest('[data-row]'))&&o.onOpen){var r=o.rows.filter(function(x){return x.id===b.dataset.row})[0];if(r)o.onOpen(r,b)}
  var co=t.closest('.dt-card-open');if(co&&o.onOpen){}});
 el.addEventListener('click',function(e){var co=e.target.closest('.dt-card-open');if(co&&o.onOpen){var id=co.closest('[data-row]').dataset.row;o.onOpen(o.rows.filter(function(x){return x.id===id})[0],co)}});
 el.addEventListener('keydown',function(e){var t=e.target;
  if(t.matches('.dt-grip')){var i=+t.dataset.grip,th=t.closest('th'),w=th.getBoundingClientRect().width,by=e.key==='ArrowRight'?16:e.key==='ArrowLeft'?-16:0;
   if(by){setWidth(i,w+by);var g=$('[data-grip="'+i+'"]',grid);if(g)g.focus();e.preventDefault()}else if(e.key==='Enter'||e.key==='Delete'){setWidth(i,null);e.preventDefault()}return}
  if(!t.matches('.dt-box')||!feat.keys)return;var at=s.cursor,r=at==null?null:s.pageRows[at];
  if(e.key==='ArrowDown')move(at==null?0:at+1,e.shiftKey);else if(e.key==='ArrowUp')move(at==null?0:at-1,e.shiftKey);else if(e.key==='Home')move(0,e.shiftKey);else if(e.key==='End')move(s.pageRows.length-1,e.shiftKey);
  else if(e.key===' '&&r&&feat.select){tick(r.id,false);$('.dt-box',grid).focus({preventScroll:true})}else if(e.key==='Enter'&&r&&o.onOpen)o.onOpen(r,$$('tbody tr',grid)[at]);else if(e.key==='Escape'&&picked().length){s.picked={};redrawRows();e.stopPropagation()}else return;e.preventDefault()});
 var drag=null;
 el.addEventListener('pointerdown',function(e){var g=e.target.closest('.dt-grip');if(!g)return;freeze();drag={i:+g.dataset.grip,x:e.clientX,w:g.closest('th').getBoundingClientRect().width,g:g};g.setPointerCapture(e.pointerId);g.classList.add('is-on');e.preventDefault()});
 el.addEventListener('pointermove',function(e){if(!drag)return;var w=Math.max(80,Math.min(640,Math.round(drag.w+e.clientX-drag.x)));s.widths[drag.i]=w;var th=drag.g.closest('th');th.style.width=th.style.minWidth=w+'px';
  var tb=$('.dt-table',grid),sc=shownCols(),lead=(feat.select?1:0)+(o.numbered?1:0);tb.style.tableLayout='fixed';tb.style.width=sc.reduce(function(a,i){return a+(s.widths[i]||cols[i].w||160)},lead*48)+'px';tb.style.minWidth='100%'});
 function up(){if(!drag)return;drag=null;redrawRows()}
 el.addEventListener('pointerup',up);el.addEventListener('pointercancel',up);
 el.addEventListener('dblclick',function(e){var g=e.target.closest('.dt-grip');if(g)setWidth(+g.dataset.grip,fit(+g.dataset.grip))});
 document.addEventListener('tc:change',function(e){if(e.detail.key==='device'||e.detail.key==='density'||e.detail.key==='text')draw()});
 if(window.ResizeObserver)new ResizeObserver(edge).observe(el);
 draw();
 return {state:s,draw:draw,clear:clear,setLoading:function(v){s.loading=v;draw()},setRows:function(rows){o.rows=rows;s.picked={};draw()},options:o}};
})();
