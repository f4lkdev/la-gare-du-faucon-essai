// Écran « Relevés » : tout se passe sur l'appareil. La règle de sécurité de la page (_headers) interdit tout envoi.
import{autoBoxes,fileName,pdfFrom,toLines,zones}from'./decoupe.js';
const $=i=>document.getElementById(i),lib=window.pdfjsLib;
let pages=[],result=null,worker=null,run=0;
const say=(el,t,bad)=>{el.textContent=t;el.className=bad?'etat non':'etat doux'};
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));

/* Démarrage : tout est chargé avant le premier fichier, pour marcher hors ligne. */
(async()=>{try{
  lib.GlobalWorkerOptions.workerSrc=new URL('pdf.worker.min.js',document.baseURI).href;
  worker=new lib.PDFWorker();await worker.promise;
  if(!pages.length)say($('state'),'Prêt.');
}catch(e){say($('state'),"L'outil n'a pas pu se charger. Recharge la page.",true)}})();
const openPdf=data=>lib.getDocument({data,worker,isEvalSupported:false,enableXfa:false}).promise;

const meter=document.createElement('canvas').getContext('2d');meter.font='100px Arial,sans-serif';
const part=(s,n)=>{const t=meter.measureText(s).width;return t?meter.measureText(s.slice(0,n)).width/t:0};

/* ---- Ouverture des fichiers ---- */
async function paint(page,width){
  const v1=page.getViewport({scale:1}),vp=page.getViewport({scale:width/v1.width});
  const c=document.createElement('canvas');c.width=Math.round(vp.width);c.height=Math.round(vp.height);
  const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);
  await page.render({canvasContext:x,viewport:vp}).promise;return c;
}
const jpeg=(c,q)=>new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(new Error('image')),'image/jpeg',q));
function clearResult(){if(!result)return;result.urls.forEach(u=>URL.revokeObjectURL(u));result=null;$('res').hidden=true;$('out').textContent='';say($('mk'),'')}

$('file').addEventListener('change',async()=>{
  const files=[...$('file').files];$('file').value='';if(!files.length)return;
  const me=++run;clearResult();
  pages.forEach(p=>URL.revokeObjectURL(p.url));new Set(pages.map(p=>p.doc)).forEach(d=>d.destroy());
  pages=[];$('pages').textContent='';$('edit').hidden=true;
  const bad=[];
  for(const[fi,f]of files.entries()){
    let doc;
    try{doc=await openPdf(new Uint8Array(await f.arrayBuffer()));
      for(let n=1;n<=doc.numPages;n++){
        say($('state'),`Lecture du fichier ${fi+1} sur ${files.length}, page ${n} sur ${doc.numPages}…`);
        const page=await doc.getPage(n),vp=page.getViewport({scale:1}),{items}=await page.getTextContent();
        const c=await paint(page,900),url=URL.createObjectURL(await jpeg(c,.8));c.width=0;
        if(me!==run){URL.revokeObjectURL(url);return}
        const p={doc,n,file:fi+1,W:vp.width,H:vp.height,url,mine:[],gone:new Set(),...toLines(items,vp,lib.Util.transform)};
        Object.assign(p,zones(p.lines,p.H));p.auto=autoBoxes(p,$('words').value,part);pages.push(p);
      }
    }catch(e){bad.push(e&&e.name==='PasswordException'?`le fichier ${fi+1} a un mot de passe`:`le fichier ${fi+1} n'a pas pu être lu en entier`)}
    if(me!==run)return;
  }
  pages.forEach((p,i)=>build(p,i,files.length>1));
  $('edit').hidden=!pages.length;$('pickt').textContent='Choisir d’autres relevés';
  const kept=pages.filter(p=>p.keep).length;
  say($('state'),(pages.length?`${kept} ${kept>1?'pages gardées':'page gardée'} sur ${pages.length}.`:'')+(bad.length?` Attention : ${bad.join(', ')}.`:''),bad.length);
  if(pages.length)$('edit').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'});
});
$('words').addEventListener('input',()=>{clearResult();pages.forEach(p=>{p.auto=autoBoxes(p,$('words').value,part);p.gone.clear();p.draw()})});

