import fs from 'fs';import {createRequire} from 'module';
const A=createRequire(import.meta.url)('../audit.js');
const cr=A.ratio;
const enc=c=>c<=0.0031308?12.92*c:1.055*c**(1/2.4)-0.055;
function okl(L,C,h){const a=C*Math.cos(h*Math.PI/180),b=C*Math.sin(h*Math.PI/180);
 const l=(L+0.3963377774*a+0.2158037573*b)**3,m=(L-0.1055613458*a-0.0638541728*b)**3,s=(L-0.0894841775*a-1.2914855480*b)**3;
 return [4.0767416621*l-3.3077115913*m+0.2309699292*s,-1.2684380046*l+2.6097574011*m-0.3413193965*s,-0.0041960863*l-0.7034186147*m+1.7076147010*s]}
function oklch(L,C,h){let c=C,rgb;for(;;){rgb=okl(L,c,h);if(rgb.every(v=>v>=-0.0005&&v<=1.0005)||c<=0)break;c-=0.004}
 return '#'+rgb.map(v=>Math.round(Math.min(1,Math.max(0,enc(Math.min(1,Math.max(0,v)))))*255).toString(16).padStart(2,'0')).join('').toUpperCase()}
function tune(L,C,h,ok,dir){let x=oklch(L,C,h),i=0;while(!ok(x)&&i++<90){L+=dir*0.008;x=oklch(L,C,h)}return x}
const mix=(a,b,t)=>'#'+[1,3,5].map(i=>Math.round(parseInt(a.slice(i,i+2),16)*t+parseInt(b.slice(i,i+2),16)*(1-t)).toString(16).padStart(2,'0')).join('').toUpperCase();
function family(h,C,t){const night=t.mode==='night',S=[t.bg,t.surface,t.surface2];
 const soft=oklch(t.softL,C*(night?.38:.3),h);
 const text=tune(night?.86:.42,C*.85,h,x=>cr(x,soft)>=t.textMin&&S.every(s=>cr(x,s)>=t.textMin),night?1:-1);
 const solid=tune(night?.76:.58,C,h,x=>cr(x,soft)>=3.15&&S.every(s=>cr(x,s)>=3.15),night?1:-1);
 return [solid,soft,text]}
