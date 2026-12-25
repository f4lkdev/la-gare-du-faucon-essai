// Relevés : repères de découpe, masques et nouveau PDF. Calculs seuls, sans page ni réseau.
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const flat=s=>[...s].map(c=>c.normalize('NFD')[0].toLowerCase()).map(c=>c==='’'?"'":c).join('');

// Regroupe les textes de la page en lignes. Le texte tourné (références dans la marge) est mis à part.
export function toLines(items,vp,transform){
  const list=[],turned=[];
  for(const it of items){
    if(!it.str.trim())continue;
    const m=transform(vp.transform,it.transform),h=Math.hypot(m[2],m[3])||8;
    const o={s:it.str,x:m[4],y:m[5],w:it.width,h};
    if(Math.abs(m[1])>.1*Math.hypot(m[0],m[1])||m[0]<0){
      const n=Math.hypot(m[0],m[1])||1,ex=m[4]+it.width*m[0]/n,ey=m[5]+it.width*m[1]/n;
      turned.push({x:Math.min(m[4],ex)-h,y:Math.min(m[5],ey)-h,w:Math.abs(ex-m[4])+2*h,h:Math.abs(ey-m[5])+2*h});
    }else list.push(o);
  }
  list.sort((a,b)=>a.y-b.y);
  const lines=[];
  for(const o of list){const l=lines[lines.length-1];
    if(l&&Math.abs(l.y-o.y)<.4*Math.min(l.h,o.h))l.it.push(o),l.h=Math.max(l.h,o.h);
    else lines.push({y:o.y,h:o.h,it:[o]})}
  for(const l of lines){l.it.sort((a,b)=>a.x-b.x);l.t='';let end=null;
    for(const o of l.it){
      if(end!==null){const g=o.x-end;l.t+=g>1.5*o.h?'   ':g>.12*o.h?' ':''}
      o.at=l.t.length;l.t+=o.s;end=o.x+o.w}
    l.f=flat(l.t);if(l.f.length!==l.t.length)l.f=l.t.toLowerCase()}
  return{lines,turned};
}

// Repères des relevés Société Générale : titres de colonnes en haut, totaux ou mentions légales en bas.
const COLS=/nature de l.?\s?operation/,OP=/^\s*\d\d\/\d\d\/\d{4}\s+\d\d\/\d\d\/\d{4}\b/,
  END=/totaux des mouvements|nouveau solde au/,START=/solde precedent/,
  FOOT=/suite\s*>|rcs paris|siege social|552 ?120 ?222|n° ?ademe|operation exoneree|mediateur|au capital de|^\s*ra\d{5,}/;

export function zones(lines,H){
  const ops=lines.filter(l=>OP.test(l.t));
  let a=lines.findIndex(l=>COLS.test(l.f));
  if(a<0)a=lines.findIndex(l=>START.test(l.f)||OP.test(l.t));
  if(!lines.length)return{top:.3,bottom:.92,keep:true,scan:true,ops};
  if(a<0)return{top:.3,bottom:.92,keep:false,none:true,ops};
  let z=a;lines.forEach((l,i)=>{if(i>a&&(OP.test(l.t)||END.test(l.f)||START.test(l.f)))z=i});
  if(!END.test(lines[z].f))
    while(z+1<lines.length&&!FOOT.test(lines[z+1].f)&&lines[z+1].y-lines[z].y<3.2*lines[z].h)z++;
  const next=lines[z+1],low=lines[z].y+lines[z].h*.6;
  return{top:clamp((lines[a].y-lines[a].h*1.35)/H,0,.95),
    bottom:clamp((next?Math.min(low,next.y-next.h):low)/H,.05,1),keep:true,ops};
}

