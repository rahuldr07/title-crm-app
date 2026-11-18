(function(root){
 var STAGES=['Search','Search QC','Typing','Typing QC','Ready to send','Sent'];
 var THEMES=[
  {id:'day',name:'Day',mode:'day'},{id:'paper',name:'Paper',mode:'day'},{id:'contrast',name:'High contrast',mode:'day'},
  {id:'night',name:'Night',mode:'night'},{id:'mocha',name:'Catppuccin Mocha',mode:'night'},{id:'lamplight',name:'Lamplight',mode:'night'},{id:'contrast-night',name:'High contrast night',mode:'night'}];
 function lin(c){c/=255;return c<=0.04045?c/12.92:Math.pow((c+0.055)/1.055,2.4)}
 function lum(h){return .2126*lin(parseInt(h.slice(1,3),16))+.7152*lin(parseInt(h.slice(3,5),16))+.0722*lin(parseInt(h.slice(5,7),16))}
 function ratio(a,b){var x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)}
 function pairs(){var P=[],S=['bg','surface','surface2'];
  S.forEach(function(s){P.push(['ink',s,4.5,'Main text'],['ink2',s,4.5,'Second text'],['accent-text',s,4.5,'Link and text button'],['control',s,3,'Control border'],['focus',s,3,'Focus ring'],['accent',s,3,'Primary button, switch, progress'])});
  P.push(['ink','surface3',4.5,'Main text on a pressed or disabled fill'],['ink2','surface3',4.5,'Second text on a pressed or disabled fill'],
   ['on-accent','accent',4.5,'Primary button label'],['ink','accent-soft',4.5,'Selected item, tonal button'],['ink2','accent-soft',4.5,'Second text on a selected row'],
   ['accent','accent-soft',3,'Tick on a selected chip'],['surface','danger-text',4.5,'Destructive button label'],['ink','tip',4.5,'Tooltip and toast text (reversed)']);
  ['danger','warning','success','info'].forEach(function(k){P.push([k+'-text',k+'-soft',4.5,k+' pill text'],[k,k+'-soft',3,k+' dot in pill'],[k,'surface',3,k+' dot on the sheet'],[k,'surface2',3,k+' dot on a card'],[k+'-text','surface',4.5,k+' text on the sheet'],[k+'-text','surface2',4.5,k+' text on a card'])});
  for(var i=1;i<=6;i++)P.push(['st'+i+'-text','st'+i+'-soft',4.5,STAGES[i-1]+' pill text'],['st'+i,'st'+i+'-soft',3,STAGES[i-1]+' dot in pill'],['st'+i,'surface',3,STAGES[i-1]+' dot on the sheet'],['st'+i,'surface2',3,STAGES[i-1]+' dot on a card']);
  return P}
 function audit(get){return pairs().map(function(p){var f=get(p[0]),b=get(p[1]);if(p[1]==='tip'){var t=f;f=get('surface');b=get('ink');t=0}var r=ratio(f,b);return {fg:p[0],bg:p[1],need:p[2],use:p[3],fgHex:f,bgHex:b,ratio:r,pass:r>=p[2],aaa:r>=(p[2]===3?4.5:7)}})}
 var api={STAGES:STAGES,THEMES:THEMES,ratio:ratio,pairs:pairs,audit:audit};
 if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.TCAudit=api;
})(typeof window!=='undefined'?window:globalThis);