/* ---- Réglage d'une page ---- */
const mk=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt)e.textContent=txt;return e};
function build(p,i,many){
  const el=mk('div','page'),head=mk('div','head'),name=(many?`Fichier ${p.file}, page `:'Page ')+p.n;
  const lab=mk('label','keep'),ck=mk('input');ck.type='checkbox';ck.id='keep'+i;lab.append(ck,'Garder');
  head.append(mk('b','',name),lab);
  const note=mk('p'),sheet=mk('div','sheet'),img=mk('img');img.src=p.url;img.alt=name;
  const ct=mk('div','cut'),cb=mk('div','cut'),layer=mk('div');
  const grip=(key,label)=>{const g=mk('div','grip');g.tabIndex=0;g.setAttribute('role','slider');g.setAttribute('aria-label',`${label}, ${name}`);g.setAttribute('aria-orientation','vertical');
    const set=v=>{clearResult();p[key]=key==='top'?clamp(v,0,p.bottom-.02):clamp(v,p.top+.02,1);p.draw()};
    let off=0;
    g.addEventListener('pointerdown',e=>{g.setPointerCapture(e.pointerId);const r=sheet.getBoundingClientRect();off=(e.clientY-r.top)/r.height-p[key]});
    g.addEventListener('pointermove',e=>{if(!g.hasPointerCapture(e.pointerId))return;const r=sheet.getBoundingClientRect();set((e.clientY-r.top)/r.height-off)});
    g.addEventListener('keydown',e=>{const d={ArrowUp:-.005,ArrowDown:.005,PageUp:-.05,PageDown:.05}[e.key];if(d){e.preventDefault();set(p[key]+d)}});
    return g};
  const gt=grip('top','Coupe du haut'),gb=grip('bottom','Coupe du bas');
  sheet.append(img,layer,ct,cb,gt,gb);
  const tools=mk('div','tools'),bm=mk('button','','Masquer un détail'),bn=mk('button','','Même coupe pour la suite');
  tools.append(bm);if(i<pages.length-1)tools.append(bn);
  el.append(head,note,sheet,tools);$('pages').append(el);

  p.draw=()=>{
    ck.checked=p.keep;el.classList.toggle('off',!p.keep);tools.hidden=!p.keep;
    ct.style.cssText=`top:0;height:${p.top*100}%`;cb.style.cssText=`top:${p.bottom*100}%;bottom:0`;
    ct.textContent=p.top>.04?'Supprimé':'';cb.textContent=p.bottom<.96?'Supprimé':'';
    for(const[g,k]of[[gt,'top'],[gb,'bottom']]){g.style.top=p[k]*100+'%';g.setAttribute('aria-valuenow',Math.round(p[k]*100))}
    layer.textContent='';
    const add=(b,del)=>{const d=mk('div','box');d.style.cssText=`left:${b.x*100}%;top:${b.y*100}%;width:${b.w*100}%;height:${b.h*100}%`;d.title='Toucher pour enlever';d.onclick=()=>{clearResult();del();p.draw()};layer.append(d)};
    p.auto.forEach((b,k)=>p.gone.has(k)||add(b,()=>p.gone.add(k)));
    p.mine.forEach((b,k)=>add(b,()=>p.mine.splice(k,1)));
    const lost=p.ops.filter(l=>!p.keep||(l.y-l.h*.8)/p.H<p.top||(l.y+l.h*.1)/p.H>p.bottom).length;
    if(lost)say(note,`${lost} ${lost>1?'opérations seront supprimées':'opération sera supprimée'} avec cette coupe.`,true);
    else if(p.scan)say(note,'Page en image : je ne peux pas lire le texte. Règle les barres et masque les détails toi-même.',true);
    else if(p.none)say(note,'Aucune opération trouvée ici : la page est laissée de côté. Coche « Garder » pour la reprendre.');
    else say(note,p.ops.length?`${p.ops.length} ${p.ops.length>1?'opérations gardées':'opération gardée'}.`:'Aucune ligne datée repérée. Vérifie la coupe.',!p.ops.length);
  };
  ck.onchange=()=>{clearResult();p.keep=ck.checked;p.draw()};
  bn.onclick=()=>{clearResult();pages.slice(i+1).forEach(q=>{q.top=p.top;q.bottom=p.bottom;q.draw()});say(note,'Coupe copiée sur les pages suivantes.')};
  const mode=on=>{sheet.classList.toggle('drawing',on);bm.textContent=on?'Trace un cadre avec le doigt':'Masquer un détail'};
  bm.onclick=()=>mode(!sheet.classList.contains('drawing'));
  let s=null;
  const at=e=>{const r=sheet.getBoundingClientRect();return[clamp((e.clientX-r.left)/r.width,0,1),clamp((e.clientY-r.top)/r.height,0,1)]};
  sheet.addEventListener('pointerdown',e=>{if(!sheet.classList.contains('drawing'))return;clearResult();sheet.setPointerCapture(e.pointerId);s=at(e);p.mine.push({x:s[0],y:s[1],w:0,h:0})});
  sheet.addEventListener('pointermove',e=>{if(!s)return;const[a,b]=at(e);p.mine[p.mine.length-1]={x:Math.min(a,s[0]),y:Math.min(b,s[1]),w:Math.abs(a-s[0]),h:Math.abs(b-s[1])};p.draw()});
  const stop=()=>{if(!s)return;s=null;const b=p.mine[p.mine.length-1];if(b.w<.004||b.h<.002)p.mine.pop();mode(false);p.draw()};
  sheet.addEventListener('pointerup',stop);sheet.addEventListener('pointercancel',stop);
  p.draw();
}