const HUE={danger:27,warning:68,success:152,info:238},ST=[255,300,195,350,80,148];
const T={
 day:{mode:'day',chroma:.15,softL:.945,textMin:4.7,
  bg:'#F3F6FB',surface:'#FFFFFF',surface2:'#EDF2FA',surface3:'#E1E8F3',line:'#DCE3EC',control:'#6F7682',ink:'#1B1C1F',ink2:'#454A53',
  accent:'#0B57D0',onAccent:'#FFFFFF',accentSoft:'#D3E3FD',accentText:'#0B57D0',focus:'#0B57D0',
  edge:'transparent',bw:'1px',deco:'none',scrim:'rgb(20 28 44 / .42)',
  float:'0 1px 2px rgb(20 40 80 / .14), 0 6px 20px rgb(20 40 80 / .14)',modal:'0 2px 6px rgb(20 40 80 / .14), 0 24px 64px rgb(20 40 80 / .24)'},
 paper:{mode:'day',chroma:.105,softL:.905,textMin:4.7,hue:{info:245,success:150,warning:62,danger:30},
  bg:'#EAE3D2',surface:'#F8F3E6',surface2:'#EFE8D7',surface3:'#E4DCC8',line:'#DCD3BD',control:'#75695A',ink:'#262019',ink2:'#4E4538',
  accent:'#234E86',onAccent:'#FBF7EC',accentSoft:'#D3DBE4',accentText:'#234E86',focus:'#234E86',
  edge:'transparent',bw:'1px',deco:'none',scrim:'rgb(46 36 20 / .40)',
  float:'0 1px 2px rgb(70 52 20 / .16), 0 6px 20px rgb(70 52 20 / .14)',modal:'0 2px 6px rgb(70 52 20 / .16), 0 24px 64px rgb(70 52 20 / .24)'},
 contrast:{mode:'day',chroma:.17,softL:.955,textMin:7.2,
  bg:'#FFFFFF',surface:'#FFFFFF',surface2:'#F1F1F1',surface3:'#E2E2E2',line:'#6B6B6B',control:'#000000',ink:'#000000',ink2:'#262626',
  accent:'#0A3BA8',onAccent:'#FFFFFF',accentSoft:'#D6E2FF',accentText:'#0A3BA8',focus:'#0A3BA8',
  edge:'#000000',bw:'2px',deco:'underline',scrim:'rgb(0 0 0 / .62)',
  float:'0 0 0 2px #000000',modal:'0 0 0 2px #000000, 0 24px 64px rgb(0 0 0 / .4)'},
 night:{mode:'night',chroma:.15,softL:.34,textMin:4.7,
  bg:'#1C1D1F',surface:'#26282B',surface2:'#303236',surface3:'#3A3D42',line:'#3E4146',control:'#8D9199',ink:'#E6E7EA',ink2:'#C1C5CC',
  accent:'#A8C7FA',onAccent:'#0A2D6B',accentSoft:'#2B4470',accentText:'#A8C7FA',focus:'#A8C7FA',
  edge:'transparent',bw:'1px',deco:'none',scrim:'rgb(0 0 0 / .56)',
  float:'0 1px 3px rgb(0 0 0 / .5), 0 8px 24px rgb(0 0 0 / .45)',modal:'0 2px 8px rgb(0 0 0 / .5), 0 28px 72px rgb(0 0 0 / .6)'},
 mocha:{mode:'night',textMin:4.7,
  bg:'#181825',surface:'#1E1E2E',surface2:'#313244',surface3:'#45475A',line:'#45475A',control:'#9399B2',ink:'#CDD6F4',ink2:'#BAC2DE',
  accent:'#CBA6F7',onAccent:'#11111B',accentText:'#CBA6F7',focus:'#B4BEFE',
  fixed:{danger:'#F38BA8',warning:'#F9E2AF',success:'#A6E3A1',info:'#74C7EC',st1:'#89B4FA',st2:'#B4BEFE',st3:'#94E2D5',st4:'#F5C2E7',st5:'#FAB387',st6:'#A6E3A1'},
  edge:'transparent',bw:'1px',deco:'none',scrim:'rgb(17 17 27 / .66)',
  float:'0 1px 3px rgb(17 17 27 / .6), 0 8px 24px rgb(17 17 27 / .55)',modal:'0 2px 8px rgb(17 17 27 / .6), 0 28px 72px rgb(17 17 27 / .7)'},
 lamplight:{mode:'night',chroma:.105,softL:.35,textMin:4.7,hue:{danger:28,warning:52,success:138,info:232},st:[250,312,188,355,95,150],
  bg:'#1A1713',surface:'#231F1A',surface2:'#2E2921',surface3:'#3A3329',line:'#40382D',control:'#978B78',ink:'#E6DCCA',ink2:'#C5B9A4',
  accent:'#E5C273',onAccent:'#2A1E05',accentSoft:'#4B3C1C',accentText:'#E9CB85',focus:'#E5C273',
  edge:'transparent',bw:'1px',deco:'none',scrim:'rgb(8 6 3 / .6)',
  float:'0 1px 3px rgb(8 6 3 / .55), 0 8px 24px rgb(8 6 3 / .5)',modal:'0 2px 8px rgb(8 6 3 / .55), 0 28px 72px rgb(8 6 3 / .65)'},
 'contrast-night':{mode:'night',chroma:.15,softL:.27,textMin:7.2,
  bg:'#000000',surface:'#000000',surface2:'#1A1A1A',surface3:'#2B2B2B',line:'#8C8C8C',control:'#FFFFFF',ink:'#FFFFFF',ink2:'#E4E4E4',
  accent:'#9CC2FF',onAccent:'#000000',accentSoft:'#12305E',accentText:'#9CC2FF',focus:'#FFE14D',
  edge:'#FFFFFF',bw:'2px',deco:'underline',scrim:'rgb(0 0 0 / .78)',
  float:'0 0 0 2px #FFFFFF',modal:'0 0 0 2px #FFFFFF'}};
