// Écrans du carnet : bibliothèque, saisie, trajets et bilan. Chargé par pont.js, qui parle au serveur.
"use strict";
{
const $=i=>document.getElementById(i), esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt()+';');
const DS='trajets', VIEW='trajets', PONT=window.carnetPont;
const TYPES={
  depart:['Départ','M5 21V4M5 4h12l-3 4 3 4H5'],
  retour:['Retour','M9 5 4 10l5 5M4 10h10a6 6 0 0 1 0 12h-2'],
  recharge:['Recharge','M13 2 5 13h6l-1 9 9-12h-6z'],
  souci:['Souci','M12 3 2 20h20zM12 10v4M12 17h.01'],
  sortie:['Idée de sortie','M2 20 9 7l5 9 3-5 5 9zM17 5h.01'],
  astuce:['Astuce','M9 18h6M10 21h4M12 3a6 6 0 0 0-3.500 10.900V15h7v-1.100A6 6 0 0 0 12 3z'],
  question:['Question','M8 8a4 4 0 1 1 6 3.500c-1.500.9-2 1.500-2 3M12 19h.01'],
  note:['Autre','M5 3h14v18H5zM9 8h6M9 12h6M9 16h3']
};
const type=t=>TYPES[t]?t:'note', ic=t=>`<svg class="i" aria-hidden="true" viewBox="0 0 24 24"><path d="${TYPES[type(t)][1]}"/></svg>`, nom=t=>TYPES[type(t)][0];
const TIPS={depart:"État des lieux : envoie les 4 faces dans l’appli Communauto, partie « Signalement ». Garde ici les mêmes photos, plus les défauts de près, le compteur et la batterie.",retour:"État des lieux : envoie les 4 faces dans l’appli Communauto, partie « Signalement ». Garde ici les mêmes photos, plus le compteur, la batterie, et la voiture garée à sa place et branchée."};
const blob=id=>PONT.photo(id), web=u=>/^https?:\/\//i.test(u||'')?u:'';
const day=(s,o)=>{const d=new Date(s);return isNaN(d)?'':d.toLocaleDateString('fr-FR',o||{day:'numeric',month:'short'})};
const full=s=>{const d=new Date(s);return isNaN(d)?'':d.toLocaleString('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'})};
const num=v=>{const s=String(v??'').replace(/[\s\u202f]/g,'').replace(',','.');return s===''?null:Number(s)};
const why=e=>e?.message||e?.code||String(e);

let db=null,assets=null,downloads=null,mcp=null,notes=[],trips=[],tripsOk=false,filter='',only=null,open=null,sending=false;
const blank=()=>({id:null,type:'depart',text:'',km:'',bat:'',place:'',link:'',trip:'',tripName:'',tripNew:'',tripSet:false,stepOn:true,photos:[]});
let draft=blank(), gone=[], tripEdit=null, tripWas={}, tripShots=[], tripThen=null;

function say(t,ms=6000){const m=$('msg');m.textContent=t;const off=()=>{try{m.hidePopover()}catch{}};off();clearTimeout(say.t);if(t){try{m.showPopover()}catch{}if(ms)say.t=setTimeout(off,ms)}}

/* écrans */
const VIEWS={bibliotheque:'bib',noter:'note',trajets:'traj',bilan:'rap'};
function show(){const v=VIEWS[location.hash.slice(1)]||'bib';for(const k of Object.values(VIEWS)){$('v-'+k).hidden=k!==v;k===v?$('n-'+k).setAttribute('aria-current','page'):$('n-'+k).removeAttribute('aria-current')}if(v==='rap'){loadPdf().catch(()=>{});renderRep()}}
function go(h){if(location.hash.slice(1)===h)show();else location.hash=h;scrollTo(0,0)}
addEventListener('hashchange',show);
$('n-bib').onclick=()=>go('bibliotheque');$('n-note').onclick=()=>go('noter');$('n-traj').onclick=()=>{go('trajets');fresh()};$('n-rap').onclick=()=>go('bilan');

/* bibliothèque */
function shown(){
  const q=$('q').value.trim().toLowerCase();
  return notes.filter(n=>(!filter||type(n.type)===filter)&&(!only||n.trip===only.url)&&(!q||[n.text,n.place,n.tripName,nom(n.type),n.link].join(' ').toLowerCase().includes(q)));
}
function renderLib(){
  const L=shown(), has=Object.keys(TYPES).filter(t=>notes.some(n=>type(n.type)===t));
  $('chips').innerHTML=notes.length?`<button data-t="" aria-pressed="${!filter}">Tout</button>`+has.map(t=>`<button data-t="${t}" aria-pressed="${filter===t}">${ic(t)}${nom(t)}</button>`).join(''):'';
  $('only').hidden=!only;if(only)$('only-n').textContent='Trajet : '+only.name;
  $('grid').innerHTML=L.map(n=>{const p=n.photos||[],t=type(n.type),d=esc(day(n.at));
    return p.length?`<button class="tile" data-id="${esc(n.id)}"><img loading="lazy" src="${blob(p[0].thumb||p[0].id)}" alt="">${p.length>1?`<span class="nb">${p.length} photos</span>`:''}<span class="cap sign t-${t}">${ic(t)}<b>${nom(t)}</b><span>${esc(n.text||n.place||n.tripName)||d}</span></span></button>`
    :`<button class="tile txt sign t-${t}" data-id="${esc(n.id)}">${ic(t)}<p>${esc(n.text||n.place||n.link||nom(t))}</p><small>${nom(t)}, ${d}</small></button>`}).join('');
  $('empty').hidden=!(ready&&!notes.length);
  if(ready){$('state').hidden=!!(L.length||!notes.length);$('state').textContent='Aucune note ne correspond. Essaie un autre mot ou « Tout ».'}
}
let ready=false;
$('signs').innerHTML=Object.keys(TYPES).map(t=>`<button class="sign t-${t}" data-t="${t}">${ic(t)}${nom(t)}</button>`).join('');
$('signs').onclick=e=>{const b=e.target.closest('button');if(b){draft.type=b.dataset.t;fill();go('noter')}};
$('chips').onclick=e=>{const b=e.target.closest('button');if(b){filter=b.dataset.t;renderLib()}};
$('q').oninput=renderLib;$('only-x').onclick=()=>{only=null;renderLib()};
$('grid').onclick=e=>{const b=e.target.closest('[data-id]');if(b)view(b.dataset.id)};

/* une note ouverte */
let sure=false;
function view(id){
  const n=notes.find(x=>x.id===id);if(!n)return;
  const L=shown(),i=L.findIndex(x=>x.id===id),t=type(n.type);open=id;sure=false;$('d-del').textContent='Supprimer';$('d-del').className='';
  $('d-prev').disabled=i<=0;$('d-next').disabled=i<0||i>=L.length-1;
  $('d-shots').hidden=!n.photos?.length;
  $('d-shots').innerHTML=(n.photos||[]).map((p,k)=>`<a href="${blob(p.id)}" target="_blank" rel="noopener"><img ${k?'loading="lazy"':''} src="${blob(p.id)}" alt="Photo ${k+1} sur ${n.photos.length}"></a>`).join('');
  $('d-shots').scrollLeft=0;
  const c=[n.km!=null&&`Compteur : ${Number(n.km).toLocaleString('fr-FR')} km`,n.bat!=null&&`Batterie : ${n.bat} %`,n.place&&`Lieu : ${n.place}`,n.tripName&&`Trajet : ${n.tripName}`].filter(Boolean);
  const taken=(n.photos||[]).map(p=>p.taken).filter(Boolean).sort();
  $('d-in').innerHTML=`<div class="head sign t-${t}">${ic(t)}${nom(t)}</div>`+(n.text?`<p class="body">${esc(n.text)}</p>`:'')+c.map(x=>`<p>${esc(x)}</p>`).join('')+
    (web(n.link)?`<p><a href="${esc(web(n.link))}" target="_blank" rel="noopener" style="overflow-wrap:anywhere">${esc(n.link)}</a></p>`:'')+
    `<p class="mute">Noté ${esc(full(n.at))}${n.edited?`. Modifié le ${esc(day(n.edited))}`:''}${taken.length?`. ${taken.length>1?'Photos datées':'Photo datée'} du ${esc(new Date(taken[0]).toLocaleString('fr-FR',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}))}`:''}</p>`;
  $('d-sync').hidden=!n.unsynced;$('d-dl').hidden=!downloads||!n.photos?.length;
  if(!$('d').open)$('d').showModal();$('d').scrollTop=0;
}
const step=k=>{const L=shown(),i=L.findIndex(x=>x.id===open)+k;if(L[i])view(L[i].id)};
$('d-prev').onclick=()=>step(-1);$('d-next').onclick=()=>step(1);$('d-x').onclick=()=>$('d').close();
$('d-shots').onkeydown=e=>{const k={ArrowLeft:-1,ArrowRight:1}[e.key];if(k){e.preventDefault();$('d-shots').scrollBy({left:k*$('d-shots').clientWidth})}};
$('d-edit').onclick=()=>{
  const n=notes.find(x=>x.id===open);if(!n)return;
  if(dirty()&&draft.id!==n.id){say('Une autre note est en cours dans « Noter ». Enregistre-la ou vide-la d’abord.');return}
  draft={...blank(),...n,km:n.km??'',bat:n.bat??'',photos:(n.photos||[]).map(p=>({...p}))};gone=[];$('d').close();fill();go('noter');
};
$('d-del').onclick=async()=>{
  const n=notes.find(x=>x.id===open);if(!n||!db)return;
  if(!sure){sure=true;$('d-del').textContent='Confirmer la suppression';$('d-del').className='no';return}
  try{await db.doc('notes/'+n.id).delete();wipe(n.photos);if(draft.id===n.id)reset();$('d').close();say('Note supprimée.')}catch(e){say('Suppression impossible : '+why(e))}
};
$('d-sync').onclick=async()=>{const n=notes.find(x=>x.id===open);if(!n)return;$('d-sync').disabled=true;
  try{await pushMeter(n);await db.doc('notes/'+n.id).update({unsynced:false});$('d-sync').hidden=true;say('Trajet mis à jour dans Notion.');loadTrips()}catch(e){say('Notion ne répond pas : '+why(e))}$('d-sync').disabled=false};
