import { PDF_LIB, PDF_WORKER } from './pdfjs.gen'

const safe = (s: string) => JSON.stringify(s).replace(/</g, '\\u003c')

let libs: string | null = null
const scripts = () => (libs ??= `const LIB=${safe(PDF_LIB)};const WORKER=${safe(PDF_WORKER)};`)

export type PdfEvent = { type: 'ready'; pages: number } | { type: 'page'; n: number } | { type: 'error'; message: string }

export function pdfPage(data: string, bg: string, paper: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,minimum-scale=1,maximum-scale=5,user-scalable=yes">
<style>
html,body{margin:0;background:${bg};-webkit-tap-highlight-color:transparent;overscroll-behavior:contain}
#pages{padding:12px 12px 48px;display:flex;flex-direction:column;align-items:center;gap:14px}
.pg{background:${paper};border-radius:8px;box-shadow:0 1px 2px rgba(0,0,0,.08),0 0 0 .5px rgba(0,0,0,.08);position:relative;overflow:hidden;opacity:0;transform:translateY(8px);transition:opacity .28s ease,transform .32s cubic-bezier(.2,.8,.2,1)}
.pg.in{opacity:1;transform:none}
.pg canvas{position:absolute;inset:0;width:100%;height:100%;opacity:0;transition:opacity .22s ease}
.pg canvas.on{opacity:1}
.pg .sk{position:absolute;inset:0;background:linear-gradient(100deg,rgba(0,0,0,.03) 20%,rgba(0,0,0,.07) 50%,rgba(0,0,0,.03) 80%);background-size:220% 100%;animation:sh 1.3s linear infinite}
@keyframes sh{from{background-position:120% 0}to{background-position:-120% 0}}
</style></head><body><div id="pages"></div><script>
${scripts()}const DATA=${safe(data)};
const send=m=>{const s=JSON.stringify(m);if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage(s);else if(window.parent)window.parent.postMessage({pdfview:m},'*')};
(async()=>{try{
const pdfjs=await import(URL.createObjectURL(new Blob([LIB],{type:'text/javascript'})));
pdfjs.GlobalWorkerOptions.workerSrc=URL.createObjectURL(new Blob([WORKER],{type:'text/javascript'}));
const bin=atob(DATA);const bytes=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
const doc=await pdfjs.getDocument({data:bytes,isEvalSupported:false}).promise;
send({type:'ready',pages:doc.numPages});
const box=document.getElementById('pages');const W=Math.min(box.clientWidth-24,880);
const dpr=Math.min((window.devicePixelRatio||1)*1.5,3.5);
const slots=[];
for(let i=1;i<=doc.numPages;i++){const page=await doc.getPage(i);const vp=page.getViewport({scale:1});const scale=W/vp.width;
const el=document.createElement('div');el.className='pg';el.style.width=W+'px';el.style.height=Math.round(vp.height*scale)+'px';
const sk=document.createElement('div');sk.className='sk';el.appendChild(sk);box.appendChild(el);
setTimeout(()=>el.classList.add('in'),Math.min(i-1,4)*60);slots.push({page,el,sk,scale,state:0});}
const draw=async s=>{if(s.state)return;s.state=1;const v=s.page.getViewport({scale:s.scale*dpr});const c=document.createElement('canvas');
c.width=Math.floor(v.width);c.height=Math.floor(v.height);s.el.appendChild(c);
await s.page.render({canvasContext:c.getContext('2d'),viewport:v}).promise;c.classList.add('on');setTimeout(()=>s.sk.remove(),240);};
const io=new IntersectionObserver(es=>{for(const e of es)if(e.isIntersecting){const s=slots.find(x=>x.el===e.target);if(s)draw(s)}},{rootMargin:'800px 0px'});
slots.forEach(s=>io.observe(s.el));
let last=1;const where=()=>{const mid=window.scrollY+window.innerHeight/3;let n=1;slots.forEach((s,i)=>{if(s.el.offsetTop<=mid)n=i+1});if(n!==last){last=n;send({type:'page',n})}};
window.addEventListener('scroll',where,{passive:true});
}catch(e){send({type:'error',message:String((e&&e.message)||e)})}})();
</script></body></html>`
}
