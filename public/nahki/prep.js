import {$,el,button,report,get,put,urlData,asset,decode,download,catalog,photo,audioURL,playSequence,installPack} from './shared.js';
import {draftFrom,checkLesson,audioKeys,names,phases,minutes} from './core.js';
let state=await get('prep')||{pages:[],originals:{},draft:null,bank:{}};
const save=()=>put('prep',state);
let tab=0, busy=false;
const work=$('#work');
function note(t){work.append(el('p',t,'muted'));}
function input(type,accept,multiple,handler){
 const f=el('input');f.type=type;if(accept)f.accept=accept;f.multiple=multiple;
 f.onchange=async()=>{try{await handler([...f.files]);}catch(e){report(e.message)}finally{f.value='';}};return f;
}
function field(parent,title,value,handler){const label=el('label',title);const f=el('input');f.value=value;f.onchange=async()=>{try{await handler(f.value)}catch(e){report(e.message)}};label.append(f);parent.append(label);}
function makeLine(t){return {id:crypto.randomUUID(),raw:t,text:t,state:'review'};}
async function importFiles(files){
 if(busy)return;busy=true;try{
 for(const f of files){
 report('Lecture locale de '+f.name+'…');
 const ext=f.name.split('.').pop().toLowerCase();
 if(!['pdf','png','jpg','jpeg','docx'].includes(ext)||f.size>25*1024*1024)throw Error('Formats acceptés : PDF, DOCX, JPG ou PNG, 25 Mo par fichier.');
 const r=await fetch('/extract/'+ext,{method:'POST',body:f});
 if(!r.ok)throw Error('Import interrompu pour '+f.name+' : '+(await r.text()).slice(0,220));
 const pages=await r.json();const id=crypto.randomUUID();
 state.originals[id]={name:f.name,blob:f};
 pages.forEach((p,i)=>state.pages.push({id:crypto.randomUUID(),file:id,num:i+1,preview:p.preview,lines:p.lines.map(makeLine)}));
 await save();
 }report('Import enregistré. Comparez les passages aux originaux.');}
 finally{busy=false;render();}
}
async function archive(){
 const id=state.courseId||crypto.randomUUID();state.courseId=id;
 await put('course:'+id,state);
 const rows=await get('courses')||[];
 const name=state.draft?.title||Object.values(state.originals)[0]?.name||'Cours';
 await put('courses',[{id,name},...rows.filter(x=>x.id!==id)]);
}
function renderSources(){
 const switcher=el('details');switcher.append(el('summary','Mes dossiers de cours'));
 const saved=el('div');switcher.append(saved);work.append(switcher);
 if(state.pages.length)saved.append(button('Commencer un autre cours',async()=>{await archive();state={pages:[],originals:{},draft:null,bank:state.bank};await save();render();}));
 get('courses').then(rows=>{for(const r of rows||[])if(r.id!==state.courseId)saved.append(button(r.name,async()=>{if(state.pages.length)await archive();state=await get('course:'+r.id);await save();render();}));});
 work.append(el('h2','Importer un cours'),input('file','.pdf,.png,.jpg,.jpeg,.docx',true,importFiles));
 note('Les fichiers sont traités sur ce PC. Confirmez uniquement les passages lisibles. Les DOCX sont repérés par paragraphe.');
 state.pages.forEach((p,i)=>{
 const file=state.originals[p.file];const card=el('details');card.open=i===0;card.append(el('summary',(i+1)+' · '+file.name+' · page ou section '+p.num));
 const tools=el('div',null,'tools');
 tools.append(button('Original ↓',()=>download(file.blob,file.name)));
 for(const [delta,label] of [[-1,'↑'],[1,'↓']])if(state.pages[i+delta])tools.append(button(label,async()=>{[state.pages[i],state.pages[i+delta]]=[state.pages[i+delta],state.pages[i]];await save();render();}));
 card.append(tools);
 if(p.preview||file.blob.type.startsWith('image/')){const im=el('img');im.className='source';im.alt='Original de la page';if(p.preview)im.src=p.preview;else{const u=URL.createObjectURL(file.blob);im.onload=()=>URL.revokeObjectURL(u);im.src=u;}card.append(im);}
 for(const line of p.lines){
 const row=el('div',null,'passage');row.append(el('small','Reconnu : '+(line.raw||'—')));
 const t=el('textarea');t.value=line.text;t.rows=2;const st=el('div',line.state==='confirmed'?'Confirmé':line.state==='unreadable'?'Illisible':'À vérifier','state');
 t.oninput=async()=>{line.text=t.value;line.state='review';st.textContent='À vérifier';await save();};
 row.append(t,st,button('Confirmer',async()=>{if(!line.text.trim())throw Error('Passage vide');line.state='confirmed';await save();st.textContent='Confirmé';}),button('Illisible',async()=>{line.state='unreadable';await save();st.textContent='Illisible';}));card.append(row);
 }
 card.append(button('Ajouter un passage',async()=>{p.lines.push(makeLine(''));await save();render();}));
 work.append(card);
 });
 if(state.pages.length)work.append(button('Générer le brouillon',async()=>{if(state.draft&&!confirm('Remplacer le brouillon de travail ? Les séances publiées restent disponibles.'))return;state.draft=draftFrom(state.pages);applyBank();await save();tab=1;render();},'primary'));
}
function applyBank(){Object.assign(state.draft.media,state.bank);}
function sourceLabel(id){const p=state.pages.find(p=>p.lines.some(l=>l.id===id));return p?state.originals[p.file].name+' · page ou section '+p.num:'Source indisponible';}
function renderDraft(){
 const l=state.draft;if(!l){note('Confirmez les passages dans les originaux, puis générez un brouillon.');return;}
 field(work,'Titre de la séance',l.title,async v=>{l.title=v.trim()||'Ma séance';await save();});
 for(const c of l.concepts){
 const d=el('details');d.append(el('summary',c.text),el('p',sourceLabel(c.id),'muted'));
 const sel=el('select');sel.append(new Option('Choisir une scène',''));names.forEach((n,i)=>sel.append(new Option(n,String(i))));sel.value=typeof c.scene==='number'?String(c.scene):'';
 sel.onchange=async()=>{c.scene=sel.value===''?null:Number(sel.value);for(const a of l.acts.filter(a=>a.source===c.id))a.photo=c.scene;await save();};d.append(sel);
 d.append(el('label','Ou importer une photo de cette notion'),input('file','image/jpeg,image/png,image/webp',false,async([f])=>{if(!f)return;const id='photo'+c.id;l.photos[id]=await urlData(f);c.scene=id;l.acts.filter(a=>a.source===c.id).forEach(a=>a.photo=id);await save();report('Photo associée.');}));
 work.append(d);
 }
 phases.forEach((p,phase)=>{
 const card=el('details');card.append(el('summary',p+' · '+minutes[phase]+' min'));
 for(const a of l.acts.filter(a=>a.phase===phase)){
 const row=el('div',null,'card');const c=l.concepts.find(c=>c.id===a.source);row.append(el('strong',c.text+' · '+({choice:'Comprendre',speak:'Répondre',dialogue:'Dialogue',order:'Remettre en ordre',trace:'Tracer',letter:'Reconnaître le S',situation:'Mise en situation'})[a.type]));
 field(row,'Consigne française',(l.extra[a.prompt]||catalog[a.prompt]||[''])[0],async v=>{const key='instruction'+a.id;const tn=(l.extra[a.prompt]||catalog[a.prompt]||[])[1]||'';l.extra[key]=[v,tn];a.prompt=key;delete l.media['fr-'+key];delete l.media['tn-'+key];await save();});
 if(['choice','situation'].includes(a.type)){const s=el('select');for(const id of a.choices)s.append(new Option(l.concepts.find(c=>c.id===id).text,id));s.value=a.answer;s.onchange=async()=>{a.answer=s.value;await save();};row.append(el('label','Réponse attendue'),s);}
 row.append(el('small','Source : '+sourceLabel(a.source)));card.append(row);
 }work.append(card);
 });
 work.append(button('Essayer le brouillon',async()=>{await save();location.href='./?preview=1';}),button('Préparer les audios',()=>{tab=2;render();},'primary'));
}
async function setAudio(lang,key,file){
 const u=await urlData(file);await decode(u);
 const k=lang+'-'+key;state.draft.media[k]=u;
 if(catalog[key])state.bank[k]=u;
}
async function publish(){
 const l=structuredClone(state.draft);checkLesson(l,state.pages);
 const absent=[];for(const k of audioKeys(l))for(const lang of ['tn','fr'])if(!audioURL(l,lang,k)||(!l.media[lang+'-'+k]&&!catalog[k]))absent.push(lang+'-'+k);
 if(absent.length)throw Error('Publication bloquée · '+absent.length+' audio(s) à fournir : '+absent.slice(0,7).join(', '));
 for(const k of audioKeys(l))for(const lang of ['fr','tn'])l.media[lang+'-'+k]??=await asset(audioURL(l,lang,k));
 for(const id of new Set([...l.concepts.map(c=>c.scene),...l.acts.map(a=>a.photo)].filter(v=>v!=null)))l.photos[id]??=await asset(photo(l,id));
 l.id=crypto.randomUUID();await installPack(l);
 download(new Blob([JSON.stringify(l)],{type:'application/json'}),'seance-'+l.id+'.sondes');report('Séance publiée sur ce navigateur et paquet exporté.');
}
function renderAudio(){
 const l=state.draft;if(!l){note('Générez un brouillon pour préparer ses audios.');return;}
 work.append(el('h2','Voix et publication'));note('Importez les MP3 ou WAV par lot sous les noms tn-start.mp3, tn-choose.mp3… Chaque piste peut aussi être associée individuellement. Écoutez les fichiers avant publication.');
 const keys=audioKeys(l);
 work.append(button('Télécharger le texte à enregistrer',()=>download(new Blob([keys.map(k=>[k,...(l.extra[k]||catalog[k]||[l.concepts.find(c=>c.audio===k)?.text||'Dialogue à rédiger','À préparer'])].join(' | ')).join('\n')],{type:'text/plain;charset=utf-8'}),'voix-sondes.txt')));
 work.append(input('file','audio/*',true,async files=>{let count=0;for(const f of files){const m=f.name.match(/^(fr|tn)-(.+)\.[^.]+$/);if(m&&keys.includes(m[2])){await setAudio(m[1],m[2],f);await save();count++;}}render();report(count+' fichier(s) associé(s).');}));
 for(const k of keys){
 const d=el('details'),pair=l.extra[k]||catalog[k]||[l.concepts.find(c=>c.audio===k)?.text||'Dialogue à rédiger',''];
 const absent=['fr','tn'].filter(lang=>!l.media[lang+'-'+k]&&!(lang==='fr'&&catalog[k]&&!l.extra[k]));
 d.append(el('summary',k+' · '+(absent.length?'à fournir : '+absent.join(', '):'disponible')),el('p',pair[0]),el('p',pair[1]));
 if(!catalog[k])for(const [i,lang] of ['fr','tn'].entries())field(d,'Texte '+lang,pair[i]||'',async v=>{const value=[...(l.extra[k]||pair)];value[i]=v;l.extra[k]=value;delete l.media[lang+'-'+k];await save();});
 for(const lang of ['fr','tn']){d.append(el('label',lang==='fr'?'Français':'Derja tunisienne'),input('file','audio/*',false,async([f])=>{if(f){await setAudio(lang,k,f);await save();render();}}));if(absent.includes(lang)&&pair[lang==='fr'?0:1])d.append(button('Générer sur le PC',async()=>{
 const text=pair[lang==='fr'?0:1];const r=await fetch('/voice',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({language:lang,text})});
 if(!r.ok)throw Error(await r.text());await setAudio(lang,k,await r.blob());await save();render();report('Piste générée. Écoutez-la avant publication.');
 }));if(!absent.includes(lang))d.append(button('▶ Écouter '+lang,()=>playSequence([audioURL(l,lang,k)])));}
 work.append(d);
 }work.append(button('Vérifier et publier',publish,'primary'));
}
function render(){work.replaceChildren();$('#tabs').replaceChildren(...['Originaux','Séance','Audios'].map((n,i)=>button(n,()=>{tab=i;render();},tab===i?'active':'')));[renderSources,renderDraft,renderAudio][tab]();}
render();