// Masques : IBAN, RIB, cartes, numéros longs, BIC, adresses mail, téléphones, puis les mots choisis.
const SECRETS=[
  /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,3})?\b/g,
  /\b\d{5} ?\d{5} ?[A-Z0-9]{11} ?\d{2}\b/g,
  /\b(?:\d{4} ){2,}\d{1,4}\b/g,
  /[A-Z]*\d{9,}[A-Z0-9]*/g,
  /\bX+ ?\d{4}\b/g,
  /\bBIC ?:? ?[A-Z0-9]{8,11}\b/g,
  /[\w.+-]+@[\w-]+\.[\w.]+/g,
  /\b0\d(?:[ .]\d\d){4}\b/g];
function rects(l,from,to,W,H,part){
  const r=[];
  for(const o of l.it){const a=Math.max(from,o.at)-o.at,b=Math.min(to,o.at+o.s.length)-o.at;if(b<=a)continue;
    const p=o.h*.3,x=o.x+o.w*part(o.s,a)-(a?p:1),e=o.x+o.w*part(o.s,b)+(b<o.s.length?p:1);
    r.push({x:x/W,y:(o.y-o.h*1.02)/H,w:(e-x)/W,h:o.h*1.36/H})}
  return r;
}
export function autoBoxes(p,saisie,part){
  const words=saisie.split(/[,;]/).map(w=>flat(w.trim())).filter(w=>w.length>1),out=[];
  for(const l of p.lines){
    for(const re of SECRETS)for(const m of l.t.matchAll(re))out.push(...rects(l,m.index,m.index+m[0].length,p.W,p.H,part));
    for(const w of words)for(let i=l.f.indexOf(w);i>=0;i=l.f.indexOf(w,i+w.length)){
      const ch=c=>c&&/[a-z0-9]/.test(c);
      if(!ch(l.f[i-1])&&!ch(l.f[i+w.length]))out.push(...rects(l,i,i+w.length,p.W,p.H,part))}
  }
  for(const t of p.turned)out.push({x:t.x/p.W,y:t.y/p.H,w:t.w/p.W,h:t.h/p.H});
  return out;
}

// Nouveau PDF : seulement des images, aucun texte ni information de l'original.
export function pdfFrom(imgs){
  const enc=new TextEncoder(),out=[],pos=[];let len=0;
  const put=d=>{const b=typeof d==='string'?enc.encode(d):d;out.push(b);len+=b.length};
  const obj=(n,...d)=>{pos[n]=len;put(n+' 0 obj\n');d.forEach(put);put('\nendobj\n')};
  put('%PDF-1.4\n');
  obj(1,'<</Type/Catalog/Pages 2 0 R>>');
  obj(2,`<</Type/Pages/Count ${imgs.length}/Kids[${imgs.map((_,i)=>3+i*3+' 0 R').join(' ')}]>>`);
  imgs.forEach((m,i)=>{const n=3+i*3,w=595,h=(595*m.h/m.w).toFixed(2),s=`q ${w} 0 0 ${h} 0 0 cm /I Do Q`;
    obj(n,`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${w} ${h}]/Resources<</XObject<</I ${n+2} 0 R>>>>/Contents ${n+1} 0 R>>`);
    obj(n+1,`<</Length ${s.length}>>stream\n${s}\nendstream`);
    obj(n+2,`<</Type/XObject/Subtype/Image/Width ${m.w}/Height ${m.h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${m.d.length}>>stream\n`,m.d,'\nendstream')});
  const x=len,c=3+imgs.length*3;
  put(`xref\n0 ${c}\n0000000000 65535 f \n`);for(let i=1;i<c;i++)put(String(pos[i]).padStart(10,'0')+' 00000 n \n');
  put(`trailer\n<</Size ${c}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF\n`);
  return new Blob(out,{type:'application/pdf'});
}
export function fileName(pages){
  const m=pages.filter(p=>p.keep).flatMap(p=>p.ops.map(l=>l.t.trim().slice(6,10)+'-'+l.t.trim().slice(3,5))).sort();
  return'releve-nettoye'+(m.length?'-'+m[0]+(m[m.length-1]!==m[0]?'-a-'+m[m.length-1]:''):'')+'.pdf';
}