$('d-dl').onclick=async()=>{
  const n=notes.find(x=>x.id===open);if(!n?.photos?.length||!downloads)return;
  const k=Math.min(n.photos.length-1,Math.round($('d-shots').scrollLeft/($('d-shots').clientWidth||1))),p=n.photos[k];$('d-dl').disabled=true;
  try{const x=await fetch(blob(p.id));if(!x.ok)throw new Error('photo introuvable');
    await downloads.save({filename:`autopartage-${local(p.taken||n.at).replace('T','-').replace(':','h')}-${k+1}.jpg`,data:await x.blob()});say('Photo téléchargée.')}
  catch(e){say('Photo pas téléchargée : '+why(e))}$('d-dl').disabled=false};
const wipe=ps=>{for(const p of ps||[])for(const id of [p.id,p.thumb])if(id)assets?.delete(id).catch(()=>{})};

/* noter */
const dirty=()=>!!(draft.id||draft.text||draft.km||draft.bat||draft.place||draft.link||draft.photos.length);
$('types').innerHTML=Object.keys(TYPES).map(t=>`<button type="button" class="sign t-${t}" data-t="${t}">${ic(t)}${nom(t)}</button>`).join('');
function paint(){
  for(const b of $('types').children)b.setAttribute('aria-pressed',b.dataset.t===draft.type);
  $('ph-tip').textContent=TIPS[draft.type]||'';
  $('f-h').textContent=draft.id?'Modifier la note':'Nouvelle note';$('save').textContent=draft.id?'Enregistrer les changements':'Enregistrer la note';$('cancel').textContent=draft.id?'Annuler':'Vider';guess();if($('trip').value!==draft.trip)$('trip').value=draft.trip;paintStep();
}
function paintPhotos(){$('ph').innerHTML=draft.photos.map((p,i)=>`<div class="${p.bad?'ko':''}"><img src="${p.id?blob(p.thumb||p.id):esc(p.local||'')}" alt="Photo ${i+1}"><button type="button" data-i="${i}" aria-label="Retirer la photo ${i+1}">✕</button>${p.id?'':`<span>${p.bad?'Pas envoyée':'Envoi…'}</span>`}</div>`).join('')}
function tripOptions(){
  const L=[...trips];if(draft.trip&&!L.some(t=>t.url===draft.trip))L.unshift({url:draft.trip,Trajet:draft.tripName||'Trajet'});
  const rank=t=>({'En cours':0,'Réservé':1,'Prévu':1}[t.Statut]??2);L.sort((a,b)=>rank(a)-rank(b)||(rank(a)===1?(a.start||'9').localeCompare(b.start||'9'):0));
  $('trip').innerHTML='<option value="">Aucun trajet</option><option value="new">Créer un nouveau trajet</option>'+L.filter(t=>t.Statut!=='Annulé'||t.url===draft.trip).map(t=>`<option value="${esc(t.url)}">${esc(t.Trajet||'Sans nom')}${t.start?' ('+esc([t.Statut,day(t.start)].filter(Boolean).join(', '))+')':''}</option>`).join('');$('trip').value=draft.trip;paintStep();
}
/* le trajet du jour est proposé tout seul, tant que rien n'a été choisi */
function guess(){
  if(draft.id||draft.tripSet||!tripsOk)return;
  const today=ymd(new Date().toISOString()),C=draft.type==='depart'?trips.filter(t=>ahead(t)&&tday(t)===today):draft.type==='retour'||draft.type==='recharge'||draft.type==='souci'?trips.filter(t=>t.Statut==='En cours'):[];
  draft.trip=C.length===1?C[0].url:'';draft.tripName=C.length===1?C[0].Trajet||'':'';
}
const ahead=t=>t.Statut==='Prévu'||t.Statut==='Réservé';
function step2(){
  if(draft.id)return null;const t=trips.find(x=>x.url===draft.trip);
  if(draft.type==='depart'&&(draft.trip==='new'||t&&ahead(t)))return'start';
  if(draft.type==='retour'&&t&&(t.Statut==='En cours'||ahead(t)))return'end';return null;
}
function paintStep(){
  const m=draft.type==='depart'||draft.type==='retour',c=trips.find(t=>t.url===draft.trip),auto=!c||isAuto(c);$('meter').hidden=!m||!auto&&!draft.km&&!draft.bat;$('ph-tip').hidden=!m||!auto;
  const s=step2();$('tn-l').hidden=draft.trip!=='new';$('go-l').hidden=!s;$('stepOn').checked=draft.stepOn;
  $('go-t').textContent=s==='end'?(auto?'Je rends la voiture':'J’arrive')+' maintenant : le trajet passe en « Terminé », avec l’heure de fin.':'Je pars maintenant : le trajet passe en « En cours », avec l’heure de départ.';
}
function fill(){for(const k of ['text','km','bat','place','link','tripNew'])$(k).value=draft[k];guess();tripOptions();paint();paintPhotos()}
function keep(){
  try{localStorage.setItem('carnet-brouillon',JSON.stringify({draft:{...draft,photos:draft.photos.filter(p=>p.id).map(({id,thumb,taken})=>({id,thumb,taken}))},gone}))}catch{}}