const OUT={};
for(const [id,t] of Object.entries(T)){
 const o={bg:t.bg,surface:t.surface,surface2:t.surface2,surface3:t.surface3,line:t.line,control:t.control,ink:t.ink,ink2:t.ink2,accent:t.accent,'on-accent':t.onAccent,'accent-soft':t.accentSoft,'accent-text':t.accentText,focus:t.focus};
 if(t.fixed){o['accent-soft']=mix(t.accent,t.surface,.3);
  for(const [k,v] of Object.entries(t.fixed)){o[k]=v;o[k+'-soft']=mix(v,t.bg,.2);o[k+'-text']=v}}
 else{for(const k of Object.keys(HUE)){const f=family((t.hue||HUE)[k],t.chroma,t);o[k]=f[0];o[k+'-soft']=f[1];o[k+'-text']=f[2]}
  (t.st||ST).forEach((h,i)=>{const f=family(h,t.chroma*.95,t);o['st'+(i+1)]=f[0];o['st'+(i+1)+'-soft']=f[1];o['st'+(i+1)+'-text']=f[2]})}
 OUT[id]={colors:o,t}}
let bad=0;const sum={};
for(const [id,{colors}] of Object.entries(OUT)){const res=A.audit(k=>colors[k]);const f=res.filter(r=>!r.pass);bad+=f.length;
 f.forEach(r=>console.log('FAIL',id,r.use,r.fg,r.fgHex,r.bg,r.bgHex,r.ratio.toFixed(2),'<',r.need));
 sum[id]={pairs:res.length,fails:f.length,min:Math.min(...res.filter(r=>r.need===4.5).map(r=>r.ratio)).toFixed(2),min3:Math.min(...res.filter(r=>r.need===3).map(r=>r.ratio)).toFixed(2),aaa:res.filter(r=>r.need===4.5&&r.ratio>=7).length+'/'+res.filter(r=>r.need===4.5).length}}
console.log(JSON.stringify(sum,null,1));
const block=(id)=>{const {colors:c,t}=OUT[id];return Object.entries(c).map(([k,v])=>`--${k}:${v}`).join(';')+
 `;--sheet:var(--surface);--card:var(--surface2);--state:color-mix(in srgb,var(--ink) 8%,transparent);--state-strong:color-mix(in srgb,var(--ink) 14%,transparent);--edge:${t.edge};--bw:${t.bw};--link-deco:${t.deco};--scrim:${t.scrim};--shadow-float:${t.float};--shadow-modal:${t.modal};color-scheme:${t.mode==='night'?'dark':'light'}`};
const head=fs.readFileSync(new URL('./tokens-head.css',import.meta.url),'utf8');
let css=head+'\n/* ---- colour: Day is the default; the host page\'s dark setting falls back to Night ---- */\n';
css+=`:root,[data-theme="day"]{${block('day')}}\n@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){${block('night')}}}\n:root[data-theme="dark"],[data-theme="night"]{${block('night')}}\n:root[data-theme="light"]{${block('day')}}\n`;
for(const id of ['paper','contrast','mocha','lamplight','contrast-night'])css+=`[data-theme="${id}"]{${block(id)}}\n`;
css+=`body [data-theme="day"]{${block('day')}}\n`;
fs.writeFileSync(new URL('../tokens.css',import.meta.url),css);
fs.writeFileSync(new URL('./themes.json',import.meta.url),JSON.stringify(Object.fromEntries(Object.entries(OUT).map(([k,v])=>[k,v.colors])),null,1));
console.log(bad?bad+' FAILS':'ALL PASS');
