export const phases = ['Je me souviens','J’écoute et je découvre','Je comprends et je parle','Je découvre les lettres','Je m’entraîne seule'];
export const minutes = [5,7,7,6,5];
export const names = ['Bonjour','Merci','Au revoir','Je m’appelle Sondes','Je ne comprends pas'];
export const normalize = s => s.trim().toLocaleLowerCase('fr').replace(/[’']/g,' ').replace(/[.,!?]/g,'').replace(/\s+/g,' ');
export function draftFrom(pages){
  const concepts=[];
  for(const page of pages) for(const line of page.lines){
    if(line.state!=='confirmed' || !line.text.trim()) continue;
    const k=names.findIndex(n=>normalize(n)===normalize(line.text));
    if(concepts.some(c=>normalize(c.text)===normalize(line.text))) continue;
    concepts.push({id:line.id, source:page.id, text:line.text, audio:k<0?'u'+line.id:'e'+k, scene:k<0?null:k, dialogue:k<0?'q'+line.id:'d'+k});
  }
  if(concepts.length<2) throw Error('Confirmez au moins deux passages différents pour préparer des choix.');
  const acts=[];
  function add(phase,type,c,prompt,choices=[],answer=c.id,photo=c.scene){
    acts.push({id:phase+'-'+type+'-'+c.id,phase,type,source:c.id,prompt,choices,answer,photo});
  }
  function options(c){const other=concepts[(concepts.indexOf(c)+1)%concepts.length];return [c.id,other.id].sort();}
  concepts.slice(0,2).forEach(c=>add(0,'choice',c,'choose',options(c)));
  concepts.forEach(c=>add(1,'dialogue',c,'listen'));
  concepts.forEach(c=>add(2,'choice',c,'choose',options(c)));
  concepts.forEach(c=>add(2,'speak',c,'speak'));
  const hello=concepts.find(c=>c.scene===0), bye=concepts.find(c=>c.scene===2);
  if(hello&&bye)add(2,'order',hello,'order',[hello.id,bye.id]);
  add(3,'letter',concepts[0],'letter');
  add(3,'trace',concepts[0],'trace');
  for(const c of concepts){
    const prompt=({0:'greet',2:'leave',3:'transfer'})[c.scene]||'speak';
    add(4,prompt==='speak'?'speak':'situation',c,prompt,options(c),c.id,c.scene===3?5:c.scene);
  }
  return {id:crypto.randomUUID(),title:'Une rencontre',concepts,acts,extra:{},media:{},photos:{},version:1};
}
export function audioKeys(l){
  return [...new Set(['start','ok','retry','next','done','name','review','model','replay',...l.acts.map(a=>a.prompt),...l.concepts.flatMap(c=>[c.audio,c.dialogue])])];
}
export function checkLesson(l,pages){
  if(!l || !Array.isArray(l.acts)||!Array.isArray(l.concepts)||!l.concepts.length||l.acts.length>300)throw Error('Séance illisible.');
  for(let i=0;i<5;i++)if(!l.acts.some(a=>a.phase===i))throw Error('Une des cinq étapes est vide.');
  for(const c of l.concepts){
    if(pages&&!pages.some(p=>p.id===c.source&&p.lines.some(s=>s.id===c.id&&s.state==='confirmed'&&s.text===c.text)))throw Error('La source a changé. Régénérez le brouillon.');
    if(c.scene===null||c.scene===undefined)throw Error('Associez une photo à « '+c.text+' ».');
  }
  const ids=new Set(l.concepts.map(c=>c.id));
  for(const a of l.acts){
    if(!['choice','dialogue','speak','order','letter','trace','situation'].includes(a.type)||!ids.has(a.source)||!Array.isArray(a.choices)||a.choices.some(id=>!ids.has(id)))throw Error('Activité ou référence incorrecte.');
    if(['choice','situation','order'].includes(a.type)&&(a.choices.length<2||new Set(a.choices).size!==a.choices.length||!a.choices.includes(a.answer)))throw Error('Choix incomplets.');
  }
}
export function missingAudio(l,language){
  return audioKeys(l).filter(k=>!l.media?.[language+'-'+k]);
}
