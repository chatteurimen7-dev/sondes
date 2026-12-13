export const $=s=>document.querySelector(s);
export const el=(tag,txt,cls)=>{const a=document.createElement(tag);if(txt!=null)a.textContent=txt;if(cls)a.className=cls;return a;};
export const button=(txt,fn,cls)=>{const b=el('button',txt,cls);b.type='button';let pending=false;b.onclick=async()=>{if(pending)return;pending=true;try{await fn()}catch(e){report(e.message)}finally{pending=false}};return b;};
export function report(message){const s=$('#status');s.hidden=false;s.textContent=message;}
export const urlData=blob=>new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(blob);});
const db=new Promise((res,rej)=>{const r=indexedDB.open('bonjour-sondes-v1',1);r.onupgradeneeded=()=>r.result.createObjectStore('records');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});
export async function get(key){const d=await db;return new Promise((res,rej)=>{const r=d.transaction('records').objectStore('records').get(key);r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});}
export async function put(key,value){const d=await db;return new Promise((res,rej)=>{const t=d.transaction('records','readwrite');t.objectStore('records').put(value,key);t.oncomplete=res;t.onabort=()=>rej(t.error||Error('Stockage indisponible'));t.onerror=()=>rej(t.error);});}
export function download(blob,name){const a=el('a');const u=URL.createObjectURL(blob);a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),15000);}
let current=null, sequence=0;
export function stop(){sequence++;if(current){current.pause();current=null;}}
export async function playSequence(urls,rate=1){stop();const token=sequence;for(const url of urls){if(token!==sequence)return;if(!url)throw Error('Enregistrement absent.');const a=new Audio(url);current=a;a.playbackRate=rate;a.preservesPitch=true;await new Promise((res,rej)=>{a.onended=res;a.onpause=res;a.onerror=()=>rej(Error('Enregistrement illisible'));a.play().catch(rej);});}}
export async function decode(data){const ctx=new AudioContext();try{const bytes=await (await fetch(data)).arrayBuffer();const buf=await ctx.decodeAudioData(bytes);if(buf.duration<0.12)throw Error('Enregistrement trop court.');}finally{await ctx.close();}}
export async function asset(path){const r=await fetch(path);if(!r.ok)throw Error('Ressource absente : '+path);return urlData(await r.blob());}
export function photo(l,id){return l.photos[id]||('photos/'+id+'.jpg');}
export function audioURL(l,lang,key){return l.media[lang+'-'+key]||(lang==='fr'&&!l.extra[key]?'audio/'+key+'.mp3':null);}
export const catalog=await (await fetch('catalog.json')).json();
export async function installPack(l){
 const {checkLesson,audioKeys}=await import('./core.js');
 checkLesson(l);
 for(const key of audioKeys(l))for(const lang of ['fr','tn']){
   const u=l.media?.[lang+'-'+key];
   if(typeof u!=='string'||!/^data:audio\//.test(u))throw Error('Fichier audio manquant : '+lang+' '+key);
   await decode(u);
 }
 for(const id of new Set([...l.concepts.map(c=>c.scene),...l.acts.map(a=>a.photo)].filter(v=>v!=null))){
   const u=l.photos?.[id];if(!/^data:image\/(jpeg|png|webp);base64,/.test(u||''))throw Error('Photo manquante.');
   const img=new Image();img.src=u;await img.decode();
 }
 const library=await get('library')||[];
 await put('lesson:'+l.id,l);
 await put('library',[{id:l.id,title:l.title},...library.filter(x=>x.id!==l.id)]);
}