function reset(){draft=blank();gone=[];fill();keep()}
$('types').onclick=e=>{const b=e.target.closest('button');if(b){draft.type=b.dataset.t;paint();keep()}};
$('stepOn').onchange=()=>{draft.stepOn=$('stepOn').checked;keep()};
for(const k of ['text','km','bat','place','link','tripNew'])$(k).oninput=()=>{draft[k]=$(k).value;keep()};
$('trip').onchange=()=>{draft.tripSet=true;draft.trip=$('trip').value;draft.tripName=trips.find(t=>t.url===draft.trip)?.Trajet||(draft.trip?draft.tripName:'');paintStep();keep()};
$('cam').onclick=()=>$('cam-i').click();$('gal').onclick=()=>$('gal-i').click();
for(const i of ['cam-i','gal-i'])$(i).onchange=e=>{const fs=[...e.target.files];e.target.value='';for(const f of fs){const p={file:f,local:URL.createObjectURL(f),taken:new Date(f.lastModified||Date.now()).toISOString()};draft.photos.push(p);send(p)}paintPhotos()};
$('ph').onclick=e=>{const b=e.target.closest('button');if(!b)return;const [p]=draft.photos.splice(+b.dataset.i,1);p.off=true;if(p.id){if(draft.id)gone.push(p);else wipe([p])}paintPhotos();keep()};
async function small(f,max,q){const b=await createImageBitmap(f,{imageOrientation:'from-image'}),k=Math.min(1,max/Math.max(b.width,b.height)),c=document.createElement('canvas');c.width=Math.round(b.width*k);c.height=Math.round(b.height*k);c.getContext('2d').drawImage(b,0,0,c.width,c.height);b.close();return new Promise((r,j)=>c.toBlob(x=>x?r(x):j(new Error('image illisible')),'image/jpeg',q))}
let chain=Promise.resolve();
function send(p){p.bad=false;return p.job=chain=chain.then(async()=>{
  if(p.off)return;
  try{
    if(!assets)throw new Error('envoi indisponible ici');
    let big,mini;try{big=await small(p.file,2400,.85);mini=await small(p.file,640,.78)}catch{throw new Error('ce format de photo n’est pas lisible, essaie en JPEG')}
    const a=await assets.upload(big),b=await assets.upload(mini);
    if(p.off){wipe([{id:a.id,thumb:b.id}]);return}
    p.id=a.id;p.thumb=b.id;URL.revokeObjectURL(p.local);delete p.file;delete p.local;keep();
  }catch(e){p.bad=true;say('Photo pas envoyée : '+why(e)+'. Elle sera renvoyée quand tu enregistreras.')}
  paintPhotos();
})}
async function pushMeter(n){
  const s=n.type==='depart'?'départ':'retour',p={};if(n.km!=null)p['Km '+s]=n.km;if(n.bat!=null)p[`Batterie ${s} (%)`]=n.bat;
  if(n.step){const t=trips.find(x=>x.url===n.trip)||{},at=iso(local(n.at)),after=x=>x&&new Date(local(x))>new Date(n.at);
    if(n.step==='start')Object.assign(p,{Statut:'En cours','date:Dates:start':at,'date:Dates:end':after(t.end)?iso(local(t.end)):null,'date:Dates:is_datetime':1});
    else Object.assign(p,{Statut:'Terminé','date:Dates:start':t.start&&!after(t.start)?iso(local(t.start)):at,'date:Dates:end':at,'date:Dates:is_datetime':1})}
  if(!mcp)throw new Error('Notion n’est pas connecté ici');
  await call('notion-update-page',{page_id:pid(n.trip),command:'update_properties',allow_async:false,properties:p});
}
$('f').onsubmit=async e=>{
  e.preventDefault();if(sending)return;
  if(!db){say('Le carnet n’est pas encore connecté. Ta note reste ici, réessaie dans un instant.');return}
  const m=draft.type==='depart'||draft.type==='retour',km=m?num(draft.km):null,bat=m?num(draft.bat):null;
  if(Number.isNaN(km)||km<0){say('Le compteur doit être un nombre, par exemple 12480.');$('km').focus();return}
  if(Number.isNaN(bat)||bat<0||bat>100){say('La batterie va de 0 à 100.');$('bat').focus();return}
  if(!draft.text.trim()&&!draft.photos.length&&!draft.place.trim()&&!draft.link.trim()&&km==null&&bat==null&&!(draft.stepOn&&step2())){say('Ajoute au moins une photo ou quelques mots.');return}
  if(draft.trip==='new'&&!draft.tripNew.trim()){say('Donne un nom au nouveau trajet.');$('tripNew').focus();return}
  if(draft.trip==='new'&&!mcp){say('Notion n’est pas connecté : choisis « Aucun trajet », tu pourras relier la note plus tard.',9000);return}
  sending=true;$('save').disabled=true;$('save').textContent='Enregistrement…';for(const x of $('f').querySelectorAll('input,textarea,select,.ph button,#cam,#gal,#cancel,.types button'))x.disabled=true;
  try{
    draft.photos.filter(p=>p.bad).forEach(send);paintPhotos();await Promise.all(draft.photos.map(p=>p.job));
    if(draft.photos.some(p=>!p.id))throw new Error('une photo n’est pas partie. Vérifie le réseau et réessaie, ou retire-la');
    const now=new Date().toISOString(),go1=draft.stepOn?step2():null;
    if(draft.trip==='new'){
      const nm=draft.tripNew.trim(),x=await call('notion-create-pages',{parent:{data_source_id:DS},pages:[{properties:{Trajet:nm,Statut:go1?'En cours':'Prévu','date:Dates:start':iso(local(now)),'date:Dates:is_datetime':1,...(draft.place.trim()?{'Lieu de départ':draft.place.trim()}:{})}}],allow_async:false}),u=x.pages?.[0]?.url;
      if(!u){await loadTrips();throw new Error('Notion n’a pas confirmé le nouveau trajet. Regarde s’il est dans la liste avant de réessayer')}
      draft.trip=norm(u);draft.tripName=nm;draft.stepOn=!!go1;trips.unshift({url:draft.trip,Trajet:nm,Statut:go1?'En cours':'Prévu',start:now,end:''});keep();
    }
    const old=notes.find(n=>n.id===draft.id),id=draft.id||db.collection('notes').doc().id;
    let link=draft.link.trim();if(link&&!/^https?:\/\//i.test(link))link='https://'+link;
    const n={type:draft.type,text:draft.text.trim(),km,bat,place:draft.place.trim(),link,trip:draft.trip,tripName:draft.tripName,photos:draft.photos.map(({id,thumb,taken})=>({id,thumb:thumb||null,taken:taken||null})),at:old?.at||draft.at||now,edited:draft.id?now:null,unsynced:false,step:old?old.unsynced&&old.step||null:go1};
    const meter=!!(n.trip&&(km!=null||bat!=null||n.step)&&!(old&&!old.unsynced&&old.trip===n.trip&&old.type===n.type&&old.km===km&&old.bat===bat));if(!n.trip)n.step=null;
    n.unsynced=meter;
    await db.doc('notes/'+id).set(n);wipe(gone);
    let t='Note enregistrée.';
    if(meter)try{await pushMeter(n);await db.doc('notes/'+id).update({unsynced:false});t='Note enregistrée, trajet mis à jour dans Notion.';loadTrips()}catch(x){t='Note enregistrée. Le trajet n’a pas été mis à jour dans Notion : ouvre la note pour le renvoyer.'}
    draft=blank();gone=[];only=null;filter='';$('q').value='';renderLib();go('bibliotheque');say(t);
  }catch(x){say('Pas enregistré : '+why(x)+'.',12000)}
  sending=false;$('save').disabled=false;for(const x of $('f').querySelectorAll(':disabled'))x.disabled=false;fill();keep();
};
let clr=false;
$('cancel').onclick=()=>{
  if(draft.id){const k=notes.find(n=>n.id===draft.id),had=new Set((k?.photos||[]).map(p=>p.id));wipe(draft.photos.filter(p=>p.id&&!had.has(p.id)));draft.photos.forEach(p=>p.off=true);reset();go('bibliotheque');return}
  if(dirty()&&!clr){clr=true;$('cancel').textContent='Confirmer';setTimeout(()=>{clr=false;paint()},4000);return}
  clr=false;draft.photos.forEach(p=>p.off=true);wipe(draft.photos);reset();
};

/* trajets, dans Notion */
const parse=r=>{let p=r?.payload;if(typeof p==='string')try{p=JSON.parse(p)}catch{}if(p&&typeof p==='object')return p;for(const b of r?.content||[])if(b.type==='text')try{return JSON.parse(b.text)}catch{}return{}};
const call=(tool,input)=>mcp.callTool('Notion',tool,input).then(parse);
const pid=u=>(String(u).replace(/-/g,'').match(/[0-9a-f]{32}/i)||[u])[0];
const norm=u=>{const p=pid(u);return /^[0-9a-f]{32}$/i.test(p)?'https://app.notion.com/p/'+p:u||''};
const S=['Statut','Énergie','Motif','Sans cette voiture'];
const F=[
  ['Trajet','text','Nom du trajet','Week-end à Dieppe'],
  ['Statut','sel','Statut',['Prévu','Réservé','En cours','Terminé','Annulé']],
  ['start','dt','Début'],['end','dt','Fin'],
  ['Type de déplacement','sel','Type de déplacement',['Mission','Prospection','Formation','Perso']],['Client','text','Client','Nom du client'],
  ['Habituel','chk','Trajet habituel : le proposer en un geste'],
  ['Itinéraire','text','Lien Google Maps ou Waze','https://'],
  ['Lieu de départ','text','Départ','Paris'],["Lieu d'arrivée",'text','Arrivée','Dieppe'],
  ['Km prévus','n','Km prévus en tout'],['Durée prévue (min)','dur','Durée de conduite','2 h 15'],
  ['Péages prévus (€)','n','Péages prévus (€)'],
  ['Moyen de transport','sel','Moyen de transport',['Autopartage','Scooter','Autre voiture','Autre']],
  ['Énergie','sel','Énergie',['Électrique','Hybride','Essence']],
  ['Motif','sel','Motif',['Courses','Démarches','Famille','Pro / formation','Bénévolat','Loisirs','Autre']],
  ['Véhicule','text','Modèle et immatriculation',''],['Station','text','Station',''],
  ['Km départ','n','Km au départ'],['Km retour','n','Km au retour'],
  ['Batterie départ (%)','n','Batterie au départ (%)'],['Batterie retour (%)','n','Batterie au retour (%)'],
  null,
  ['Jours facturés','n','Jours facturés'],['Péages (€)','n','Péages (€)'],
  ['Coût recharges (€)','n','Recharges payées (€)'],['Coût évité (€)','n','Coût évité (€)'],
  ['Sans cette voiture','sel','Sans cette voiture, j’aurais…',['Renoncé au trajet','Pris les transports en commun','Pris le train','Pris le scooter','Loué une autre voiture','Pris un taxi ou VTC','Autre']],
  ['Note /5','n','Note sur 5'],
  ['Accès au véhicule (min)','dur','Temps pour aller au véhicule','20 min'],['Retour après dépôt (min)','dur','Temps pour rentrer après','20 min'],
  ['Accès par','sel','Accès et retour',['À pied','Bus','Scooter','Autre']],['Trajet direct (min)','dur','Durée sans passer par la voiture','50 min'],
  ['Recharges','area','Recharges : lieu et durée'],['Remarques / incidents','area','Remarques et incidents'],["Piste d'amélioration",'area','Ce qui pourrait être mieux']
];
const fid=k=>'tf-'+F.findIndex(f=>f&&f[0]===k);
const field=f=>{const i=fid(f[0]);if(f[1]==='chk')return `<label class="sw"><input type="checkbox" id="${i}"><span>${esc(f[2])}</span></label>`;return `<label>${esc(f[2])}${f[1]==='sel'?`<select id="${i}"><option value="">À préciser</option>${f[3].map(o=>`<option>${esc(o)}</option>`).join('')}</select>`:f[1]==='area'?`<textarea id="${i}" style="min-height:80px"></textarea>`:`<input id="${i}" ${f[1]==='dt'?'type="datetime-local"':f[1]==='n'?'inputmode="decimal"':`placeholder="${esc(f[3]||'')}"`}>`}</label>`};
{const cut=F.indexOf(null),duo=a=>{let h='',i=0;while(i<a.length){if(['Trajet','Statut','Habituel','Itinéraire'].includes(a[i][0])||a[i][1]==='area'){h+=field(a[i++]);continue}h+='<div class="two">'+field(a[i++])+(a[i]&&a[i][1]!=='area'?field(a[i++]):'')+'</div>'}return h};
$('tf-in').innerHTML=duo(F.slice(0,cut))+'<details><summary>Coûts et bilan, pour le rapport de fin</summary><div>'+duo(F.slice(cut+1))+'</div></details>'}
const mins=s=>{s=String(s??'').trim().toLowerCase();if(!s)return null;let m=s.match(/^(\d+)\s*(?:h|:)\s*(\d{1,2})?\s*(?:m|mn|min)?$/);if(m)return+m[1]*60+(+m[2]||0);m=s.match(/^(\d+)\s*(?:m|mn|min)?$/);return m?+m[1]:NaN};
const hm=n=>n==null||n===''?'':n<60?n+' min':Math.floor(n/60)+' h'+(n%60?' '+String(n%60).padStart(2,'0'):'');
const local=s=>{if(!s)return'';const d=new Date(/^\d{4}-\d\d-\d\d$/.test(s)?s+'T00:00':s);if(isNaN(d))return'';const p=x=>String(x).padStart(2,'0');return`${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`};
const tripVals=()=>Object.fromEntries(F.filter(Boolean).map(f=>[f[0],f[1]==='chk'?$(fid(f[0])).checked:$(fid(f[0])).value]));
const put=(k,v)=>{const x=$(fid(k));if(x)x.type==='checkbox'?x.checked=!!v:x.value=v??''};
/* ce qui ne concerne que la voiture partagée ne s'affiche pas pour un autre moyen de transport */
const CAR=['Énergie','Véhicule','Station','Km départ','Km retour','Batterie départ (%)','Batterie retour (%)'];
/* sans moyen précisé, un trajet est en autopartage : c'est le cas des plus anciens */
const isAuto=t=>!t['Moyen de transport']||t['Moyen de transport']==='Autopartage', isAlt=t=>isAuto(t)&&(t['Énergie']==='Hybride'||t['Énergie']==='Essence');
function checkTrip(){
  const v=tripVals(),w=[];$(fid('Client')).closest('label').hidden=v['Type de déplacement']!=='Mission';
  for(const k of CAR)$(fid(k)).closest('label').hidden=!isAuto(v)&&(k==='Énergie'||!v[k]);
  const a=new Date(v.start),b=new Date(v.end);
  if(isAuto(v)&&v.start&&v.end&&b-a>72*36e5)w.push('Plus de 3 jours consécutifs : au-delà, la charte prévoit le tarif classique à ta charge.');
  if(isAlt(v)&&v.Statut!=='Annulé'&&v.start&&trips.some(t=>t.url!==tripEdit&&isAlt(t)&&t.Statut!=='Annulé'&&t.start&&local(t.start).slice(0,7)===v.start.slice(0,7)))w.push('Tu as déjà un trajet essence ou hybride ce mois-ci : un seul par mois est pris en charge.');
  if(!tripEdit&&v.start){const x=trips.find(t=>(ahead(t)||t.Statut==='En cours')&&tday(t)===v.start.slice(0,10));if(x)w.push(`« ${x.Trajet||'Sans nom'} » existe déjà ce jour-là. Pour éviter un doublon, modifie-le plutôt.`)}
  $('td-w').hidden=!w.length;$('td-w').textContent=w.join(' ');
}
function openTrip(t,vals){
  tripEdit=t?.url||null;$('td-h').textContent=t?'Modifier le trajet':'Nouveau trajet';
  for(const f of F)if(f){const v=t?(f[1]==='dt'?local(t[f[0]]):f[1]==='dur'?hm(t[f[0]]):t[f[0]]??''):({Statut:'Prévu','Moyen de transport':'Autopartage','Énergie':'Électrique','Type de déplacement':'Perso'})[f[0]]||'';put(f[0],v)}
  tripShots=[];tripThen=null;$('td-save').textContent='Enregistrer dans Notion';paintShots();tripWas=t?tripVals():{};if(vals)for(const k in vals)put(k,vals[k]);
  checkTrip();$('td').showModal();$('td').scrollTop=0;
}
/* le lien donne le départ et l'arrivée ; un lien court est d'abord suivi par le serveur */
$(fid('Itinéraire')).addEventListener('change',async e=>{
  const l=(e.target.value.match(/https?:\/\/\S+/)||[''])[0];if(!l)return;e.target.value=l;const x=await PONT.itineraire({lien:l});
  if(e.target.value!==l)return;for(const [k,v] of [['Lieu de départ',x.depart],["Lieu d'arrivée",x.arrivee]])if(v&&!$(fid(k)).value)$(fid(k)).value=v});
$('tf').oninput=()=>{checkTrip();keep()};$('td-x').onclick=()=>$('td').close();$('t-new').onclick=()=>openTrip();
$('td').addEventListener('close',()=>{tripShots=[];keep()});
const iso=s=>{const d=new Date(s),o=-d.getTimezoneOffset(),p=x=>String(Math.floor(Math.abs(x))).padStart(2,'0');return s+':00'+(o<0?'-':'+')+p(o/60)+':'+p(o%60)};
$('tf').onsubmit=async e=>{
  e.preventDefault();const v=tripVals(),p={};
  if(!v.Trajet.trim()){say('Donne un nom au trajet, par exemple la destination.');$(fid('Trajet')).focus();return}
  if(v['Type de déplacement']!=='Mission')v.Client='';
  if(!tripEdit){if(!v['Moyen de transport']){say('Choisis le moyen de transport.');$(fid('Moyen de transport')).focus();return}if(!isAuto(v))v['Énergie']=''}
  if(v.end&&(!v.start||v.end<v.start)){say('La fin doit venir après le début.');$(fid('end')).focus();return}
  for(const f of F){if(!f||f[1]==='dt')continue;const k=f[0];if(f[1]==='chk'){if(v[k]!==(tripWas[k]??false))p[k]=v[k];continue}if(v[k]===(tripWas[k]??''))continue;
    if(f[1]==='n'){const x=num(v[k]);if(Number.isNaN(x)||x<0||(k.startsWith('Batterie')&&x>100)||(k==='Note /5'&&x>5)){say('Valeur à corriger : '+f[2]);$(fid(k)).closest('details')&&($(fid(k)).closest('details').open=true);$(fid(k)).focus();return}p[k]=x}
    else if(f[1]==='dur'){const x=mins(v[k]);if(Number.isNaN(x)){say('Écris la durée comme 2 h 15 ou 45 min.');$(fid(k)).focus();return}p[k]=x}
    else p[k]=v[k].trim()||null}
  if(p['Type de déplacement'])p.Usage=PONT.phrase.usage(p['Type de déplacement']);
  if(p['Itinéraire']&&!web(p['Itinéraire'])){say('Le lien doit commencer par https://');$(fid('Itinéraire')).focus();return}
  if(v.start!==(tripWas.start??'')||v.end!==(tripWas.end??'')){const jours=[v.start,v.end].every(s=>!s||s.endsWith('T00:00')),dt=s=>s?jours?s.slice(0,10):iso(s):null;p['date:Dates:start']=dt(v.start);p['date:Dates:end']=dt(v.end);if(v.start&&!jours)p['date:Dates:is_datetime']=1}
  if(!Object.keys(p).length&&!tripShots.length&&!tripThen){$('td').close();return}
  if(!mcp){say('Notion n’est pas connecté. Rouvre le carnet.',12000);return}
  $('td-save').disabled=true;$('td-save').textContent='Envoi à Notion…';
  try{
    if(tripEdit){if(Object.keys(p).length)await call('notion-update-page',{page_id:pid(tripEdit),command:'update_properties',allow_async:false,properties:p})}
    else{const x=await call('notion-create-pages',{parent:{data_source_id:DS},pages:[{properties:Object.fromEntries(Object.entries(p).filter(([,x])=>x!=null))}],allow_async:false});tripEdit=x.pages[0].url}
    const url=norm(tripEdit);tripWas=v;
    if(tripShots.length){try{await PONT.capturer(pid(url),tripShots)}catch(x){throw Object.assign(new Error('Trajet enregistré, mais la capture n’est pas partie : '+why(x)+' Touche encore « Enregistrer » pour la renvoyer.'),{partiel:true})}PONT.oublierPartage();tripShots=[]}
    const then=tripThen;$('td').close();say('Trajet enregistré dans Notion.');await loadTrips();
    if(then==='go'&&!dirty()){draft=blank();draft.trip=url;draft.tripSet=true;draft.tripName=v.Trajet;fill();keep();go('noter')}
  }catch(x){say(x.partiel?x.message:'Trajet pas enregistré : '+why(x)+'. Le formulaire est gardé, réessaie.',12000)}
  $('td-save').disabled=false;$('td-save').textContent=tripThen?'Enregistrer et démarrer':'Enregistrer dans Notion';
};
async function loadTrips(){
  if(!mcp)return;$('t-load').disabled=true;
  try{
    let out=[],cur=null;for(let i=0;i<10;i++){const data={mode:'view',view_url:VIEW,page_size:100};if(cur)data.start_cursor=cur;const p=await call('notion-query-data-sources',{data});if(!Array.isArray(p.results))throw new Error('réponse inattendue');out=out.concat(p.results);if(!p.has_more||!p.next_cursor)break;cur=p.next_cursor}
    trips=out.map(t=>({...t,url:norm(t.url),start:t['date:Dates:start']||'',end:t['date:Dates:end']||''})).sort((a,b)=>(b.start||b['Ajouté le']||'').localeCompare(a.start||a['Ajouté le']||''));
    tripsOk=true;seen=Date.now();renderTrips();paintQuick();tripsWait?.();if(PONT.adresseTrajets){$('t-notion').href=PONT.adresseTrajets;$('t-notion').hidden=false}if(!sending){guess();tripOptions()}if(!$('v-rap').hidden)renderRep();
  }catch(e){$('t-state').hidden=false;$('t-state').textContent='Notion ne répond pas : '+why(e)+'. Tes notes marchent quand même.'}
  $('t-load').disabled=false;
}
$('t-load').onclick=loadTrips;
let seen=0;const fresh=()=>{if(document.visibilityState==='visible'&&mcp&&Date.now()-seen>20000&&!sending){seen=Date.now();loadTrips()}};document.addEventListener('visibilitychange',fresh);
const km=t=>t['Km départ']!=null&&t['Km retour']!=null?t['Km retour']-t['Km départ']:null;
/* sans compteur, un trajet terminé garde les km du tracé, ou ceux annoncés. Le bilan, lui, ne compte que le compteur. */
const kmT=t=>km(t)??(t.Statut==='Terminé'?t['Km tracé']??t['Km prévus']??null:null);
const genre=t=>t['Type de déplacement']==='Perso'?'':t['Type de déplacement']?[t['Type de déplacement'],t.Client].filter(Boolean).join(' '):t.Usage==='Professionnel'?'Professionnel':'';
function plan(t){
  const a=t['Lieu de départ'],b=t["Lieu d'arrivée"],p=[t['Km prévus']!=null&&fr(t['Km prévus'])+' km prévus',t['Durée prévue (min)']!=null&&hm(t['Durée prévue (min)'])+' de conduite',t['Péages prévus (€)']!=null&&fr(t['Péages prévus (€)'])+' € de péages'].filter(Boolean).join(', ');
  const way=a&&b?`De ${a} à ${b}`:b?`Vers ${b}`:a?`Depuis ${a}`:'',txt=[way,p].filter(Boolean).join(' : '),L=[];
  if(t.Statut!=='Terminé'&&t.Statut!=='Annulé'){if(web(t['Itinéraire']))L.push(['Ouvrir l’itinéraire',t['Itinéraire']]);else if(b)L.push(['Google Maps','https://www.google.com/maps/dir/?api=1&travelmode=driving&destination='+encodeURIComponent(b)+(a?'&origin='+encodeURIComponent(a):'')]);if(b)L.push(['Waze','https://waze.com/ul?navigate=yes&q='+encodeURIComponent(b)])}
  return(txt?`<p>${esc(txt)}</p>`:'')+(L.length?`<p class="gps">${L.map(([n,u])=>`<a href="${esc(u)}" target="_blank" rel="noopener">${n}</a>`).join('')}</p>`:'');
}
function renderTrips(){
  if(!tripsOk)return;
  const live=trips.filter(t=>t.Statut!=='Annulé'&&t.Statut!=='Prévu'),mo=local(new Date().toISOString()).slice(0,7),alt=live.filter(t=>isAlt(t)&&local(t.start).slice(0,7)===mo).length;
  $('sum').innerHTML=[[live.length,live.length>1?'trajets':'trajet'],[live.reduce((s,t)=>s+(kmT(t)||0),0).toLocaleString('fr-FR'),'km parcourus'],[`${alt} sur 1`,'essence ou hybride ce mois-ci']].map(([a,b])=>`<div><b>${a}</b>${b}</div>`).join('');
  $('t-state').hidden=trips.length>0;$('t-state').textContent='Aucun trajet dans Notion pour l’instant. Prévois le premier ici, ou dis à Claude où tu vas avec une capture de ton GPS.';
  $('trips').innerHTML=trips.map((t,i)=>{const N=notes.filter(n=>n.trip===t.url),P=N.flatMap(n=>n.photos||[]);
    return`<article class="trip"><div class="row" style="justify-content:space-between"><h3>${esc(t.Trajet||'Sans nom')}</h3>${t.Statut?`<span class="st ${t.Statut==='En cours'?'on':''}">${esc(t.Statut)}</span>`:''}</div>
    <p class="mute">${[t.start&&(day(t.start,{day:'numeric',month:'long',year:'numeric'})+(t.end&&day(t.end)!==day(t.start)?' au '+day(t.end,{day:'numeric',month:'long'}):'')),genre(t),isAuto(t)?t['Énergie']:t['Moyen de transport'],t['Véhicule'],kmT(t)!=null&&fr(kmT(t))+' km',t.Habituel&&'trajet habituel'].filter(Boolean).map(esc).join(', ')||'Dates à préciser'}</p>
    ${plan(km(t)==null&&kmT(t)!=null?{...t,'Km prévus':null}:t)}
    ${P.length?`<div class="strip">${P.slice(0,12).map(p=>`<img loading="lazy" src="${blob(p.thumb||p.id)}" alt="">`).join('')}</div>`:''}
    <div class="row">${ahead(t)?`<button class="main" data-a="go" data-i="${i}">Partir</button>`:t.Statut==='En cours'?`<button class="main" data-a="back" data-i="${i}">${isAuto(t)?'Rendre la voiture':'Terminer'}</button>`:''}<button data-a="note" data-i="${i}">Ajouter une note</button>${N.length?`<button data-a="see" data-i="${i}">Voir ${N.length>1?'les '+N.length+' notes':'la note'}</button>`:''}${t.trace?`<button data-a="trace" data-i="${i}">Voir le tracé${t['Km tracé']!=null?' ('+fr(t['Km tracé'])+' km)':''}</button>`:''}<button data-a="edit" data-i="${i}">Modifier</button></div></article>`}).join('');
}
$('trips').onclick=e=>{const b=e.target.closest('button');if(!b)return;const t=trips[+b.dataset.i];
  if(b.dataset.a==='edit')openTrip(t);
  else if(b.dataset.a==='trace')PONT.traces.ouvrir(pid(t.url)).then(x=>showTrace(x,t)).catch(e=>say('Tracé pas ouvert : '+why(e)+'.'));
  else if(b.dataset.a==='see'){only={url:t.url,name:t.Trajet||'Sans nom'};filter='';$('q').value='';renderLib();go('bibliotheque')}
  else{if(b.dataset.a!=='note'){if(dirty()){say('Une note est déjà en cours dans « Noter ». Enregistre-la ou vide-la d’abord.');return}draft=blank();draft.type=b.dataset.a==='go'?'depart':'retour'}
    draft.trip=t.url;draft.tripSet=true;draft.tripName=t.Trajet||'';fill();keep();go('noter')}};

/* partage reçu d'une autre appli */
function paintShots(){$('tf-shots').hidden=!tripShots.length;$('tf-ph').innerHTML=tripShots.map((p,i)=>`<div><img src="${esc(p.local)}" alt="Capture ${i+1}"></div>`).join('')}
async function received(){
  const s=await PONT.partage();if(!s)return;
  if(s.traces){await gotTrace(s.traces);return}
  if(s.perdu){say('Le fichier ne s’est pas transmis. Partage-la encore une fois.',10000);return}
  const shots=s.images.map(f=>({file:f,local:URL.createObjectURL(f)}));
  $('pg-i').innerHTML=shots.map((p,i)=>`<div><img src="${esc(p.local)}" alt="Capture ${i+1}"></div>`).join('');
  $('pg-src').hidden=!s.sources;if(s.sources)$('pg-src').href=s.sources;
  $('pg-t').textContent=s.lien||s.texte?'Lecture du trajet…':'Capture reçue. Que veux-tu en faire ?';$('pg').showModal();
  const x=await PONT.itineraire(s);
  const bits=[x.km!=null&&fr(x.km)+' km',x.minutes!=null&&hm(x.minutes)].filter(Boolean).join(', ');
  const way=x.depart&&x.arrivee?`De ${x.depart} à ${x.arrivee}`:x.arrivee?`Vers ${x.arrivee}`:'';
  $('pg-t').textContent=way||bits?[way,bits].filter(Boolean).join(' : '):shots.length?'Capture reçue. Que veux-tu en faire ?':'Lien reçu, mais il ne dit pas où tu vas. Tu pourras écrire l’arrivée.';
  if(x.panne){$('pg-s').hidden=false;$('pg-s').textContent='Le lien n’a pas pu être ouvert. Il sera gardé dans la fiche.'}
  const vals=()=>{const v={'Itinéraire':s.lien,'Lieu de départ':x.depart,"Lieu d'arrivée":x.arrivee,'Km prévus':x.km!=null?String(x.km).replace('.',','):'','Durée prévue (min)':x.minutes!=null?hm(x.minutes):'',Trajet:x.arrivee.split(',')[0]};return Object.fromEntries(Object.entries(v).filter(([,y])=>y))};
  const form=(t,v,then)=>{$('pg').close();go('trajets');openTrip(t,v);tripShots=shots;tripThen=then;if(then)$('td-save').textContent='Enregistrer et démarrer';paintShots()};
  $('pg-go').onclick=()=>form(null,{...vals(),start:local(new Date().toISOString())},'go');
  $('pg-plus').onclick=()=>form(null,vals(),null);
  $('pg-n').onclick=()=>{if(dirty()){say('Une note est déjà en cours dans « Noter ». Enregistre-la ou vide-la d’abord.');return}
    $('pg').close();draft=blank();draft.type='note';draft.link=s.lien;draft.text=s.lien?'':s.texte;for(const p of shots){const q={...p,taken:new Date().toISOString()};draft.photos.push(q);send(q)}fill();keep();go('noter')};
  const near=()=>{const L=trips.filter(t=>ahead(t)||t.Statut==='En cours').sort((a,b)=>(a.start||'9').localeCompare(b.start||'9')).slice(0,3);
    $('pg-l').innerHTML=L.map((t,i)=>`<button type="button" data-i="${i}">Compléter « ${esc(t.Trajet||'Sans nom')} »${t.start?', '+esc(day(t.start)):''}</button>`).join('');
    $('pg-l').onclick=e=>{const b=e.target.closest('button');if(!b)return;const t=L[+b.dataset.i],v=vals();for(const k in v)if(t[k]!=null&&t[k]!=='')delete v[k];form(t,v,null)}};
  near();tripsWait=near;
}
let tripsWait=null;

/* tracé GPS : reçu par le partage ou choisi dans les fichiers */
let trace=null;
const hour=s=>new Date(s).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'});
async function gotTrace(files){try{showTrace(await PONT.traces.lire(files),null)}catch(e){say('Tracé pas lu : '+why(e)+'.',10000)}}
function paintTrace(){
  const P=trace.parties,off=P.filter(p=>p.pied).reduce((s,p)=>s+p.km,0);
  $('tc-t').textContent=`${fr(PONT.traces.km(trace))} km en voiture, ${day(P[0].debut,{weekday:'long',day:'numeric',month:'long'})} de ${hour(P[0].debut)} à ${hour(P[P.length-1].fin)}.`+(off>=.05?` ${fr(Math.round(off*10)/10)} km à pied ou à l’arrêt, mis de côté.`:'');
  const d=PONT.traces.dessiner(trace);
  $('tc-d').innerHTML=d.chemins.map(c=>`<path class="${c.pied?'pied':''}" d="${c.d}"/>`).join('')+`<circle cx="${d.depart[0]}" cy="${d.depart[1]}" r="5"/><circle class="fin" cx="${d.arrivee[0]}" cy="${d.arrivee[1]}" r="5"/>`;
}
function showTrace(t,trip){
  trace=t;const P=t.parties,first=P[0].debut,last=P[P.length-1].fin;
  $('tc-p').innerHTML=P.map((p,i)=>`<label><input type="checkbox" data-i="${i}" ${p.pied?'':'checked'}><span>De ${hour(p.debut)} à ${hour(p.fin)} : ${fr(p.km)} km</span></label>`).join('');
  $('tc-l').hidden=!!trip;$('tc-go').textContent=trip?'Enregistrer la correction':'Enregistrer le tracé';
  const choose=()=>{ /* le trajet du même jour est proposé d'abord ; un choix fait à la main n'est pas changé */
    const L=trips.filter(x=>x.Statut!=='Annulé').slice(0,30),d=ymd(first),same=L.find(x=>x.start&&tday(x)<=d&&(x.end?ymd(x.end):x.Statut==='En cours'?'9':tday(x))>=d);
    const was=$('tc-s').dataset.touched?$('tc-s').value:same?.url||'';
    $('tc-s').innerHTML='<option value="">Nouveau trajet</option>'+L.map(x=>`<option value="${esc(x.url)}">${esc(x.Trajet||'Sans nom')}${x.start?', '+esc(day(x.start)):''}</option>`).join('');$('tc-s').value=was;named()};
  const named=()=>{$('tc-n').hidden=!!trip||!!$('tc-s').value};
  delete $('tc-s').dataset.touched;$('tc-s').onchange=()=>{$('tc-s').dataset.touched=1;named()};
  $('tc-i').value='Balade du '+day(first,{day:'numeric',month:'long'});choose();if(!trip)tripsWait=choose;
  let made='';
  $('tc-go').onclick=async()=>{
    let url=trip?.url||$('tc-s').value||made;const name=$('tc-i').value.trim(),old=trips.find(x=>x.url===url);
    if(!url&&!name){say('Donne un nom au trajet.');$('tc-i').focus();return}
    if(!mcp||(!trip&&!tripsOk)){say('Tes trajets ne sont pas encore chargés. Réessaie dans un instant.');return}
    if(!trip&&old?.trace&&!$('tc-go').dataset.sure){$('tc-go').dataset.sure=1;$('tc-go').textContent='Remplacer l’ancien tracé';say('Ce trajet a déjà un tracé. Touche encore pour le remplacer.');return}
    $('tc-go').disabled=true;
    try{
      if(!url){const x=await call('notion-create-pages',{parent:{data_source_id:DS},pages:[{properties:{Trajet:name,Statut:'Terminé',Usage:'Personnel','Moyen de transport':'Autopartage','date:Dates:start':first,'date:Dates:end':last,'date:Dates:is_datetime':1}}],allow_async:false});url=made=norm(x.pages[0].url)}
      const k=await PONT.traces.garder(pid(url),trace);
      PONT.oublierPartage();$('tc').close();go('trajets');say(`Tracé enregistré : ${fr(k)} km en voiture.`);await loadTrips();
    }catch(e){say('Tracé pas enregistré : '+why(e)+'. Rien n’est perdu, réessaie.',12000)}
    $('tc-go').disabled=false;
  };
  delete $('tc-go').dataset.sure;$('tc-c').open=false;paintTrace();$('tc').showModal();$('tc').scrollTop=0;
}
$('tc-p').onchange=e=>{trace.parties[+e.target.dataset.i].pied=!e.target.checked;paintTrace()};
$('tc-x').onclick=()=>$('tc').close();$('tc').addEventListener('close',()=>{tripsWait=null});
$('t-trace').onclick=()=>$('t-gpx').click();$('t-gpx').onchange=e=>{const f=[...e.target.files];e.target.value='';if(f.length)gotTrace(f)};
$('pg-x').onclick=()=>$('pg').close();$('pg').addEventListener('close',()=>{tripsWait=null});

/* bilan */
const REP={preset:'tout',from:'',to:'',name:'',intro:'',good:'',end:'',detail:false,trips:{},items:{},pics:{},edits:{}};
let rep={...REP},repDb=false,repT=0,repBusy=Promise.resolve();
const RT=['name','intro','good','end'];
const ymd=d=>local(d).slice(0,10), dstr=(s,o)=>day(s+'T12:00',o||{day:'numeric',month:'long',year:'numeric'}), fr=n=>(Math.round(n*100)/100).toLocaleString('fr-FR');
const tday=t=>t.start?ymd(t.start):'';
function period(){
  const now=new Date(),t=ymd(now.toISOString());if(!rep.preset)return;
  rep.to=t;if(rep.preset==='mois')rep.from=t.slice(0,8)+'01';
  else{const first=trips.filter(x=>x.Statut!=='Annulé').map(tday).filter(d=>d&&d<=t).sort()[0];const b=new Date(now);b.setDate(b.getDate()-14);rep.from=rep.preset==='tout'&&first?first:ymd(b.toISOString())}
}
const inP=d=>d&&d>=rep.from&&d<=rep.to;
const cand=()=>trips.filter(t=>t.Statut!=='Annulé'&&inP(tday(t))).sort((a,b)=>a.start.localeCompare(b.start));
const isOn=t=>rep.trips[pid(t.url)]??(!ahead(t)&&isAuto(t)&&t.Usage!=='Professionnel');
function items(){
  const L=[];for(const t of trips){if(t.Statut==='Annulé'||!inP(tday(t)))continue;const a=(t['Remarques / incidents']||'').trim(),b=(t["Piste d'amélioration"]||'').trim();if(a||b)L.push({k:'t'+pid(t.url),d:tday(t),a,b,ph:[]})}
  for(const n of notes)if(['souci','astuce','question','note','recharge'].includes(type(n.type))&&(n.text||n.photos?.length)&&inP(ymd(n.at)))L.push({k:'n'+n.id,d:ymd(n.at),a:(n.text||nom(n.type)).trim(),b:'',l:nom(n.type),ph:(n.photos||[])});
  return L.sort((x,y)=>x.d.localeCompare(y.d));
}
const raw=i=>i.a&&i.b?i.a+'\nProposition : '+i.b:i.a||'Proposition : '+i.b;
const MO=['Renoncé au trajet','Pris les transports en commun','Pris le train','Pris le scooter','Loué une autre voiture','Pris un taxi ou VTC','Autre'];
const count=(T,k)=>Object.entries(T.reduce((o,t)=>{if(t[k])o[t[k]]=(o[t[k]]||0)+1;return o},{})).sort((a,b)=>b[1]-a[1]);
function model(){
  const T=cand().filter(isOn),B=[{t:'title',text:'Bilan d’autopartage',sub:(rep.name.trim()?rep.name.trim()+', du ':'Du ')+dstr(rep.from)+' au '+dstr(rep.to)}];
  if(rep.intro.trim())B.push({t:'p',text:rep.intro.trim()});
  if(T.length){
    const has=k=>f=>f.filter(t=>t[k]!=null),sum=(L,k)=>L.some(t=>t[k]!=null)?L.reduce((s,t)=>s+(t[k]||0),0):null;
    const kms=L=>L.some(t=>km(t)!=null)?L.reduce((s,t)=>s+(km(t)||0),0):null,pay=L=>{const a=sum(L,'Péages (€)'),b=sum(L,'Coût recharges (€)');return a==null&&b==null?null:(a||0)+(b||0)};
    const avg=L=>{const x=has('Note /5')(L);return x.length?x.reduce((s,t)=>s+t['Note /5'],0)/x.length:null};
    const kn=T.filter(t=>km(t)!=null).length;
    const R=[['Utilisations',L=>L.length],['Jours facturés',L=>sum(L,'Jours facturés')],['Kilomètres'+(kn&&kn<T.length?` (connus pour ${kn} trajet${kn>1?'s':''} sur ${T.length})`:''),kms],['Essence ou hybride (utilisations)',L=>L.filter(isAlt).length],['Recharges et péages payés (€)',pay],['Coût évité, estimation (€)',L=>sum(L,'Coût évité (€)')],['Note moyenne sur 5',avg]];
    const ms=[...new Set(T.map(t=>tday(t).slice(0,7)))],many=ms.length>1&&ms.length<5,cell=(f,L)=>{const v=f(L);return v==null?'':fr(v)};
    B.push({t:'h',text:'Mon usage en chiffres'},{t:'table',num:true,w:many?[2.4,...ms.map(()=>1),1]:[3,1],head:['',...(many?ms.map(m=>dstr(m+'-15',{month:'short',year:'2-digit'})):[]),'Total'],
      rows:R.filter(([,f])=>f(T)!=null).map(([l,f])=>[l,...(many?ms.map(m=>cell(f,T.filter(t=>tday(t).startsWith(m)))):[]),cell(f,T)])});
    const s=count(T,'Sans cette voiture'),m=count(T,'Motif');
    if(s.length)B.push({t:'h',text:'Sans cette voiture, j’aurais…'},{t:'bars',rows:s});
    if(m.length)B.push({t:'h',text:'Motifs des trajets'},{t:'bars',rows:m});
    if(rep.detail)B.push({t:'h',text:'Liste des trajets'},{t:'table',w:[1.1,2.6,1.3,.8],head:['Date','Trajet','Motif','Km'],rows:T.map(t=>[dstr(tday(t),{day:'numeric',month:'short'}),t.Trajet||'Sans nom',t.Motif||'',km(t)!=null?fr(km(t)):''])});
  }else B.push({t:'p',text:'Aucun trajet compté sur cette période.'});
  const g=rep.good.split('\n').map(x=>x.trim()).filter(Boolean);if(g.length)B.push({t:'h',text:'Ce qui a bien marché'},...g.map(text=>({t:'li',text})));
  const I=items().filter(i=>rep.items[i.k]);
  if(I.length){B.push({t:'h',text:'Remarques et propositions'});for(const i of I){B.push({t:'li',text:dstr(i.d,{day:'numeric',month:'long'})+' : '+(rep.edits[i.k]?.trim()||raw(i))});if(rep.pics[i.k]&&i.ph.length)B.push({t:'pics',ph:i.ph})}}
  if(rep.end.trim())B.push({t:'h',text:'Pour conclure'},{t:'p',text:rep.end.trim()});
  return B;
}
function preview(){
  $('paper').innerHTML=model().map(b=>b.t==='title'?`<div><h2>${esc(b.text)}</h2><p class="mute">${esc(b.sub)}</p></div>`:b.t==='h'?`<h3>${esc(b.text)}</h3>`:b.t==='p'?`<p>${esc(b.text)}</p>`:b.t==='li'?`<p>• ${esc(b.text)}</p>`:
    b.t==='table'?`<table class="${b.num?'num':''}"><tr>${b.head.map(h=>`<th>${esc(h)}</th>`).join('')}</tr>${b.rows.map(r=>`<tr>${r.map(c=>`<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table>`:
    b.t==='bars'?b.rows.map(([l,n])=>`<div class="b"><span>${esc(l)}</span><i style="width:${n/b.rows[0][1]*100}%"></i><span>${n}</span></div>`).join(''):
    `<div class="pics">${b.ph.map(p=>`<img loading="lazy" src="${blob(p.thumb||p.id)}" alt="Photo jointe">`).join('')}</div>`).join('')+`<p class="mute" style="font-size:13px;margin-top:16px">${FOOT}</p>`;
}
const FOOT='Bilan personnel, tenu par l’usager. Document non officiel.';
function renderRep(texts=true){
  period();$('r-from').value=rep.from;$('r-to').value=rep.to;for(const b of $('r-pre').children){const on=b.dataset.p===rep.preset;b.setAttribute('aria-pressed',on);b.className=on?'main':''}
  if(texts)for(const k of RT)if(document.activeElement!==$('r-'+k))$('r-'+k).value=rep[k];$('r-detail').checked=rep.detail;
  const C=cand(),I=items(),nd=trips.filter(t=>!t.start&&t.Statut!=='Annulé').length,nk=C.filter(t=>isOn(t)&&km(t)==null).length;
  $('r-tn').textContent=(!tripsOk?'Les trajets de Notion ne sont pas encore chargés.':C.length?'':'Aucun trajet sur cette période.')+(nk?` Kilomètres manquants pour ${nk} trajet${nk>1?'s':''} : complète-les dans « Trajets ».`:'')+(nd?` ${nd} trajet${nd>1?'s':''} sans date, donc non compté${nd>1?'s':''}.`:'');
  $('r-trips').innerHTML=C.map((t,i)=>`<label><input type="checkbox" id="rt-${i}" data-k="${esc(pid(t.url))}" ${isOn(t)?'checked':''}><span><b>${esc(t.Trajet||'Sans nom')}</b><br>${esc(dstr(tday(t),{day:'numeric',month:'long'}))}${ahead(t)?`, encore « ${esc(t.Statut)} »`:''}${isAuto(t)?'':', '+esc(t['Moyen de transport'].toLowerCase())}${t.Usage==='Professionnel'?', professionnel':''}</span></label>`).join('');
  $('r-in').textContent=I.length?'Rien n’est coché d’avance : coche ce que tu veux partager.':'Aucune remarque sur cette période. Elles viennent de tes notes et de tes trajets.';
  $('r-items').innerHTML=I.map((x,i)=>`<label><input type="checkbox" id="ri-${i}" data-k="${esc(x.k)}" ${rep.items[x.k]?'checked':''}><span><b>${esc(dstr(x.d,{day:'numeric',month:'short'}))}${x.l?', '+esc(x.l):''}</b><br>${esc([x.a,x.b&&'Proposition : '+x.b].filter(Boolean).join(' '))}</span></label>`+(rep.items[x.k]?`<label class="sub" style="display:block;font-size:15px">Texte dans le bilan<textarea id="re-${i}" data-e="${esc(x.k)}" style="min-height:84px">${esc(rep.edits[x.k]?.trim()||raw(x))}</textarea></label>`:'')+(x.ph.length&&rep.items[x.k]?`<label class="sub"><input type="checkbox" id="rp-${i}" data-p="${esc(x.k)}" ${rep.pics[x.k]?'checked':''}><span>Joindre ${x.ph.length>1?'les '+x.ph.length+' photos':'la photo'}</span></label>`:'')).join('');
  preview();
}
function saveRep(){keep();clearTimeout(repT);if(!db||!repDb)return;repT=setTimeout(()=>{repT=0;const d=JSON.parse(JSON.stringify(rep));repBusy=repBusy.then(()=>db.doc('reglages/bilan').set(d)).catch(e=>say('Bilan pas enregistré : '+why(e)))},900)}
$('r-pre').onclick=e=>{const b=e.target.closest('button');if(b){rep.preset=b.dataset.p;renderRep();saveRep()}};
for(const k of ['from','to'])$('r-'+k).onchange=e=>{if(!e.target.value)return;rep.preset=null;rep[k]=e.target.value;if(rep.from>rep.to)rep[k==='from'?'to':'from']=e.target.value;renderRep();saveRep()};
for(const k of RT)$('r-'+k).oninput=e=>{rep[k]=e.target.value;preview();saveRep()};
$('rf').onsubmit=e=>e.preventDefault();
$('r-items').addEventListener('input',e=>{const k=e.target.dataset.e;if(k){rep.edits={...rep.edits,[k]:e.target.value};preview();saveRep()}});
$('rf').addEventListener('change',e=>{const x=e.target;if(x.type!=='checkbox')return;
  if(x.id==='r-detail')rep.detail=x.checked;else if(x.dataset.p)rep.pics={...rep.pics,[x.dataset.p]:x.checked};else if(x.id.startsWith('rt-'))rep.trips={...rep.trips,[x.dataset.k]:x.checked};else{rep.items={...rep.items,[x.dataset.k]:x.checked};if(!x.checked)rep.pics={...rep.pics,[x.dataset.k]:false}}
  const id=x.id;renderRep(false);$(id)?.focus({preventScroll:true});saveRep()});
let pdfJob=null;
const loadPdf=()=>pdfJob??=new Promise((ok,no)=>{if(window.jspdf)return ok(window.jspdf.jsPDF);const x=document.createElement('script');x.src='jspdf.umd.min.js';x.onload=()=>ok(window.jspdf.jsPDF);x.onerror=()=>{pdfJob=null;x.remove();no(new Error('le module PDF ne se charge pas, vérifie le réseau'))};document.head.append(x)});
/* Helvetica du PDF : alphabet latin seulement */
const lat=s=>String(s).replace(/[\u202f\u2009]/g,'\u00a0').normalize('NFC').replace(/[^\n\u0020-\u007e\u00a0-\u00ff€‚„…‘’“”•–—œŒŠšŽžŸ™]/gu,'');
async function makePdf(){
  const J=await loadPdf(),d=new J({unit:'mm',format:'a4',compress:true}),X=18,W=174,END=276;let y=20;
  d.setProperties({title:'Bilan d’autopartage',subject:'',author:lat(rep.name.trim()),creator:'Carnet d’autopartage'});d.setLanguage('fr');
  const font=(b,z,c='#15181b')=>{d.setFont('helvetica',b?'bold':'normal');d.setFontSize(z);d.setTextColor(c)},room=h=>{if(y+h>END){d.addPage();y=20}};
  const para=(t,x,w,z=11,lh=5.4)=>{for(const l of d.splitTextToSize(lat(t),w)){room(lh);d.text(l,x,y+4);y+=lh}};
  for(const b of model()){
    if(b.t==='title'){d.setFillColor('#0b4ea2');d.rect(0,0,210,7,'F');font(1,24);d.text(lat(b.text),X,y+7);y+=13;font(0,12,'#4d565e');para(b.sub,X,W,12,6);y+=5}
    else if(b.t==='h'){room(26);y+=5;font(1,14,'#0b4ea2');d.text(lat(b.text),X,y+5);y+=9.5}
    else if(b.t==='p'){font(0,11);para(b.text,X,W);y+=3}
    else if(b.t==='li'){font(0,11);room(6);d.text('•',X,y+4);para(b.text,X+5,W-5);y+=2}
    else if(b.t==='bars'){const mx=b.rows[0][1];for(const [l,n] of b.rows){room(7);font(0,11);d.text(lat(l),X,y+4.6);d.setFillColor('#0b4ea2');d.rect(X+72,y+1.2,86*n/mx,4,'F');font(1,11);d.text(String(n),X+W,y+4.6,{align:'right'});y+=7}y+=2}
    else if(b.t==='table'){const tot=b.w.reduce((a,c)=>a+c),w=b.w.map(c=>c/tot*W);
      const line=(r,h)=>{font(h,10.5);const L=r.map((c,i)=>d.splitTextToSize(lat(c),w[i]-3)),H=Math.max(...L.map(l=>l.length))*4.8+3;if(y+H>END){d.addPage();y=20;if(!h)line(b.head,1);font(h,10.5)}
        let x=X;L.forEach((l,i)=>{const R=b.num&&i;l.forEach((t,k)=>d.text(t,R?x+w[i]:x,y+4.6+k*4.8,R?{align:'right'}:undefined));x+=w[i]});y+=H;d.setDrawColor('#c9ced2');d.setLineWidth(.2);d.line(X,y,X+W,y);y+=.6};
      line(b.head,1);b.rows.forEach(r=>line(r,0));y+=3}
    else if(b.t==='pics'){for(let i=0;i<b.ph.length;i+=2){const row=[];for(const p of b.ph.slice(i,i+2)){const r=await fetch(blob(p.id));if(!r.ok)throw new Error('une photo est introuvable');const f=await small(await r.blob(),1200,.78),u=new Uint8Array(await f.arrayBuffer()),q=d.getImageProperties(u),k=Math.min(84/q.width,90/q.height);row.push([u,q.width*k,q.height*k])}
      const H=Math.max(...row.map(r=>r[2]));room(H+4);row.forEach((r,k)=>d.addImage(r[0],'JPEG',X+k*90,y,r[1],r[2]));y+=H+4}}
  }
  const N=d.getNumberOfPages();for(let i=1;i<=N;i++){d.setPage(i);font(0,9,'#4d565e');d.text(FOOT,X,288);d.text(`Page ${i} sur ${N}`,X+W,288,{align:'right'})}
  return d.output('blob');
}
const rst=t=>{$('r-st').hidden=!t;$('r-st').textContent=t;$('r-st').style.whiteSpace=''};
$('r-pdf').onclick=async()=>{
  if(!downloads){rst('Le téléchargement n’est pas possible ici. Ouvre le carnet dans Chrome.');return}
  $('r-pdf').disabled=true;$('r-pdf').textContent='Préparation du PDF…';rst('');
  try{const f=await makePdf();await downloads.save({filename:`bilan-autopartage-${rep.from}-au-${rep.to}.pdf`,data:f});
    const mo=f.size/1048576;rst(`PDF téléchargé (${mo<.1?'moins de 0,1':fr(Math.round(mo*10)/10)} Mo). Relis-le, puis joins-le à ton mail.${mo>15?' Il est lourd pour un mail : retire des photos.':''}`)}
  catch(e){rst(e?.code==='declined'?'Téléchargement annulé.':e?.code==='host_unavailable'?'L’application ne peut pas enregistrer de fichier. Ouvre le carnet dans Chrome.':'PDF pas créé : '+why(e))}
  $('r-pdf').disabled=false;$('r-pdf').textContent='Télécharger le PDF';
};
$('r-copy').onclick=async()=>{
  const T=cand().filter(isOn),k=T.reduce((s,t)=>s+(km(t)||0),0);
  const t=`Bonjour,\n\nVous trouverez en pièce jointe mon bilan d’autopartage, du ${dstr(rep.from)} au ${dstr(rep.to)}${T.length?` : ${T.length} trajet${T.length>1?'s':''}${k?` et ${fr(k)} km notés`:''}`:''}.\n\nJe reste disponible pour en parler par téléphone.\n\nBonne journée,${rep.name.trim()?'\n'+rep.name.trim():''}`;
  try{await navigator.clipboard.writeText(t);say('Texte copié. Colle-le dans ton mail et ajoute le PDF.')}catch{rst(t);$('r-st').style.whiteSpace='pre-wrap';say('Copie refusée : le texte est affiché au-dessus de l’aperçu.')}
};

/* noter un trajet déjà fait : un geste sur un trajet habituel, ou une phrase */
let usual=[],quickOn=false,quickKey='',quickLast=null;
function paintQuick(){
  $('th').hidden=!tripsOk;usual=PONT.phrase.habituels(trips);
  $('th-l').innerHTML=usual.map((t,i)=>`<button type="button" data-i="${i}">${esc(t.Trajet)}${t['Km prévus']!=null?`<small>${fr(t['Km prévus'])} km</small>`:''}</button>`).join('');
  $('th-h').textContent=usual.length?'Touche un trajet habituel pour le noter aujourd’hui, ou dis-le en une phrase.':'Dis ou écris le trajet en une phrase. Coche « Trajet habituel » dans sa fiche pour le noter ensuite en un geste.';
}
const quickSay=(t,ok)=>{$('th-ok').hidden=!t;$('th-r').textContent=t;$('th-undo').hidden=$('th-edit').hidden=!ok};
async function quick(model,jour,vals){
  if(quickOn)return;const p=PONT.phrase.refaire(model,jour,vals),key=jour+p.Trajet,quand=jour===ymd(new Date().toISOString())?'aujourd’hui':'le '+day(jour,{weekday:'long',day:'numeric',month:'long'});
  if(quickKey!==key&&trips.some(t=>t.Statut!=='Annulé'&&t.Trajet===p.Trajet&&tday(t)===jour)){quickKey=key;quickSay(`« ${p.Trajet} » est déjà là ${quand}. Recommence pour le noter une deuxième fois.`);return}
  quickOn=true;quickKey='';quickSay('Envoi à Notion…');for(const b of $('th').querySelectorAll('button'))b.disabled=true;
  try{const x=await call('notion-create-pages',{parent:{data_source_id:DS},pages:[{properties:p}],allow_async:false});quickLast=norm(x.pages[0].url);$('th-t').value='';
    quickSay(['Noté : '+p.Trajet,quand,p['Km prévus']!=null&&fr(p['Km prévus'])+' km',genre(p),p['Moyen de transport']].filter(Boolean).join(', ')+'.',true);await loadTrips()}
  catch(e){await loadTrips();quickSay('Notion n’a pas confirmé : '+why(e)+'. Regarde dans la liste avant de recommencer.')}
  quickOn=false;for(const b of $('th').querySelectorAll('button'))b.disabled=false;
}
$('th-l').onclick=e=>{const b=e.target.closest('button');if(b)quick(usual[+b.dataset.i],ymd(new Date().toISOString()))};
$('th').onsubmit=e=>{e.preventDefault();
  const x=PONT.phrase.lirePhrase($('th-t').value,{habituels:usual});
  if(!x){say('Écris par exemple : formation hier, 24 km en scooter.');$('th-t').focus();return}
  if(x.habituel&&!x.avenir){quick(x.habituel,x.jour,x.valeurs);return}
  /* rien de sûr : la fiche s'ouvre déjà remplie, et rien n'est enregistré avant son accord */
  const v={...(x.habituel?PONT.phrase.refaire(x.habituel,x.jour,x.valeurs):{'Moyen de transport':'',...x.valeurs}),Statut:x.avenir?'Prévu':'Terminé',start:x.jour+'T00:00'};
  if(v['Km prévus']!=null)v['Km prévus']=String(v['Km prévus']).replace('.',',');if(v['Durée prévue (min)']!=null)v['Durée prévue (min)']=hm(v['Durée prévue (min)']);
  openTrip(null,v);$('th-t').value='';quickSay('')};
$('th-undo').onclick=async()=>{if(!quickLast||quickOn)return;$('th-undo').disabled=true;
  try{await call('notion-update-page',{page_id:pid(quickLast),command:'update_properties',allow_async:false,properties:{Statut:'Annulé'}});quickLast=null;quickSay('Annulé : ce trajet ne compte pas.');await loadTrips()}catch(e){say('Pas annulé : '+why(e)+'.')}$('th-undo').disabled=false};
$('th-edit').onclick=()=>{const t=trips.find(x=>x.url===quickLast);if(t)openTrip(t)};

/* dictée : un seul micro, pour la note ou pour la phrase d'un trajet */
const use=n=>PONT.use(n)??Promise.resolve(null);
use('dictation').then(d=>{
  if(!d)return;let on=false,to='mic',got=false;const M=['mic','th-mic'],live=()=>$(to==='mic'?'live':'th-live');
  for(const m of M){$(m).hidden=false;$(m).onclick=()=>{if(on){d.stop().catch(()=>{});return}to=m;got=false;d.start().catch(e=>{if(e?.code==='not_granted')for(const x of M)$(x).hidden=true;say('Micro indisponible : utilise le micro de ton clavier.')})}}
  d.onPartial(({text})=>{live().hidden=!text;live().textContent=text||''});
  d.onFinal(({text})=>{live().hidden=true;const t=(text||'').trim();if(!t)return;
    if(to==='th-mic'){$('th-t').value=($('th-t').value.trim()+' '+t).trim();got=true}
    else if(!sending){$('text').value=draft.text=(draft.text.trim()?draft.text.trim()+' ':'')+t;keep()}});
  d.onState(({state})=>{on=state==='listening';for(const m of M){const a=on&&m===to;$(m).setAttribute('aria-pressed',a);$(m).textContent=a?'Arrêter':'Dicter'}
    if(!on){live().hidden=true;if(got){got=false;$('th').requestSubmit()}}});
}).catch(()=>{});

/* démarrage */
async function start(data){
  let s=data?.draft?data:null;if(!s)try{s=JSON.parse(localStorage.getItem('carnet-brouillon'))}catch{}
  if(s?.draft){draft={...blank(),...s.draft};gone=s.gone||[]}
  if(data?.rep)rep={...REP,...data.rep};
  fill();show();renderLib();
  use('downloads').then(d=>{downloads=d}).catch(()=>{});
  use('assets').then(a=>{assets=a});
  use('mcp').then(m=>{mcp=m;if(m)loadTrips();else $('t-state').textContent='Notion n’est pas connecté. Rouvre le carnet.'}).catch(()=>{});
  if(data?.tripForm){const f=data.tripForm;f.url?0:openTrip(null,f.vals)}
  const late=setTimeout(()=>{$('state').hidden=false;$('state').textContent='Tes notes ne répondent pas encore. Vérifie le réseau, elles s’afficheront dès que possible.'},10000);
  db=await use('db').catch(()=>null);
  if(!db){clearTimeout(late);$('state').textContent='Le carnet n’est pas accessible. Rouvre-le.';return}
  /* Claude peut préparer les textes du bilan : ils arrivent ici sans recharger */
  let first=!!data?.rep||RT.some(k=>rep[k]);
  db.doc('reglages/bilan').onSnapshot(x=>{
    repDb=true;const typing=document.activeElement?.closest?.('#rf')&&/TEXTAREA|INPUT/.test(document.activeElement.tagName)&&document.activeElement.type!=='checkbox';
    if(x.exists&&!repT&&!typing&&!first&&!x.metadata.hasPendingWrites){const n={...REP,...JSON.parse(JSON.stringify(x.data()))};if(JSON.stringify(n)!==JSON.stringify(rep)){rep=n;if(!$('v-rap').hidden)renderRep()}}first=false;
  },()=>{});
  db.collection('notes').orderBy('at','desc').limit(1000).onSnapshot(sn=>{
    notes=sn.docs.map(d=>{const x=d.data();return{...x,photos:x.photos||[],at:x.at||'',trip:norm(x.trip),id:d.id}});if(!sn.metadata.fromCache){clearTimeout(late);ready=true}if(notes.length)$('state').hidden=true;renderLib();renderTrips();if(!$('v-rap').hidden)renderRep();
  },e=>{clearTimeout(late);$('state').hidden=false;$('state').textContent='Connexion au carnet perdue ('+why(e)+'). Recharge la page.'});
}
start({});received().catch(e=>say('Partage illisible : '+why(e)));
}