$('make').onclick=async()=>{
  const kept=pages.filter(p=>p.keep);if(!kept.length)return say($('mk'),'Coche au moins une page à garder.',true);
  clearResult();$('make').disabled=true;const me=run,fresh=()=>me===run;
  $('edit').inert=true;$('words').disabled=true;
  try{
    const imgs=[];
    for(const[i,p]of kept.entries()){
      say($('mk'),`Page ${i+1} sur ${kept.length}…`);
      const c=await paint(await p.doc.getPage(p.n),1400),x=c.getContext('2d');x.fillStyle='#000';
      for(const b of[...p.auto.filter((_,k)=>!p.gone.has(k)),...p.mine])x.fillRect(Math.floor(b.x*c.width),Math.floor(b.y*c.height),Math.ceil(b.w*c.width)+1,Math.ceil(b.h*c.height)+1);
      const y=Math.round(p.top*c.height),h=Math.max(1,Math.round(p.bottom*c.height)-y),k=document.createElement('canvas');
      k.width=c.width;k.height=h;k.getContext('2d').drawImage(c,0,-y);c.width=0;
      imgs.push({w:k.width,h,d:new Uint8Array(await (await jpeg(k,.82)).arrayBuffer())});k.width=0;
    }
    const blob=pdfFrom(imgs),urls=[];
    /* Contrôle : on rouvre le fichier créé et on montre exactement ce qu'il contient. */
    const doc=await openPdf(new Uint8Array(await blob.arrayBuffer()));let text=0;
    for(let n=1;n<=doc.numPages;n++){const pg=await doc.getPage(n);text+=(await pg.getTextContent()).items.length;
      const c=await paint(pg,1100);urls.push(URL.createObjectURL(await jpeg(c,.85)));c.width=0}
    await doc.destroy();
    if(!fresh()){urls.forEach(u=>URL.revokeObjectURL(u));return}
    if(text||urls.length!==kept.length)throw new Error('contrôle');
    result={blob,urls,name:fileName(pages)};
    urls.forEach((u,i)=>{const im=mk('img');im.src=u;im.alt='Résultat, page '+(i+1);$('out').append(im)});
    $('proof').textContent=`Fichier rouvert et contrôlé : ${urls.length} ${urls.length>1?'pages':'page'}, aucun texte caché.`;
    say($('mk'),'');say($('sv'),'');$('res').hidden=false;$('res').scrollIntoView();
  }catch(e){say($('mk'),"Le fichier n'a pas pu être créé. Essaie avec moins de pages.",true)}
  finally{$('make').disabled=false;$('edit').inert=false;$('words').disabled=false}
};
$('save').onclick=()=>{
  if(!result)return;const a=mk('a'),url=URL.createObjectURL(result.blob);
  a.href=url;a.download=result.name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),6e4);
  say($('sv'),`Enregistré dans tes téléchargements : ${result.name}`);
};
