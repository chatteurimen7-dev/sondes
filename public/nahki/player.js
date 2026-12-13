import {$,el,button,report,get,put,installPack,photo,audioURL,playSequence,stop,catalog} from './shared.js';
import {draftFrom,phases,names,minutes} from './core.js';
const stage=$('#stage'),preview=new URLSearchParams(location.search).has('preview');
let lesson,progress,queue,idx,passed=false,attempt=[],rec=null,stream=null,own=null;
const pb=key=>playSequence([audioURL(lesson,'fr',key)]);
const tell=(keys,lang='fr')=>playSequence(keys.map(k=>audioURL(lesson,lang,k)));
function safe(p){p.catch(e=>report(e.message));}
function cleanup(){
 stop();if(rec?.state==='recording')rec.stop();stream?.getTracks().forEach(t=>t.stop());stream=null;rec=null;if(own){URL.revokeObjectURL(own);own=null;}
}
const storage=()=> (preview?'preview:':'progress:')+lesson.id;
async function save(){await put(storage(),progress);}
function figure(id,cls='scene'){const im=el('img');im.className=cls;im.src=photo(lesson,id);im.alt='Scène de la rencontre';return im;}
function tool(label,icon,fn){const b=button(icon,fn,'round');b.setAttribute('aria-label',label);b.title=label;return b;}
function demo(){
 const p={id:'exemple',lines:names.map((text,i)=>({id:'demo'+i,text,state:'confirmed'}))};
 const l=draftFrom([p]);l.id='demo-v1';return l;
}
async function home(){
 cleanup();stage.replaceChildren();stage.className='hero';
 const lib=await get('library')||[];
 lesson=preview?(await get('prep'))?.draft||demo():lib.length?await get('lesson:'+lib[0].id):null;
 if(!lesson){
 stage.append(el('p','SE PRÉSENTER ET SALUER','eyebrow'),el('h1','Une rencontre'),figureHome(),el('p','Aucune séance publiée sur cet appareil.'));
 const link=el('a','Essayer le parcours français · aperçu Imen');link.href='?preview=1';stage.append(link);
 }else{
 stage.append(el('p',preview?'APERÇU IMEN · BROUILLON':'MES COURS','eyebrow'),el('h1',lesson.title));
 const image=figure(lesson.concepts[0].scene??0,'heroimg');stage.append(image);
 const resume=await get(storage());
 stage.append(button(resume&&!resume.complete?'▶  Reprendre':'▶  Commencer',()=>begin(false),'primary big'));
 if(resume&&Object.values(resume.stats).some(x=>x.errors>0))stage.append(button('↻  Réviser',()=>begin(true)));
 if(preview){const a=el('a','Retour à la préparation');a.href='preparation.html';stage.append(el('p'),a);}
 else if(lib.length>1){const menu=el('select');for(const row of lib)menu.append(new Option(row.title,row.id));menu.onchange=async()=>{lesson=await get('lesson:'+menu.value);await begin(false);};stage.append(menu);}
 }
 if(!preview){const d=el('details');d.append(el('summary','Transférer une séance · Imen'));const f=el('input');f.type='file';f.accept='.sondes,application/json';f.onchange=async()=>{try{const file=f.files[0];if(!file)return;if(file.size>100*1024*1024)throw Error('Paquet trop volumineux');await installPack(JSON.parse(await file.text()));await home();report('Séance disponible sur cet appareil.');}catch(e){report(e.message);}};d.append(f);stage.append(d);}
}
function figureHome(){const im=el('img');im.src='photos/0.jpg';im.alt='Deux voisines qui se saluent';im.className='heroimg';return im;}
async function begin(review){
 progress=(await get(storage()))||{pos:0,complete:false,stats:{}};
 queue=review?lesson.acts.map((a,i)=>progress.stats[a.id]?.errors?i:-1).filter(i=>i>=0):lesson.acts.map((a,i)=>i);
 if(!queue.length)return home();
 idx=review?0:progress.complete?0:Math.min(progress.pos,queue.length-1);
 if(!review)progress.complete=false;progress.reviewing=review;await save();show();safe(instruction('fr',1,['start']));
}
const active=()=>lesson.acts[queue[idx]];
const concept=id=>lesson.concepts.find(c=>c.id===id);
function instruction(lang='fr',rate=1,prefix=[]){
 const a=active(),c=concept(a.source);
 let keys=[...prefix,a.prompt];
 if(a.type==='choice')keys.push(c.audio);
 if(a.type==='dialogue'||(a.type==='speak'&&a.prompt==='speak'))keys.push(c.dialogue);
 if(a.type==='letter')keys.push('name');
 return playSequence(keys.map(k=>audioURL(lesson,lang,k)),rate);
}
async function result(ok){
 const a=active();const stat=progress.stats[a.id]??={errors:0,success:0,practice:0};
 if(ok){stat.success++;passed=true;}else{stat.errors++;attempt=[];}
 await save();show(false);
 safe(tell(ok?['ok']:['retry',...(a.type==='choice'?[concept(a.source).audio]:[a.prompt])]));
}
async function advance(){
 const a=active();const stat=progress.stats[a.id]??={errors:0,success:0,practice:0};
 if(!['choice','letter','situation','order'].includes(a.type))stat.practice++;
 cleanup();
 if(idx+1===queue.length){
 if(!progress.reviewing){progress.complete=true;progress.pos=0;}
 await save();stage.replaceChildren(el('h1','À bientôt, Sondes'),figure(2),button('⌂',home,'primary big'));
 if(Object.values(progress.stats).some(x=>x.errors>0))stage.append(button('↻  Réviser',()=>begin(true)));safe(pb('done'));return;
 }
 idx++;if(!progress.reviewing)progress.pos=queue[idx];await save();show();safe(instruction());
}
function trace(container){
 const box=el('div',null,'tracebox');box.append(el('span','S'));
 const canvas=el('canvas');canvas.width=400;canvas.height=320;box.append(canvas);container.append(box);
 const ctx=canvas.getContext('2d');ctx.strokeStyle='#226b58';ctx.lineWidth=7;ctx.lineCap='round';let length=0,last=null;
 const point=e=>{const r=canvas.getBoundingClientRect();return [(e.clientX-r.left)*400/r.width,(e.clientY-r.top)*320/r.height];};
 canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);last=point(e);ctx.beginPath();ctx.moveTo(...last);};
 canvas.onpointermove=e=>{if(!last)return;const p=point(e);length+=Math.hypot(p[0]-last[0],p[1]-last[1]);ctx.lineTo(...p);ctx.stroke();last=p;};
 canvas.onpointerup=()=>{last=null;if(length>40){passed=true;$('#next').hidden=false;}};
 container.append(button('↺',()=>{length=0;ctx.clearRect(0,0,400,320);passed=false;$('#next').hidden=true;}));
}
async function microphone(b,relisten){
 if(rec?.state==='recording'){rec.stop();return;}
 stream=await navigator.mediaDevices.getUserMedia({audio:true});
 const r=new MediaRecorder(stream),pieces=[],tracks=stream.getTracks(),token=active().id;rec=r;
 r.ondataavailable=e=>pieces.push(e.data);
 r.onstop=()=>{tracks.forEach(t=>t.stop());if(!stage.contains(b)||active().id!==token)return;if(own)URL.revokeObjectURL(own);own=URL.createObjectURL(new Blob(pieces,{type:r.mimeType}));relisten.hidden=false;b.textContent='🎙';};r.start();b.textContent='⏹';
}
function show(reset=true){
 if(reset){passed=false;attempt=[];}
 stage.className='player';stage.replaceChildren();
 const a=active(),c=concept(a.source),bar=el('div',null,'progress');
 phases.forEach((p,i)=>bar.append(el('i',null,i<=a.phase?'on':'')));stage.append(bar,el('small',(idx+1)+' / '+queue.length+' · '+minutes[a.phase]+' min indicatives'),el('h2',phases[a.phase]));
 const tools=el('div',null,'tools');tools.append(tool('Réécouter','🔊',()=>instruction()));
 tools.append(tool('Réécouter lentement','🐢',()=>instruction('fr',0.78)));
 const tn=audioURL(lesson,'tn',a.prompt);if(tn)tools.append(tool('Aide en tunisien','🇹🇳',()=>instruction('tn')));else if(preview)tools.append(el('small','Derja à compléter'));
 tools.append(tool('Pause','Ⅱ',async()=>{cleanup();await save();await home();}));stage.append(tools);
 if(['choice','situation','order'].includes(a.type)){
 if(a.type==='situation')stage.append(figure(a.photo??c.scene));
 const choices=el('div',null,'choices');let ids=[...a.choices];if(a.type==='order')ids.reverse();
 ids.forEach(id=>{const v=concept(id),b=button('',async()=>{
 if(passed)return;
 if(a.type==='order'){const next=a.choices[attempt.length];if(id!==next)return result(false);attempt.push(id);b.disabled=true;if(attempt.length===ids.length)await result(true);else safe(pb(v.audio));return;}
 await result(id===a.answer);
 },'choice');b.setAttribute('aria-label',v.text);b.append(figure(v.scene??0));if(a.type==='situation'){
 const option=el('div',null,'response-option');
 const hear=button('🔊',()=>pb(v.audio));hear.setAttribute('aria-label','Écouter : '+v.text);
 option.append(b,hear);choices.append(option);
 }else choices.append(b);});stage.append(choices);
 }else if(a.type==='letter'){
 const g=el('div',null,'choices');for(const ch of ['M','S'])g.append(button(ch,()=>passed?null:result(ch==='S'),'letter'));stage.append(g);
 }else if(a.type==='trace'){trace(stage);}
 else{
 stage.append(figure(a.photo??c.scene??0));
 if(a.type==='speak'){
 const sound=button('▶  Modèle',()=>pb(c.audio));stage.append(sound);
 if(window.MediaRecorder&&navigator.mediaDevices?.getUserMedia){
 const hear=tool('Écouter mon essai','🎧',()=>playSequence([own]));hear.hidden=true;
 const mic=tool('Enregistrer ou arrêter','🎙',()=>microphone(mic,hear));stage.append(mic,hear);}
 }else stage.append(button('🔊  '+c.text,()=>pb(c.audio)));
 }
 const next=button('➜',advance,'primary big');next.id='next';next.setAttribute('aria-label','Continuer');next.hidden=!passed&&['choice','situation','order','letter','trace'].includes(a.type);stage.append(next);
}
await home();
if('serviceWorker' in navigator){navigator.serviceWorker.register('sw.js').catch(e=>report('Installation hors connexion indisponible : '+e.message));}
