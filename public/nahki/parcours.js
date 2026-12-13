// NAHKI — espace Sondes : accueil visuel, parcours, leçons et accompagnement oral.
// Tout est guidé à la voix ; aucun texte n'est nécessaire pour avancer.
import { get, put } from './shared.js';
import { PARCOURS, PROMPTS, LETTER_SOUNDS, allLessons } from './curriculum.js';
import { buildSession, STEPS, PARTS, partOf, wordsOf } from './lesson-builder.js';
import { ICON, AVATAR, GUIDE } from './icons.js';

const app = document.getElementById('app');
const Check = window.NahkiSpeechCheck, Voice = window.NahkiVoice;
const SLOW = 0.72, MAX_TRIES = 3;
let library = {}, progress = null, session = null, pos = 0, token = 0;
let oralMode = 'voice'; // 'voice' = reconnaissance ; 'listen' = écoute et répétition sans vérification

// ------------------------------------------------------------------ outils DOM
const h = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
function btn(cls, label, content, fn) {
  const b = h('button', cls); b.type = 'button'; b.setAttribute('aria-label', label); b.title = label;
  if (content instanceof Node) b.append(content); else b.textContent = content;
  b.addEventListener('click', e => { e.stopPropagation(); fn(b); });
  return b;
}
// Bouton illustré : pictogramme + mot (jamais un symbole seul).
function ibtn(cls, label, icon, text, fn) {
  const b = btn(cls, label, '', fn);
  if (icon) { const i = h('span', 'ic'); i.innerHTML = ICON[icon] || icon; b.append(i); }
  if (text) b.append(h('span', 'lb', text));
  return b;
}
const MIC_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15a4 4 0 0 0 4-4V5a4 4 0 1 0-8 0v6a4 4 0 0 0 4 4zm7-4a1 1 0 1 0-2 0 5 5 0 0 1-10 0 1 1 0 1 0-2 0 7 7 0 0 0 6 6.92V21H8a1 1 0 1 0 0 2h8a1 1 0 1 0 0-2h-3v-3.08A7 7 0 0 0 19 11z"/></svg>';

// ------------------------------------------------------------------ audio
// Un seul lecteur audio, réutilisé : les navigateurs limitent le nombre de lecteurs actifs.
// Règle : Sondes ne lit pas. Une consigne qui ne peut pas être jouée n'est JAMAIS sautée en silence :
// la leçon s'arrête sur un grand bouton 🔊 « toucher pour écouter », et l'erreur est notée pour Imen.
const player = new Audio();
player.preload = 'auto';
let pending = null;
// Deux façons de jouer un son :
//  - 'element' : lecteur audio HTML (garde la hauteur de la voix quand on ralentit) ;
//  - 'webaudio' : décodage et lecture par Web Audio, utilisé si le lecteur HTML se bloque sur cet ordinateur.
let engine = 'element';
// Arrête le son en cours (changement d'écran, bouton touché…) : la lecture en attente se termine « arrêtée ».
function stopAudio() { token++; if (pending) pending('stopped'); player.pause(); }
const MEDIA_ERR = { 1: 'lecture interrompue', 2: 'erreur réseau', 3: 'fichier audio illisible (décodage)', 4: 'fichier introuvable ou format refusé' };

// --- lecteur HTML. Renvoie 'ok', 'stopped', ou { error, detail }.
function playElement(src, rate) {
  const my = token;
  return new Promise(resolve => {
    if (my !== token) return resolve('stopped');
    if (pending) pending('stopped');
    let guard, watch, started = false, lastT = -1, still = 0;
    const done = r => {
      if (pending !== done) return; // déjà terminé
      pending = null; clearTimeout(guard); clearInterval(watch);
      player.onended = player.onerror = player.onplaying = player.ontimeupdate = null;
      if (r !== 'ok') player.pause();
      resolve(r);
    };
    pending = done;
    const state = () => 't=' + player.currentTime.toFixed(2) + '/' + (isFinite(player.duration) ? player.duration.toFixed(2) : player.duration) + ' readyState=' + player.readyState + ' networkState=' + player.networkState;
    player.ontimeupdate = () => { if (player.currentTime > 0) started = true; };
    player.onended = () => done(started || player.currentTime > 0 ? 'ok' : { error: 'silence', detail: 'le son s\'est terminé sans jouer' });
    player.onerror = () => { const e = player.error; done({ error: 'media', detail: (e && (MEDIA_ERR[e.code] || 'code ' + e.code)) + (e && e.message ? ' — ' + e.message : '') }); };
    player.onplaying = () => { started = true; };
    player.src = src;
    player.playbackRate = rate * (window.__nkSpeed || 1); player.preservesPitch = true;
    // Surveillance : un son qui ne démarre pas, ou dont la lecture n'avance plus, est un échec (pas une réussite).
    guard = setTimeout(() => done({ error: 'délai', detail: 'le son n\'a pas démarré en 8 secondes (' + state() + ')' }), 8000);
    watch = setInterval(() => {
      if (!started || player.paused) return;
      clearTimeout(guard);
      const d = player.duration, t = player.currentTime;
      // Certains navigateurs s'arrêtent tout au bout sans annoncer la fin : on la constate nous-mêmes.
      if (t === lastT) {
        still++;
        if (isFinite(d) && d > 0 && t >= d - 0.15 && still >= 2) return done('ok');
        if (still >= 10) done({ error: 'blocage', detail: 'la lecture a démarré puis s\'est figée (' + state() + ')' });
      }
      else { still = 0; lastT = t; }
    }, 250);
    const p = player.play();
    if (p) p.catch(err => {
      if (pending !== done) return; // remplacé par un autre son ou arrêté : normal
      if (err && err.name === 'AbortError') return; // l'erreur réelle arrive par onerror
      done({ error: err && err.name === 'NotAllowedError' ? 'autoplay' : 'play', detail: (err && (err.name + ' : ' + err.message)) || String(err) });
    });
  });
}

// --- lecteur Web Audio
let actx = null;
const decoded = new Map();
function audioCtx() {
  if (!actx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return null; actx = new C(); }
  return actx;
}
// Le contexte audio ne démarre qu'après un toucher : on le réveille à chaque toucher.
document.addEventListener('pointerdown', () => { if (actx && actx.state !== 'running') actx.resume().catch(() => {}); }, true);
async function bufferFor(src) {
  if (decoded.has(src)) return decoded.get(src);
  const r = await fetch(src);
  if (!r.ok) throw Object.assign(new Error('fichier son introuvable (HTTP ' + r.status + ')'), { kind: 'media' });
  const buf = await audioCtx().decodeAudioData(await r.arrayBuffer());
  if (decoded.size > 150) decoded.delete(decoded.keys().next().value);
  decoded.set(src, buf);
  return buf;
}
function playWebAudio(src, rate) {
  const my = token;
  return new Promise(async resolve => {
    if (my !== token) return resolve('stopped');
    if (pending) pending('stopped');
    let node = null, guard, check;
    const done = r => {
      if (pending !== done) return;
      pending = null; clearTimeout(guard); clearTimeout(check);
      if (node) { node.onended = null; try { node.stop(); } catch (e) {} }
      resolve(r);
    };
    pending = done;
    const ctx = audioCtx();
    if (!ctx) return done({ error: 'webaudio', detail: 'Web Audio absent' });
    try {
      if (ctx.state !== 'running') await Promise.race([ctx.resume(), new Promise(r => setTimeout(r, 1500))]);
      if (ctx.state !== 'running') return done({ error: 'autoplay', detail: 'contexte audio en attente d\'un toucher (' + ctx.state + ')' });
      const buf = await bufferFor(src);
      if (pending !== done) return;
      node = ctx.createBufferSource(); node.buffer = buf;
      // Web Audio ne sait pas ralentir sans baisser la voix : on ralentit moins.
      node.playbackRate.value = Math.max(rate, 0.88) * (window.__nkSpeed || 1);
      node.connect(ctx.destination);
      const t0 = ctx.currentTime;
      node.onended = () => done('ok');
      node.start();
      check = setTimeout(() => { if (ctx.currentTime - t0 < 0.3) done({ error: 'sortie', detail: 'l\'horloge audio n\'avance pas : Windows ne fournit pas de sortie son au navigateur' }); }, 1500);
      guard = setTimeout(() => done({ error: 'blocage', detail: 'Web Audio : le son ne se termine pas' }), (buf.duration / node.playbackRate.value) * 1000 + 4000);
    } catch (e) { done({ error: e.kind || 'webaudio', detail: 'Web Audio : ' + (e.message || e.name || e) }); }
  });
}

// --- une tentative, avec bascule automatique vers Web Audio si le lecteur HTML échoue sur cet ordinateur.
async function playOnce(src, rate) {
  if (engine === 'webaudio') return playWebAudio(src, rate);
  const my = token;
  const r = await playElement(src, rate);
  if (r === 'ok' || r === 'stopped' || my !== token || r.error === 'autoplay') return r;
  const w = await playWebAudio(src, rate);
  if (w === 'ok') {
    engine = 'webaudio';
    logAudioError({ kind: 'bascule', detail: 'lecteur audio HTML en échec (' + r.error + ' : ' + r.detail + ') ; NAHKI joue maintenant les sons par Web Audio', file: src });
    settings().then(s => put('nahki-settings', Object.assign(s, { audioEngine: 'webaudio' })));
    return 'ok';
  }
  if (w === 'stopped') return w;
  return { error: r.error, detail: r.detail + ' ; Web Audio : ' + w.detail };
}
// Joue un son indispensable : en cas d'échec, la leçon attend que Sondes touche le grand 🔊.
async function playFile(src, rate = 1, label = '') {
  const my = token;
  if (my !== token) return 'stopped';
  if (!src) { await audioFailure({ error: 'absent', detail: 'aucun fichier audio pour « ' + label + ' »' }, null, label, my); return 'failed'; }
  for (;;) {
    talking(1);
    const r = await playOnce(src, rate);
    talking(-1);
    if (r === 'ok' || r === 'stopped') return r;
    const retry = await audioFailure(r, src, label, my);
    if (!retry) return my === token ? 'failed' : 'stopped';
  }
}
// Indicateur visible « NAHKI parle » : le guide bouge la bouche et les ondes s'animent.
let talkCount = 0;
function talking(d) { talkCount = Math.max(0, talkCount + d); document.body.classList.toggle('talking', talkCount > 0); }
function fileFor(text, voice = 'F') {
  const e = library[voice + '|' + text] || library['F|' + text];
  return e && e.file;
}
// « Ma vie » : phrases écrites par Imen, avec sa voix enregistrée (ou, à défaut, une voix française
// installée sur l'appareil, qui fonctionne sans Internet). Tout reste sur l'appareil.
let personal = [], customAudio = {};
async function loadPersonal() {
  personal = ((await get('ma-vie')) || []).filter(c => c.text && !c.text.includes('…') && (c.audio || deviceVoice()));
  customAudio = {};
  for (const c of personal) {
    if (c.audio) customAudio[c.text] = c.audio;
    if (c.photo) photos[photoKey(c.text)] = { file: c.photo };
  }
}
function deviceVoice() {
  const v = (window.speechSynthesis && speechSynthesis.getVoices()) || [];
  return v.find(x => /^fr/i.test(x.lang) && x.localService) || null;
}
function sayDevice(text, rate = 1) {
  const v = deviceVoice();
  if (!v) return Promise.resolve('failed');
  const my = token;
  return new Promise(res => {
    const u = new SpeechSynthesisUtterance(text); u.voice = v; u.lang = v.lang; u.rate = rate;
    talking(1);
    const end = r => { clearInterval(w); talking(-1); res(r); };
    const w = setInterval(() => { if (my !== token) { speechSynthesis.cancel(); end('stopped'); } }, 200);
    u.onend = () => end('ok'); u.onerror = () => end('failed');
    speechSynthesis.cancel(); speechSynthesis.speak(u);
  });
}
const say = (text, voice, rate) => {
  const f = fileFor(text, voice) || customAudio[text];
  if (!f && (personal.some(c => c.text === text) || decks.some(d => d.cards.some(c => c.text === text))) && deviceVoice()) return sayDevice(text, rate);
  return playFile(f, rate, text);
};
// Cartes flash : préparées par Imen à partir d'un cours importé (page cartes.html). Tout reste sur l'appareil.
let decks = [];
const cardReady = c => c.text && (c.pic || c.photo) && (c.libFile || c.audio || deviceVoice());
async function loadDecks() {
  decks = ((await get('flash-decks')) || []).map(d => ({ ...d, cards: (d.cards || []).filter(cardReady) })).filter(d => d.cards.length);
  for (const d of decks) for (const c of d.cards) {
    if (c.audio || c.libFile) customAudio[c.text] = c.audio || c.libFile;
    if (c.photo) photos[photoKey(c.text)] = { file: c.photo };
  }
}
// Bonne réponse : grand ✓ vert, étoiles, petite musique et un bravo enjoué (3 formules qui alternent).
// Mauvaise réponse : une croix rouge sur ce qui a été touché, et un petit son doux.
let cheers = 0;
function burst(kind, el) {
  const r = el && el.getBoundingClientRect ? el.getBoundingClientRect() : null;
  const fx = h('div', 'nk-fx ' + kind);
  if (kind === 'cross' && r) Object.assign(fx.style, { left: r.left + r.width / 2 + 'px', top: r.top + r.height / 2 + 'px' });
  fx.append(h('span', 'nk-fx-mark', kind === 'cheer' ? '✓' : '✗'));
  if (kind === 'cheer') for (let i = 0; i < 12; i++) { const st = h('i', 'nk-star', ['★', '✦', '●'][i % 3]); st.style.setProperty('--a', (i * 30) + 'deg'); st.style.setProperty('--c', ['#f4c64e', '#2e9d5b', '#a64ca6', '#f08a5d'][i % 4]); fx.append(st); }
  document.body.append(fx);
  setTimeout(() => fx.remove(), kind === 'cheer' ? 1300 : 900);
}
function cheer(el) {
  burst('cheer', el);
  fx('audio/fx/bravo.mp3');
}
function cross(el) {
  burst('cross', el);
  fx('audio/fx/oups.mp3');
}
// Petit son d'effet, joué à part : il ne coupe pas la voix et n'attend rien.
const fxCache = {};
function fx(src) {
  try { const a = fxCache[src] || (fxCache[src] = new Audio(src)); a.currentTime = 0; a.playbackRate = window.__nkSpeed || 1; window.__fx && window.__fx.push(src); a.play().catch(() => {}); } catch (e) {}
}

// Traductions en arabe (derja) des mots du programme, avec leur voix : pour la correction.
let TRAD = {};
function tradOf(text) {
  const t = String(text || '').trim(), low = t ? t[0].toLowerCase() + t.slice(1) : t, bare = low.replace(/[ .!?]+$/, '');
  return TRAD[t] || TRAD[low] || TRAD[bare] || ['le ', 'la ', "l'", 'les ', 'un ', 'une '].map(a => TRAD[a + bare]).find(Boolean) || null;
}
async function sayArabic(text) {
  const tr = tradOf(text);
  if (!tr || (await settings()).derja === false) return 'none';
  talking(1);
  const r = await playOnce(tr.file, 1);
  talking(-1);
  if (r !== 'ok' && r !== 'stopped' && r.error !== 'autoplay') logAudioError({ kind: 'traduction', detail: (r.error || '') + ' ' + (r.detail || ''), file: tr.file });
  return r;
}
// Mots travaillés dans une partie de la séance, les mots ratés d'abord (8 au plus).
function correctionWords(acts) {
  const st = lessonState(session.lesson.id), seen = new Map();
  for (const a of acts) {
    const w = a.type === 'challenge' && a.help ? { text: a.a, pic: a.scene } : a.type === 'choose' ? a.target : a.type === 'sound' ? a.word : (a.type === 'discover' || a.type === 'repeat' || a.type === 'flash') && a.pic !== '💬' ? { text: a.text, pic: a.pic } : a.type === 'trace' && a.word && !a.spell ? a.word : a.type === 'readword' ? { text: a.text, pic: a.pic } : null;
    if (!w || !tradOf(w.text)) continue;
    const s = st.stats[a.id] || {}, oral = s.oral || [];
    const missed = s.ko > 0 || oral.some(o => o === 'pas su' || (o && typeof o === 'object' && ['encore', 'rien', 'presque'].includes(o.level)));
    const cur = seen.get(w.text);
    if (!cur) seen.set(w.text, { ...w, missed }); else cur.missed ||= missed;
  }
  const list = [...seen.values()];
  return [...list.filter(w => w.missed), ...list.filter(w => !w.missed)].slice(0, 8);
}
function correctionBox(words) {
  const box = h('section', 'nk-correction');
  box.append(h('h3', null, 'La correction'));
  const rows = words.map(w => {
    const r = h('div', 'nk-corr-row' + (w.missed ? ' missed' : ''));
    const ar = h('span', 'nk-corr-ar', tradOf(w.text).ar); ar.dir = 'rtl'; ar.lang = 'ar';
    r.append(pic(w.pic, 'nk-pic sm', w.text), h('span', 'nk-corr-fr', w.text), ar,
      ibtn('nk-pill nk-corr-play', 'Écouter « ' + w.text + ' » en français et en arabe', 'speaker', '', async () => { stopAudio(); await say(w.text); await wait(250); await sayArabic(w.text); }));
    box.append(r);
    return r;
  });
  // Pendant toute la lecture, on reste « en train de parler » : aucun rappel ne vient la couper.
  return { box, async play() { talking(1); try { await this.read(); } finally { talking(-1); } }, async read() {
    if (!(await prompt('correction'))) return;
    for (let i = 0; i < words.length; i++) {
      const my = token;
      rows.forEach((r, j) => r.classList.toggle('speaking', j === i));
      if (!(await seq(() => say(words[i].text), () => wait(250), () => sayArabic(words[i].text), () => wait(400)))) return;
      if (my !== token) return;
    }
    rows.forEach(r => r.classList.remove('speaking'));
  } };
}

function buildFlash(deck) {
  const acts = [], add = (type, d) => acts.push(Object.assign({ id: 'flash-' + deck.id + '-' + acts.length, step: 'revision', type }, d));
  const cards = deck.cards.map(c => ({ text: c.text, pic: c.pic || '🃏' }));
  for (const c of cards) add('flash', { ...c });
  if (cards.length >= 3) for (const c of [...cards].sort(() => Math.random() - .5)) {
    const others = cards.filter(x => x !== c).sort(() => Math.random() - .5).slice(0, 2);
    add('choose', { target: c, options: [c, ...others].sort(() => Math.random() - .5) });
  }
  return { lesson: { id: 'flash:' + deck.id, title: deck.name, pic: '🃏' }, acts, flash: true };
}
const PERSONAL_PIC = '🏡';
function buildPersonal() {
  const acts = [], add = (step, type, d) => acts.push(Object.assign({ id: 'ma-vie-' + acts.length, step, type }, d));
  const cards = personal.map(c => ({ text: c.text, pic: PERSONAL_PIC }));
  for (const c of cards) { add('decouverte', 'discover', { ...c }); add('decouverte', 'repeat', { ...c }); }
  if (cards.length >= 3) for (const c of cards) {
    const others = cards.filter(x => x !== c).sort(() => Math.random() - .5).slice(0, 2);
    add('ecoute', 'choose', { target: c, options: [c, ...others].sort(() => Math.random() - .5) });
  }
  return { lesson: { id: 'ma-vie', title: 'Ma vie', pic: PERSONAL_PIC }, acts };
}

// --- échec audio : journal pour Imen + grand bouton pour réessayer
async function logAudioError(entry) {
  try {
    const log = (await get('audio-errors')) || [];
    log.unshift(Object.assign({ at: Date.now(), page: location.pathname, browser: navigator.userAgent, lesson: session && session.lesson.id, pos }, entry));
    await put('audio-errors', log.slice(0, 50));
  } catch (e) { console.error(e); }
}
let failureBox = null;
// Affiche le grand 🔊. Résout true si Sondes touche pour réessayer, false si l'écran a changé.
function audioFailure(r, src, label, my) {
  console.error('NAHKI audio :', r.error, r.detail, src || '', label);
  logAudioError({ kind: r.error, detail: r.detail, file: src, text: label });
  return new Promise(resolve => {
    if (my !== token) return resolve(false);
    if (failureBox) failureBox.remove();
    const box = h('div', 'nk-audio-fail');
    const card = h('div', 'nk-fail-card');
    const fatal = !src || r.error === 'media' || r.error === 'absent';
    const retry = () => { close(); resolve(my === token && !!src); };
    if (r.error === 'autoplay') {
      card.append(h('h2', null, 'Touchez pour entendre la consigne'));
      const big = ibtn('nk-cta nk-cta-xl', 'Écouter la consigne', 'speaker', 'Écouter', retry);
      card.append(big);
      card.append(h('p', 'nk-fail-small', 'Le navigateur attend un toucher avant de jouer le son.'));
      box.addEventListener('click', e => { if (e.target === box) retry(); });
    } else {
      const pic = h('div', 'nk-fail-pic'); pic.innerHTML = ICON.speaker; pic.classList.add('muted'); card.append(pic);
      card.append(h('h2', null, fatal ? 'Ce son ne peut pas être joué' : 'Le son ne sort pas'));
      const imen = h('div', 'nk-fail-imen');
      imen.append(h('strong', null, 'Message pour Imen'));
      imen.append(h('p', null, r.error === 'sortie' ? 'L\'ordinateur n\'envoie pas le son au navigateur : vérifiez le volume et le haut-parleur choisi dans Windows.' : 'Raison : ' + r.detail + '.'));
      const link = h('a', null, 'Ouvrir « Vérifier le son »'); link.href = 'son.html'; imen.append(link);
      card.append(imen);
      const row = h('div', 'nk-fail-actions');
      if (src) row.append(ibtn('nk-cta', 'Réessayer', 'again', 'Réessayer', retry));
      row.append(ibtn('nk-cta ghost', 'Continuer sans ce son', 'arrow', 'Continuer sans ce son', () => { close(); resolve(false); }));
      card.append(row);
    }
    box.append(card);
    const watch = setInterval(() => { if (my !== token) { close(); resolve(false); } }, 300);
    function close() { clearInterval(watch); box.remove(); if (failureBox === box) failureBox = null; }
    failureBox = box;
    document.body.append(box);
  });
}
// Consigne : d'abord en derja (voix enregistrée par Imen, si elle existe), puis en français.
// Sondes comprend ainsi ce qu'il faut faire, et entend aussi la phrase française.
async function prompt(key) {
  const my = token;
  const r = await derja(key);
  if (r === false || my !== token) return false;
  if (r === 'done') return true;
  await say(PROMPTS[key][0]);
  return my === token;
}
// Version arabe de la consigne : la voix d'Imen si elle l'a validée, sinon la voix arabe automatique.
// Renvoie false si l'écran a changé entre-temps.
async function derja(key) {
  const my = token;
  const tn = await get('tn-voice:' + key), st = await settings();
  if (my !== token) return false;
  if (st.derja === false) return true;
  let ok = false;
  if (tn && tn.validated) ok = (await playFile(tn.audio, 1, 'consigne derja « ' + key + ' »')) === 'ok';
  else if (st.derjaAuto !== false) {
    // Voix arabe automatique (MMS, Meta) : utile mais non indispensable. Si elle échoue,
    // on passe à la consigne française (qui, elle, ne peut jamais être sautée en silence).
    talking(1);
    const r = await playOnce('audio/tn-auto/' + key + '.mp3', 1);
    talking(-1);
    ok = r === 'ok';
    if (r !== 'ok' && r !== 'stopped' && r.error !== 'autoplay') logAudioError({ kind: 'derja auto', detail: (r.error || '') + ' ' + (r.detail || ''), file: key });
  } else return true;
  if (my !== token) return false;
  // Consigne entendue en arabe : c'est tout. Sinon, la consigne française prend le relais.
  if (ok) return 'done';
  await wait(250);
  return my === token;
}
async function seq(...steps) { const my = token; for (const s of steps) { if (my !== token) return false; await s(); } return my === token; }
const wait = ms => new Promise(r => setTimeout(r, ms));
async function settings() { return (await get('nahki-settings')) || {}; }

// ------------------------------------------------------------------ progression
async function loadProgress() { progress = (await get('parcours-progress')) || { lessons: {}, last: null }; }
async function saveProgress() { await put('parcours-progress', progress); }
function lessonState(id) { return progress.lessons[id] || (progress.lessons[id] = { pos: 0, done: false, stats: {} }); }
// Révision espacée : un mot raté revient le lendemain, puis après 3, 7 et 14 jours s'il est réussi.
const DAY = 864e5, GAPS = [1, 3, 7, 14];
function reviewBook() { return progress.review || (progress.review = {}); }
function dueReview(now = Date.now()) {
  return Object.values(reviewBook()).filter(r => r.due <= now).sort((a, b) => a.due - b.due).slice(0, 4).map(r => ({ text: r.text, pic: r.pic }));
}
function noteWord(act, outcome) {
  const w = act.type === 'choose' ? act.target : (act.type === 'repeat' && act.pic !== '💬' ? { text: act.text, pic: act.pic } : null);
  if (!w || (outcome && outcome.coaching)) return;
  const level = typeof outcome === 'object' && outcome ? outcome.level : outcome;
  const miss = level === false || level === 'encore' || level === 'rien' || level === 'presque';
  const hit = level === true || level === 'bravo' || level === 'bien';
  const book = reviewBook(), cur = book[w.text];
  if (miss) book[w.text] = { text: w.text, pic: w.pic, box: 0, due: Date.now() + DAY * 0.8 };
  else if (hit && cur && act.review) {
    if (cur.box + 1 >= GAPS.length) delete book[w.text];
    else book[w.text] = { ...cur, box: cur.box + 1, due: Date.now() + DAY * GAPS[cur.box + 1] * 0.95 };
  }
}
const stepsUsed = () => STEPS.filter(st => session.acts.some(a => a.step === st.key));
const partRange = (acts, i) => { const k = partOf(acts[i].step); let a = i, b = i; while (a > 0 && partOf(acts[a - 1].step) === k) a--; while (b < acts.length - 1 && partOf(acts[b + 1].step) === k) b++; return [a, b, k]; };
const peek = id => progress.lessons[id] || { pos: 0, done: false, stats: {} };
function nextLessonId() {
  const all = allLessons();
  if (progress.last && !peek(progress.last).done) return progress.last;
  const n = all.find(l => !peek(l.id).done);
  return (n || all[all.length - 1]).id;
}
const parcoursOf = id => PARCOURS.find(p => p.lessons.some(l => l.id === id));
const COLORS = ['#f6d6e6', '#d8ecf7', '#fde3c8', '#dcefdc', '#fbe7a8', '#e5dcf5', '#d4efe9', '#f9d9d0', '#dfe6f7', '#f3e1f3', '#e2efd2', '#fbe0ec', '#ffe4d6', '#e0e7fb', '#fff0b8', '#d9f0e4', '#fde2c4', '#dfe6f7', '#f3e1d2', '#e6f2d9', '#dbeaf5'];
// Photos du vocabulaire (Wikimedia Commons, licences libres, voir credits.html). Sans photo : l'emoji.
let photos = {};
const photoKey = t => String(t || '').toLowerCase().replace(/[’]/g, "'").replace(/^(le |la |les |l'|un |une )/, '').replace(/[ ?!.]+$/, '').trim();
const pic = (emoji, cls = 'nk-pic', text) => {
  const d = h('span', cls);
  if (typeof emoji === 'string' && emoji[0] === '▣') {
    // Panneau de rue dessiné : le mot écrit est l'image (lecture globale).
    const [t, style = 'white'] = emoji.slice(1).split('|');
    const plate = h('span', 'nk-plate ' + style + (t.length > 7 ? ' long' : ''));
    if (style === 'pharma') plate.append(h('i', 'cross', '✚'));
    plate.append(h('b', null, t));
    d.classList.add('sign'); d.append(plate);
    return d;
  }
  const ph = text && photos[photoKey(text)];
  if (ph) {
    const img = new Image(); img.alt = ''; img.decoding = 'async'; img.src = ph.file;
    img.onerror = () => { d.classList.remove('photo'); d.replaceChildren(document.createTextNode(emoji)); };
    d.classList.add('photo'); d.append(img);
  } else d.textContent = emoji;
  return d;
};
const svg = (name, cls = 'ic') => { const s = h('span', cls); s.innerHTML = ICON[name]; return s; };

// ------------------------------------------------------------------ démarrage et test du son
// À chaque ouverture : un grand bouton « Commencer » (ce toucher autorise le son), puis la voix
// demande « Est-ce que tu m'entends ? ». Pouce vert : on continue. Pouce rouge : NAHKI essaie
// une autre façon de jouer le son, puis explique à Imen quoi vérifier.
function startScreen() {
  stopAudio(); session = null;
  app.className = 'nk-start'; app.replaceChildren();
  const card = h('section', 'nk-start-card');
  const img = h('img', 'nk-start-photo'); img.src = 'photos/3.jpg'; img.alt = 'Une femme souriante qui se présente';
  const body = h('div', 'nk-start-body');
  const logo = h('img', 'nk-start-logo'); logo.src = 'assets/logo-nahki.png'; logo.alt = 'NAHKI · Sondes ♡';
  body.append(logo, h('h1', null, 'Bonjour Sondes ♡'), h('p', 'nk-lead', 'Touchez le grand bouton vert pour commencer.'));
  body.append(ibtn('nk-cta nk-cta-xl invite', 'Commencer', 'play', 'Commencer', () => home(true)));
  card.append(img, body);
  app.append(card, imenLink());
}
function imenLink() {
  const a = h('a', 'nk-imen-link'); a.href = 'imen.html'; a.append(svg('imen'), h('span', null, 'Espace Imen'));
  return a;
}
async function soundTest(attempt) {
  stopAudio();
  app.className = 'nk-start'; app.replaceChildren();
  const card = h('section', 'nk-test-card');
  const g = h('div', 'nk-guide-face big'); g.innerHTML = GUIDE;
  const title = h('h1', null, 'Test du son');
  const lead = h('p', 'nk-lead', 'Écoutez : une voix parle.');
  const answers = h('div', 'nk-answers'); answers.hidden = true;
  const yes = ibtn('nk-yes-big', 'J\'entends la voix', 'thumbUp', 'J\'entends', async () => {
    await put('nahki-settings', Object.assign(await settings(), { soundCheck: { ok: true, at: Date.now(), engine } }));
    home(true);
  });
  const no = ibtn('nk-no-big', 'Je n\'entends pas la voix', 'thumbDown', 'Je n\'entends pas', async () => {
    if (attempt === 1) { engine = engine === 'webaudio' ? 'element' : 'webaudio'; return soundTest(2); }
    await logAudioError({ kind: 'test-son', detail: 'au démarrage, la voix n\'a pas été entendue (deux façons de jouer le son essayées)' });
    await put('nahki-settings', Object.assign(await settings(), { soundCheck: { ok: false, at: Date.now() } }));
    soundHelp('La voix n\'a pas été entendue, même avec la deuxième façon de jouer le son.');
  });
  const again = ibtn('nk-cta ghost', 'Réécouter', 'speaker', 'Réécouter', () => play());
  answers.append(yes, no);
  card.append(g, title, lead, answers, again);
  app.append(card);
  again.hidden = true;
  async function play() {
    stopAudio();
    const my = token;
    if (!(await derja(attempt === 1 ? 'testSon' : 'testSon2'))) return;
    talking(1);
    let r = await playOnce(fileFor(PROMPTS[attempt === 1 ? 'testSon' : 'testSon2'][0]), 1);
    talking(-1);
    if (my !== token) return;
    if (r !== 'ok' && r.error !== 'autoplay' && engine === 'element') {
      // Le lecteur HTML a échoué techniquement : on essaie tout de suite Web Audio.
      engine = 'webaudio'; talking(1);
      r = await playOnce(fileFor(PROMPTS[attempt === 1 ? 'testSon' : 'testSon2'][0]), 1); talking(-1);
      if (r === 'ok') logAudioError({ kind: 'bascule', detail: 'test du son : lecteur HTML en échec, Web Audio utilisé' });
    }
    if (r !== 'ok') {
      await logAudioError({ kind: 'test-son', detail: r.error + ' : ' + r.detail });
      return soundHelp('Le navigateur n\'arrive pas à jouer le son (' + r.detail + ').');
    }
    lead.textContent = 'Entendez-vous la voix ?';
    answers.hidden = false; again.hidden = false;
  }
  play();
}
function soundHelp(reason) {
  stopAudio();
  app.className = 'nk-start'; app.replaceChildren();
  const card = h('section', 'nk-help-card');
  const top = h('div', 'nk-help-top');
  const p = h('div', 'nk-fail-pic muted'); p.innerHTML = ICON.speaker;
  top.append(p, h('div', null, ''));
  top.lastChild.append(h('h1', null, 'Le son ne sort pas'), h('p', 'nk-lead', 'Message pour Imen : ' + reason));
  card.append(top);
  const steps = [
    ['speaker', 'Montez le volume de l\'ordinateur', 'Icône haut-parleur en bas à droite de Windows. Vérifiez qu\'il n\'est pas barré.'],
    ['headphones', 'Choisissez le bon haut-parleur', 'Dans la même icône : sélectionnez les haut-parleurs ou le casque branché.'],
    ['hand', 'Onglet en sourdine ?', 'Dans Edge : clic droit sur l\'onglet NAHKI, puis « Activer le son du site ».'],
    ['check', 'Autoriser le son dans Edge', 'Tapez edge://settings/content/mediaAutoplay dans la barre d\'adresse et choisissez « Autoriser ».'],
  ];
  const ol = h('ol', 'nk-help-steps');
  steps.forEach(([ic, t, d]) => { const li = h('li'); li.append(svg(ic), h('div')); li.lastChild.append(h('strong', null, t), h('span', null, d)); ol.append(li); });
  card.append(ol);
  const row = h('div', 'nk-fail-actions');
  row.append(ibtn('nk-cta', 'Refaire le test', 'again', 'Refaire le test', () => soundTest(1)));
  const diag = h('a', 'nk-cta ghost'); diag.href = 'son.html'; diag.append(svg('ear'), h('span', 'lb', 'Diagnostic détaillé'));
  row.append(diag);
  row.append(ibtn('nk-cta ghost', 'Continuer sans le son', 'arrow', 'Continuer sans le son', () => home(false)));
  card.append(row);
  app.append(card);
}

// ------------------------------------------------------------------ accueil
async function home(greet) {
  stopAudio(); clearHint(); session = null;
  app.className = 'nk-home'; app.replaceChildren();
  const st = await settings();
  const top = h('header', 'nk-header');
  const logo = h('img', 'nk-logo'); logo.src = 'assets/logo-nahki.png'; logo.alt = 'NAHKI · Sondes ♡';
  const hello = h('div', 'nk-hello'); hello.append(h('strong', null, 'Bonjour Sondes ♡'), h('span', null, 'Ton cours de français'));
  const ok = st.soundCheck && st.soundCheck.ok;
  const chip = ibtn('nk-chip ' + (ok ? 'ok' : 'warn'), 'Tester le son', ok ? 'check' : 'speaker', ok ? 'Son vérifié' : 'Tester le son', () => soundTest(1));
  top.append(logo, hello, imenLink());
  app.append(top);

  const nextId = nextLessonId(), next = allLessons().find(l => l.id === nextId), np = parcoursOf(nextId);
  const li = np.lessons.findIndex(l => l.id === nextId), pi = PARCOURS.indexOf(np);
  const nst = peek(nextId), started = nst.pos > 0;
  const nAct = started ? buildSession(nextId, nst.review || []).acts : null;
  const partNow = started && nAct[nst.pos] ? partOf(nAct[nst.pos].step) : 0;
  const hero = h('section', 'nk-hero');
  const photo = h('img', 'nk-hero-photo'); photo.src = 'photos/0.jpg'; photo.alt = 'Deux voisines qui se saluent';
  const info = h('div', 'nk-hero-info');
  info.append(h('span', 'nk-kicker', started ? 'Ta leçon en cours' : 'Ta prochaine leçon'));
  const lt = h('div', 'nk-hero-lesson'); lt.append(pic(next.pic, 'nk-pic big'), h('div'));
  lt.lastChild.append(h('h2', null, next.title), h('p', null, 'Parcours ' + (pi + 1) + ' · ' + np.title + ' — leçon ' + (li + 1) + ' sur ' + np.lessons.length));
  info.append(lt);
  const go = ibtn('nk-cta nk-cta-xl invite nk-go', started ? 'Continuer la leçon' : 'Commencer la leçon', 'play', started ? 'Continuer' : 'Commencer', () => openLesson(nextId));
  const dots = h('div', 'nk-part-dots'); PARTS.forEach((_, i) => dots.append(h('i', i < partNow ? 'on' : i === partNow ? 'now' : '')));
  if (next.reading) info.append(go, h('p', 'nk-small', 'Une séance de lecture · environ 10 minutes · tout est dit à voix haute'));
  else if (next.situation) info.append(go, h('p', 'nk-small', 'Une mise en situation · environ 10 minutes · en français et en arabe'));
  else if (next.writing) info.append(go, h('p', 'nk-small', 'Une séance d\'écriture · environ 10 minutes · tout est dit à voix haute'));
  else info.append(go, dots, h('p', 'nk-small', 'Séance ' + (partNow + 1) + ' sur ' + PARTS.length + ' · environ 10 minutes · tout est dit à voix haute'));
  hero.append(photo, info);
  app.append(hero);

  await loadPersonal();
  if (personal.length) {
    const mv = h('section', 'nk-mavie');
    const ph = personal.find(c => c.photo);
    const cover = ph ? Object.assign(h('img', 'nk-mavie-photo'), { src: ph.photo, alt: '' }) : pic(PERSONAL_PIC, 'nk-pic big');
    const txt = h('div'); txt.append(h('span', 'nk-kicker', 'Ma vie'), h('h3', null, 'Mes phrases à moi'), h('p', 'nk-small', personal.length + ' phrase' + (personal.length > 1 ? 's' : '') + ' préparée' + (personal.length > 1 ? 's' : '') + ' par Imen'));
    mv.append(cover, txt, ibtn('nk-cta nk-mavie-go', 'Ouvrir mes phrases à moi', 'play', 'Ouvrir', () => openLesson('ma-vie')));
    app.append(mv);
  }
  await loadDecks();
  for (const d of decks) {
    const fc = h('section', 'nk-mavie nk-flashdeck');
    const first = d.cards.find(c => c.photo);
    const cover = first ? Object.assign(h('img', 'nk-mavie-photo'), { src: first.photo, alt: '' }) : pic(d.cards[0].pic || '🃏', 'nk-pic big');
    const txt = h('div'); txt.append(h('span', 'nk-kicker', 'Cartes flash'), h('h3', null, d.name), h('p', 'nk-small', d.cards.length + ' carte' + (d.cards.length > 1 ? 's' : '') + ' préparée' + (d.cards.length > 1 ? 's' : '') + ' par Imen'));
    fc.append(cover, txt, ibtn('nk-cta nk-mavie-go', 'Ouvrir les cartes ' + d.name, 'play', 'Ouvrir', () => openLesson('flash:' + d.id)));
    app.append(fc);
  }
  app.append(h('h3', 'nk-section', 'Tous les parcours'));
  const grid = h('div', 'nk-grid');
  PARCOURS.forEach((p, i) => {
    const done = p.lessons.filter(l => peek(l.id).done).length;
    const tile = btn('nk-tile' + (p === np ? ' nk-here' : ''), 'Parcours ' + (i + 1) + ' : ' + p.title, '', () => showParcours(p));
    const cover = h('span', 'nk-tile-cover'); cover.style.background = COLORS[i]; cover.append(h('span', 'nk-tile-emoji', p.pic), h('span', 'nk-num', String(i + 1)));
    const bar = h('span', 'nk-mini-bar'); const fill = h('i'); fill.style.width = Math.round(100 * done / p.lessons.length) + '%'; bar.append(fill);
    tile.append(cover, h('span', 'nk-tile-name', p.title), bar, h('span', 'nk-tile-count', done + ' / ' + p.lessons.length + ' leçons'));
    grid.append(tile);
  });
  app.append(grid);

  const lib = (await get('library')) || [];
  if (lib.length) { const foot = h('footer', 'nk-foot'); const a = h('a', 'nk-imen-course', 'Cours préparés par Imen'); a.href = 'seance.html'; foot.append(a); app.append(foot); }
  if (greet) prompt('bienvenue');
}
async function showParcours(p) {
  stopAudio();
  const i = PARCOURS.indexOf(p);
  app.className = 'nk-home'; app.replaceChildren();
  const top = h('header', 'nk-header');
  top.append(ibtn('nk-back', 'Retour à l\'accueil', 'home', 'Accueil', () => home(false)));
  const t = h('div', 'nk-hello'); t.append(h('strong', null, 'Parcours ' + (i + 1) + ' : ' + p.title), h('span', null, 'Choisis une leçon'));
  top.append(t);
  app.append(top);
  const list = h('div', 'nk-lessons');
  const nextId = nextLessonId();
  p.lessons.forEach((l, j) => {
    const st = peek(l.id);
    const state = st.done ? 'Terminée' : st.pos > 0 ? 'En cours' : l.id === nextId ? 'À faire maintenant' : 'À faire';
    const b = btn('nk-lesson' + (st.done ? ' nk-done' : '') + (l.id === nextId ? ' nk-here' : ''), 'Leçon ' + (j + 1) + ' : ' + l.title + ' (' + state + ')', '', () => openLesson(l.id));
    const cover = h('span', 'nk-lesson-cover'); cover.style.background = COLORS[i]; cover.append(h('span', 'nk-tile-emoji', l.pic), h('span', 'nk-num', String(j + 1)));
    const badge = h('span', 'nk-badge ' + (st.done ? 'done' : st.pos > 0 ? 'now' : ''));
    if (st.done) badge.append(svg('star'));
    badge.append(h('span', null, state));
    b.append(cover, h('span', 'nk-lesson-name', l.title), badge);
    list.append(b);
  });
  app.append(list);
  await seq(() => say(p.title), () => prompt('choisisLecon'));
}

// ------------------------------------------------------------------ leçon
const STEP_INFO = {
  revision: { icon: 'review', title: 'Révision', text: 'On revoit les mots déjà appris.' },
  decouverte: { icon: 'sparkle', title: 'Nouveaux mots', text: 'Regarde l\'image et écoute le mot.' },
  ecoute: { icon: 'chat', title: 'Écouter', text: 'Écoute une conversation de tous les jours.' },
  parle: { icon: 'speak', title: 'Parler', text: 'Écoute, puis répète avec le micro.' },
  sons: { icon: 'note', title: 'Les sons', text: 'Écoute bien les sons du français.' },
  lettres: { icon: 'letters', title: 'Les lettres', text: 'Apprends à reconnaître les lettres.' },
  ecriture: { icon: 'pencil', title: 'Écrire', text: 'Avec ton doigt, suis la lettre sur l\'écran.' },
  defi: { icon: 'trophy', title: 'Le défi', text: 'Réponds toute seule, comme dans la vraie vie.' },
};
// Consigne écrite (toujours visible, et toujours dite à voix haute dans l'activité).
function guideText(act) {
  return {
    discover: 'Regarde l\'image et écoute le mot.',
    repeat: 'Écoute, puis répète avec le micro.',
    dialogue: 'Écoute la conversation.',
    roleplay: act.alone ? 'Joue la conversation toute seule : à ton tour, appuie sur le micro et parle.' : 'Joue la conversation : à ton tour, répète avec le micro.',
    choose: act.read ? 'Lis le mot, et touche la bonne image.' : 'Écoute, et touche la bonne image.',
    sound: 'Écoute. Tu entends ce son dans le mot ? Touche Oui ou Non.',
    letter: act.syl ? 'Écoute, et touche le bon son.' : act.digit ? 'Écoute, et touche le bon chiffre.' : 'Écoute, et touche la bonne lettre.',
    spot: 'Touche la lettre dans le mot.',
    trace: 'Avec ton doigt, suis la lettre.',
    challenge: act.help ? 'Écoute la question. Puis dis en français ce que tu entends en arabe.' : 'Écoute la question, et réponds avec le micro.',
    situation: 'Écoute la scène, en français puis en arabe.',
    syllable: 'Regarde : deux lettres font un son.',
    readword: 'Écoute le mot, morceau par morceau.',
  }[act.type] || '';
}
const STATUS = {
  listen: ['ear', 'Écoute bien'],
  speak: ['mic', 'À toi : appuie sur le micro et parle'],
  recording: ['mic', 'Je t\'écoute… parle maintenant'],
  thinking: ['ear', 'Je vérifie ce que tu as dit…'],
  touch: ['hand', 'À toi : touche la bonne réponse'],
  yesno: ['hand', 'À toi : touche Oui ou Non'],
  trace: ['pencil', 'À toi : suis la lettre avec ton doigt'],
  next: ['check', 'Bravo ! Touche le bouton vert « Continuer »'],
  step: ['play', 'Nouvelle étape'],
  self: ['thumbUp', 'Répète à voix haute, puis touche « J\'ai répété »'],
};
let currentIntro = null, continueHints = 0;
function setStatus(kind) {
  if (!shell) return;
  const [ic, text] = STATUS[kind] || STATUS.listen;
  shell.statusIcon.innerHTML = ICON[ic]; shell.statusText.textContent = text;
  shell.status.dataset.kind = kind;
  scheduleHint(kind);
}
function setGuide(text) { if (shell) shell.consigne.textContent = text; }

// ------------------------------------------------------------------ la main qui montre
// La première fois qu'une action est demandée dans la leçon, une main animée montre où toucher.
// Si rien ne se passe pendant 12 secondes, la consigne est redite et la main revient (2 fois au plus).
const HINT_TARGETS = { touch: '.nk-choice, .nk-letter, .nk-spell-letter:not(.right), .nk-flash-front', yesno: '.nk-yes, .nk-no', speak: '.nk-mic.invite',
  trace: '.nk-trace canvas', next: '.nk-next.invite', self: '.nk-selfok' };
let hintTimer = null, hintEl = null, idleCount = 0, shownKinds = new Set();
function clearHint() {
  clearTimeout(hintTimer); hintTimer = null;
  if (hintEl) { hintEl.remove(); hintEl = null; }
  document.querySelectorAll('.hinted').forEach(e => e.classList.remove('hinted'));
}
function scheduleHint(kind, keepHand) {
  if (keepHand) { clearTimeout(hintTimer); hintTimer = null; } else clearHint();
  if (!HINT_TARGETS[kind] || !session || !shell) return;
  const act = session.acts[pos], first = !shownKinds.has(kind);
  hintTimer = setTimeout(async () => {
    const still = () => session && shell && app.contains(shell.stage) && session.acts[pos] === act && shell.status.dataset.kind === kind;
    if (!still()) return;
    if (document.body.classList.contains('talking') || failureBox) return scheduleHint(kind);
    shownKinds.add(kind);
    if (!first) {
      if (idleCount >= 2) return;
      idleCount++;
      if (kind === 'next') await prompt('continuer');
      else if (kind === 'speak' || kind === 'self') await prompt('aToi');
      else if (currentIntro) await currentIntro(true);
      if (!still()) return;
    }
    showHand(kind);
    scheduleHint(kind, true);
  }, first ? 900 : 12000);
}
document.addEventListener('pointerdown', () => { if (hintEl || hintTimer) { const k = shell && shell.status.dataset.kind; clearHint(); if (k) scheduleHint(k); } }, true);
function showHand(kind) {
  const els = [...document.querySelectorAll(HINT_TARGETS[kind])].filter(e => e.offsetParent && !e.disabled);
  if (!els.length) return;
  const r0 = els[els.length - 1].getBoundingClientRect();
  if (r0.bottom > innerHeight || r0.top < 0) els[els.length - 1].scrollIntoView({ block: 'center' });
  if (hintEl) hintEl.remove();
  const hand = h('div', 'nk-hand'); hand.innerHTML = ICON.hand; hand.setAttribute('aria-hidden', 'true');
  document.body.append(hand); hintEl = hand;
  const at = (x, y, sc) => ({ transform: `translate(${Math.round(x - 30)}px, ${Math.round(y - 6)}px) scale(${sc})` });
  const frames = [];
  let pts;
  if (kind === 'trace') {
    const r = els[0].getBoundingClientRect();
    pts = [[.3, .25], [.45, .5], [.6, .72], [.7, .3]].map(([a, b]) => [r.left + r.width * a, r.top + r.height * b]);
    frames.push(at(pts[0][0] + 60, pts[0][1] + 80, 1), ...pts.map(([x, y]) => at(x, y, .9)));
  } else {
    pts = els.map(e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    frames.push(at(pts[0][0] + 60, pts[0][1] + 90, 1));
    pts.forEach(([x, y]) => frames.push(at(x, y, 1), at(x, y, .78), at(x, y, 1)));
  }
  frames.push({ ...frames[frames.length - 1], opacity: 0 });
  els.forEach(e => e.classList.add('hinted'));
  const anim = hand.animate(frames, { duration: 700 + pts.length * 900, easing: 'ease-in-out', fill: 'forwards' });
  anim.onfinish = () => { if (hintEl === hand) { hand.remove(); hintEl = null; } els.forEach(e => e.classList.remove('hinted')); };
}

async function openLesson(id) {
  stopAudio();
  const st = lessonState(id);
  if (id === 'ma-vie') { await loadPersonal(); session = buildPersonal(); if (!session.acts.length) return home(false); }
  else if (id.startsWith('flash:')) { await loadDecks(); const d = decks.find(x => 'flash:' + x.id === id); if (!d) return home(false); session = buildFlash(d); }
  else {
    if (st.done || !st.pos) st.review = dueReview();
    session = buildSession(id, st.review || []);
    progress.last = id;
  }
  continueHints = 0; shownKinds = new Set();
  pos = st.done || id === 'ma-vie' || id.startsWith('flash:') ? 0 : Math.min(st.pos, session.acts.length - 1);
  await saveProgress();
  renderShell();
  if (pos > 0) {
    setGuide('On reprend la leçon là où tu t\'étais arrêtée.'); setStatus('listen');
    shell.stage.replaceChildren(stepCard(session.acts[pos], true));
    await prompt('reprendre');
  }
  show();
}
let shell = null;
function renderShell() {
  app.className = 'nk-lesson-view'; app.replaceChildren();
  const p = parcoursOf(session.lesson.id);
  // Panneau guide : NAHKI (qui parle), ce qu'il faut faire, la consigne et le bouton pour la réécouter.
  const side = h('aside', 'nk-side');
  const homeB = ibtn('nk-back', 'Pause, retour à l\'accueil', 'home', 'Accueil', async () => { stopAudio(); await prompt('pause'); home(false); });
  const guide = h('section', 'nk-guide');
  const face = h('div', 'nk-guide-face'); face.innerHTML = GUIDE;
  const status = h('div', 'nk-status');
  const statusIcon = h('span', 'ic'), statusText = h('span', 'tx');
  status.append(statusIcon, statusText);
  const talk = h('div', 'nk-talking'); talk.append(svg('ear'), h('span', null, 'NAHKI parle… écoute bien'));
  const consigne = h('p', 'nk-consigne');
  const replay = ibtn('nk-replay-big', 'Réécouter la consigne', 'speaker', 'Réécouter', async b => {
    stopAudio(); b.classList.add('speaking');
    if (currentIntro) await currentIntro(true); b.classList.remove('speaking');
  });
  guide.append(face, h('div', 'nk-guide-body'));
  guide.lastChild.append(talk, status, consigne, replay);
  const steps = h('ol', 'nk-steplist');
  stepsUsed().forEach((s, i) => { const li = h('li'); li.dataset.step = s.key; li.append(svg(STEP_INFO[s.key].icon), h('span', null, STEP_INFO[s.key].title), svg('check', 'ok')); steps.append(li); });
  side.append(homeB, guide, steps);
  // Zone d'activité
  const main = h('main', 'nk-main');
  const head = h('div', 'nk-main-head');
  const where = h('div', 'nk-where');
  const bar = h('div', 'nk-bar'); bar.append(h('i'));
  head.append(where, bar);
  const stage = h('div', 'nk-stage');
  const bottom = h('div', 'nk-bottom');
  main.append(head, stage, bottom);
  app.append(side, main);
  shell = { steps, bar: bar.firstChild, where, stage, bottom, status, statusIcon, statusText, consigne, lessonTitle: session.lesson.title, parcours: p };
}
function stepCard(act, resume) {
  const i = stepsUsed().findIndex(s => s.key === act.step), info = STEP_INFO[act.step];
  const c = h('section', 'nk-step-card');
  const ic = svg(info.icon, 'nk-step-icon'); ic.style.background = COLORS[i];
  c.append(ic, h('span', 'nk-kicker', resume ? 'On reprend' : 'Étape ' + (i + 1) + ' sur ' + stepsUsed().length), h('h2', null, info.title), h('p', null, info.text));
  return c;
}
async function show() {
  stopAudio();
  if (!shell || !app.contains(shell.stage)) renderShell();
  const act = session.acts[pos], prev = session.acts[pos - 1];
  const cur = stepsUsed().findIndex(s => s.key === act.step);
  shell.steps.querySelectorAll('li').forEach(e => {
    const i = stepsUsed().findIndex(s => s.key === e.dataset.step);
    e.className = i < cur ? 'done' : i === cur ? 'now' : '';
  });
  shell.where.replaceChildren(svg(STEP_INFO[act.step].icon), h('span', null, 'Étape ' + (cur + 1) + ' sur ' + stepsUsed().length + ' · ' + STEP_INFO[act.step].title), h('span', 'nk-where-lesson', shell.lessonTitle));
  { const [a, b] = partRange(session.acts, pos); shell.bar.style.width = Math.round(100 * (pos - a) / (b - a + 1)) + '%'; }
  shell.stage.replaceChildren(); shell.bottom.replaceChildren();
  currentIntro = null;
  const my = token;
  if (!prev || prev.step !== act.step) {
    // Nouvelle étape : une carte explique ce qui va se passer (image, titre, phrase, consigne orale).
    const step = STEPS.find(s => s.key === act.step);
    setGuide(STEP_INFO[act.step].text); setStatus('step');
    shell.stage.append(stepCard(act));
    let skip = false;
    const card = shell.stage.lastChild;
    const go = ibtn('nk-cta nk-next', 'Commencer l\'étape', 'arrow', 'Commencer', () => { skip = true; stopAudio(); RENDER_ACT(act); });
    shell.bottom.append(go);
    const stillHere = () => !skip && session && session.acts[pos] === act && shell.stage.contains(card);
    // Après l'annonce (ou après « Réécouter »), l'activité démarre toute seule.
    const intro = async () => {
      const t = token;
      await prompt(session.reading && step.key === 'lettres' ? 'lisLecon' : (session.writing || session.reading) && step.key === 'ecriture' ? 'ecrisLecon' : session.situation ? (step.key === 'ecoute' ? 'situation' : 'discussion') : step.prompt);
      if (t !== token || !stillHere()) return;
      await wait(700);
      if (t === token && stillHere()) RENDER_ACT(act);
    };
    currentIntro = intro;
    return intro();
  }
  RENDER_ACT(act);
}
function RENDER_ACT(act) {
  const my = token;
  idleCount = 0; clearHint();
  shell.stage.replaceChildren(); shell.bottom.replaceChildren();
  setGuide(guideText(act)); setStatus('listen');
  shell.stage.dataset.type = act.type;
  RENDER[act.type](act, my);
}
// Bouton Continuer : grand, vert, avec le mot « Continuer ». pulse = activité terminée.
function nextButton(pulse) {
  shell.bottom.querySelectorAll('.nk-next, .nk-skip').forEach(b => b.remove());
  if (!pulse) {
    const s = ibtn('nk-skip', 'Passer cette activité', 'arrow', 'Passer', advance);
    shell.bottom.append(s);
    return s;
  }
  const b = ibtn('nk-cta nk-next invite', 'Continuer', 'arrow', 'Continuer', advance);
  shell.bottom.append(b);
  // Sur téléphone, le bouton peut être sous l'écran : on le fait apparaître.
  requestAnimationFrame(() => { const r = b.getBoundingClientRect(); if (r.bottom > innerHeight) b.scrollIntoView({ block: 'end', behavior: 'smooth' }); });
  setStatus('next');
  return b;
}
async function record(act, outcome) {
  const st = lessonState(session.lesson.id);
  const s = st.stats[act.id] || (st.stats[act.id] = { ok: 0, ko: 0, oral: [] });
  if (outcome === true) s.ok++; else if (outcome === false) s.ko++;
  else if (outcome) s.oral.push(outcome);
  noteWord(act, outcome);
  await saveProgress();
}
async function advance() {
  stopAudio();
  const st = lessonState(session.lesson.id);
  if (pos + 1 >= session.acts.length) {
    st.done = true; st.pos = 0; await saveProgress();
    return finish();
  }
  const endPart = partOf(session.acts[pos + 1].step) !== partOf(session.acts[pos].step);
  pos++; st.pos = pos; await saveProgress();
  if (endPart) return partEnd(partOf(session.acts[pos - 1].step));
  show();
}
// Fin d'une séance de 10 minutes : on félicite, on propose d'arrêter (conseillé) ou de continuer.
async function partEnd(k) {
  shell.stage.replaceChildren(); shell.bottom.replaceChildren();
  shell.bar.style.width = '100%';
  setGuide('Bravo ! Cette séance est finie. La suite demain, ou maintenant si tu veux.'); setStatus('next');
  const c = h('section', 'nk-step-card nk-end nk-part-end');
  const dots = h('div', 'nk-part-dots'); PARTS.forEach((_, i) => dots.append(h('i', i <= k ? 'on' : '')));
  c.append(svg('trophy', 'nk-step-icon'), dots, h('span', 'nk-kicker', 'Séance ' + (k + 1) + ' sur ' + PARTS.length + ' terminée'), h('h2', null, 'Bravo Sondes !'), h('p', null, 'C\'est fini pour aujourd\'hui. À demain !'));
  shell.stage.append(c);
  shell.bottom.append(ibtn('nk-cta nk-next invite', 'Fini pour aujourd\'hui, retour à l\'accueil', 'home', 'Fini', () => home(false)),
    ibtn('nk-cta ghost nk-more', 'Continuer maintenant', 'arrow', 'Encore', () => show()));
  const corr = correctionWords(session.acts.filter(a => partOf(a.step) === k)), cb = corr.length && correctionBox(corr);
  if (cb) shell.stage.append(cb.box);
  currentIntro = () => seq(() => prompt('finSeance'), () => cb && cb.play());
  await currentIntro();
}
async function finish() {
  shell.stage.replaceChildren(); shell.bottom.replaceChildren();
  shell.bar.style.width = '100%';
  shell.steps.querySelectorAll('li').forEach(e => e.className = 'done');
  setGuide('La leçon est finie. Bravo Sondes !'); setStatus('next');
  const c = h('section', 'nk-step-card nk-end');
  c.append(svg('trophy', 'nk-step-icon'), h('span', 'nk-kicker', 'Leçon terminée'), h('h2', null, 'Bravo Sondes !'), h('p', null, session.lesson.title + ' : c\'est fini pour aujourd\'hui.'));
  shell.stage.append(c);
  shell.bottom.append(ibtn('nk-cta nk-next invite', 'Retour à l\'accueil', 'home', 'Accueil', () => home(false)));
  const lastPart = partOf(session.acts[session.acts.length - 1].step);
  const corr = correctionWords(session.acts.filter(a => partOf(a.step) === lastPart)), cb = corr.length && correctionBox(corr);
  if (cb) shell.stage.append(cb.box);
  currentIntro = () => seq(() => prompt('fin'), () => cb && cb.play());
  await currentIntro();
}

// ------------------------------------------------------------------ éléments communs
function card(emoji, text, cls = '', word = text) {
  const c = h('section', 'nk-card ' + cls);
  c.append(pic(emoji, 'nk-pic xl', word));
  if (text) c.append(phraseEl(text));
  return c;
}
function phraseEl(text) {
  const p = h('p', 'nk-phrase');
  text.split(/\s+/).forEach(w => { const s = h('span', 'w', w); s.dataset.key = Check.normalize(w); p.append(s, ' '); });
  return p;
}
function markWords(container, res) {
  container.querySelectorAll('.nk-phrase .w').forEach(s => {
    s.classList.remove('ok', 'miss', 'fragile');
    const k = s.dataset.key; if (!k) return;
    const parts = k.split(' ');
    if (parts.some(x => res.missing.includes(x))) s.classList.add('miss');
    else if (parts.some(x => res.fragile.includes(x))) s.classList.add('fragile');
    else s.classList.add('ok');
  });
}
// Le bouton « Réécouter » du guide rejoue toute la consigne de l'activité en cours.
// after() s'exécute quand la consigne a été entendue en entier, la première fois OU après « Réécouter » :
// toucher « Réécouter » ne peut donc jamais bloquer l'activité.
function setIntro(fn, after) {
  const act = session && session.acts[pos];
  const wrapped = async again => {
    const ok = await fn(again);
    if (after && session && session.acts[pos] === act && shell && app.contains(shell.stage)) after();
    return ok;
  };
  currentIntro = wrapped;
  return wrapped;
}
function listenButtons(getText, voice) {
  const row = h('div', 'nk-listen');
  const play = ibtn('nk-pill', 'Écouter le mot', 'speaker', 'Écouter', async b => { stopAudio(); b.classList.add('speaking'); await say(getText(), voice); b.classList.remove('speaking'); });
  const slow = ibtn('nk-pill', 'Écouter lentement', 'turtle', 'Lentement', async b => { stopAudio(); b.classList.add('speaking'); await say(getText(), voice, SLOW); b.classList.remove('speaking'); });
  row.append(play, slow);
  return row;
}
const FEEDBACK = { bravo: ['check', 'Bravo !'], bien: ['check', 'Très bien !'], presque: ['star', 'Presque ! Encore une fois'], encore: ['again', 'Essaie encore'], rien: ['ear', 'Je n\'ai rien entendu'] };

// ------------------------------------------------------------------ moteur oral
// Écoute → « À toi ! » → micro → reconnaissance → retour adapté → aide ciblée mot par mot.
function oralExercise({ container, text, intro, onDone, compact, noModel }) {
  let tries = 0, rec = null, busy = false, lastRec = null, coaching = null;
  const zone = h('div', 'nk-oral' + (compact ? ' compact' : ''));
  const mic = btn('nk-mic', 'Appuyer pour parler', '', onMic);
  mic.innerHTML = '<span class="ring"></span>' + MIC_SVG;
  const micLabel = h('span', 'nk-mic-label', '');
  const face = h('div', 'nk-feedback');
  const actions = h('div', 'nk-actions');
  const mine = ibtn('nk-pill', 'Écouter ma voix', 'headphones', 'Ma voix', async () => { if (lastRec && !busy) { busy = true; await Voice.playSamples(lastRec.samples, lastRec.sampleRate); busy = false; } });
  const again = ibtn('nk-pill', 'Recommencer', 'again', 'Recommencer', () => { if (!busy) { done.called = false; coaching = null; resetMarks(); start(false); } });
  actions.append(mine, again);
  const micWrap = h('div', 'nk-mic-wrap'); micWrap.append(mic, micLabel);
  zone.append(micWrap, face, actions);
  container.append(zone);
  mine.hidden = true; actions.hidden = true;

  function resetMarks() { container.querySelectorAll('.nk-phrase .w').forEach(s => s.classList.remove('ok', 'miss', 'fragile', 'focus')); }
  function setMic(state) {
    mic.classList.remove('invite', 'recording', 'thinking');
    if (state) mic.classList.add(state);
    mic.disabled = state === 'off' || state === 'thinking';
    micLabel.textContent = { invite: 'Appuie et parle', recording: 'Je t\'écoute… (touche pour arrêter)', thinking: 'Je vérifie…', off: 'Écoute d\'abord' }[state] || '';
    if (state === 'invite') setStatus('speak'); else if (state === 'recording') setStatus('recording'); else if (state === 'thinking') setStatus('thinking'); else if (state === 'off') setStatus('listen');
  }
  function showFeedback(level) {
    face.replaceChildren();
    if (!level) return;
    const [ic, t] = FEEDBACK[level];
    face.className = 'nk-feedback ' + level;
    face.append(svg(ic), h('span', null, t));
  }
  const target = () => coaching || text;

  async function start(withIntro = true) {
    busy = true; setMic('off'); showFeedback(null); actions.hidden = true;
    const alone = noModel && withIntro && tries === 0;
    const ok = alone ? await seq(() => intro ? intro() : prompt('role')) : await seq(
      () => withIntro && intro && !noModel ? intro() : prompt('ecoute'),
      () => say(target(), 'F', coaching ? SLOW : 1),
      () => coaching ? null : wait(250), () => coaching ? null : sayArabic(text), // pour qu'elle comprenne ce qu'elle dit
      () => prompt('aToi'));
    if (!ok) return;
    busy = false;
    if (oralMode === 'voice') setMic('invite');
    else selfCheck();
  }

  function selfCheck() {
    // Sans micro ou sans reconnaissance : Sondes répète, puis confirme elle-même. Aucun retour inventé.
    setMic('off'); micWrap.hidden = true; setStatus('self');
    actions.hidden = false;
    if (!zone.querySelector('.nk-selfok')) actions.append(ibtn('nk-pill nk-selfok', 'J\'ai répété', 'thumbUp', 'J\'ai répété', () => { record(currentAct(), { level: 'auto' }); onDone('auto'); }));
  }

  async function onMic() {
    if (rec) { rec.stop(); return; }
    if (busy) return;
    stopAudio(); busy = true; showFeedback(null); actions.hidden = true;
    setMic('recording');
    try {
      window.__nkTarget = target();
      rec = Voice.record();
      rec.onLevel(l => { mic.firstChild.style.transform = 'scale(' + (1 + l * 0.4) + ')'; });
      const r = await rec.done; rec = null;
      lastRec = r.spoke ? r : null;
      let res;
      if (!r.spoke) res = { level: 'rien', found: [], missing: [], fragile: [] };
      else { setMic('thinking'); const heard = await Voice.recognize(r.samples, r.sampleRate, target()); res = Check.compare(target(), heard); res.heard = heard.free; }
      await feedback(res);
    } catch (e) { rec = null; busy = false; unavailable(e); }
  }

  async function feedback(res) {
    tries++;
    const act = currentAct();
    record(act, { level: res.level, heard: res.heard || '', target: target(), coaching: !!coaching });
    setMic('off');
    mine.hidden = !lastRec;
    if (!coaching && res.level !== 'rien') markWords(container, res);
    showFeedback(res.level);

    if (coaching) {
      coaching = null;
      await seq(() => prompt(res.level === 'bravo' || res.level === 'bien' ? 'bravo' : 'bienTravaille'));
      resetMarks();
      return start(false);
    }
    if (res.level === 'bravo') {
      cheer();
      return done('bravo');
    }
    if (tries >= MAX_TRIES) { await prompt('bienTravaille'); return done(res.level); }
    if (res.level === 'rien') { await prompt('rien'); busy = false; setMic('invite'); actions.hidden = false; return; }

    const weak = res.missing[0] || res.fragile[0];
    const many = wordsOf(text).length > 1;
    if (weak && many && fileFor(weak)) {
      await prompt(res.level === 'bien' ? 'tresBien' : 'presque');
      container.querySelectorAll('.nk-phrase .w').forEach(s => s.classList.toggle('focus', s.dataset.key.split(' ').includes(weak)));
      coaching = weak;
      await seq(() => prompt('mot'), () => say(weak, 'F', SLOW), () => wait(300), () => say(weak), () => prompt('aToi'));
      busy = false; setMic('invite'); actions.hidden = false;
      return;
    }
    if (res.level === 'bien') { cheer(); return done('bien'); }
    await seq(() => prompt('presque'), () => say(text, 'F', SLOW), () => prompt('aToi'));
    busy = false; setMic('invite'); actions.hidden = false;
  }

  function done(level) { done.called = true; busy = false; actions.hidden = false; setMic(null); micLabel.textContent = ''; mic.disabled = false; onDone(level); }

  function unavailable(err) {
    oralMode = 'listen';
    const msg = String((err && (err.name || err.message)) || '');
    const note = h('p', 'nk-note');
    if (/NotAllowed|Permission/i.test(msg)) { note.textContent = 'Micro refusé : réglages du navigateur → ce site → Micro → Autoriser. En attendant, Sondes répète sans vérification.'; prompt('micro'); }
    else if (/NotFound/i.test(msg)) note.textContent = 'Aucun micro détecté. Sondes répète sans vérification.';
    else note.textContent = 'Reconnaissance vocale indisponible (' + msg + '). Sondes répète sans vérification.';
    zone.append(note);
    selfCheck();
  }

  // Après « Réécouter » : si l'exercice attendait la fin de la consigne, le micro s'active.
  function ready() {
    if (rec || done.called) return;
    if (!busy && mic.classList.contains('invite')) return;
    busy = false;
    if (oralMode === 'voice') setMic('invite'); else selfCheck();
  }
  return { start, ready };
}
const currentAct = () => session.acts[pos];

// ------------------------------------------------------------------ activités
const RENDER = {
  // Carte flash : l'image d'abord ; Sondes dit le mot, retourne la carte, entend la réponse,
  // puis dit elle-même si elle savait. Une carte « pas sue » revient une fois à la fin.
  async flash(act, my) {
    const c = h('section', 'nk-card nk-flash');
    const front = btn('nk-flash-front', 'Retourner la carte', '', () => flip());
    front.append(pic(act.pic, 'nk-pic xl', act.text), h('span', 'nk-flash-q', '?'));
    c.append(front); shell.stage.append(c);
    let flipped = false;
    const rate = (knew) => async () => {
      stopAudio(); clearHint();
      const t = token;
      c.querySelectorAll('.nk-flash-rate button').forEach(b => b.disabled = true);
      await record(act, knew ? 'su' : 'pas su');
      if (!knew && !act.again) session.acts.push({ ...act, id: act.id + '-bis', again: true });
      if (knew) cheer(); else await prompt('flashRevoir');
      if (t === token) advance();
    };
    async function flip() {
      if (flipped) return; flipped = true;
      stopAudio(); clearHint();
      const t = token;
      c.classList.add('flipped'); front.disabled = true;
      const q = front.querySelector('.nk-flash-q'); if (q) q.remove();
      c.append(phraseEl(act.text));
      setStatus('listen');
      if (!(await seq(() => say(act.text), () => wait(250), () => sayArabic(act.text), () => wait(300)))) return;
      if (t !== token) return;
      const row = h('div', 'nk-flash-rate');
      row.append(ibtn('nk-yes nk-flash-yes', 'Je savais', 'thumbUp', 'Je savais', rate(true)), ibtn('nk-no nk-flash-no', 'Je ne savais pas', 'thumbDown', 'À revoir', rate(false)));
      c.append(row);
      currentIntro = () => seq(() => say(act.text), () => prompt('flashSavais'));
      await prompt('flashSavais');
      if (t === token) setStatus('yesno');
    }
    setIntro(() => prompt('flashDevine'), () => setStatus('touch'))();
  },

  async discover(act, my) {
    const c = card(act.pic, act.text, 'nk-discover');
    shell.stage.append(c, listenButtons(() => act.text));
    const first = session.acts.findIndex(a => a.type === 'discover') === pos;
    let seen = false;
    setIntro(again => seq(() => first || again ? prompt('regarde') : null, () => say(act.text), () => wait(250), () => sayArabic(act.text), () => wait(400), () => say(act.text, 'F', SLOW)),
      () => { nextButton(true); if (!seen) { seen = true; record(act, 'vu'); } })();
  },

  async repeat(act, my) {
    const c = card(act.pic, act.text, 'nk-repeat');
    c.append(listenButtons(() => act.text));
    shell.stage.append(c);
    const ex = oralExercise({ container: shell.stage, text: act.text, onDone: () => nextButton(true) });
    setIntro(() => seq(() => prompt('ecoute'), () => say(act.text), () => wait(250), () => sayArabic(act.text), () => wait(200), () => prompt('aToi')), () => ex.ready());
    nextButton(false);
    ex.start();
  },

  async challenge(act, my) {
    const c = card(act.scene, null, 'nk-challenge');
    const answer = phraseEl(act.a); answer.classList.add('nk-answer'); c.append(answer);
    const hint = ibtn('nk-pill', 'Écouter la réponse', 'speaker', 'Écouter la réponse', async () => { stopAudio(); await say(act.a); });
    const row = h('div', 'nk-listen'); row.append(hint); c.append(row);
    // Mise en situation : la phrase à dire est aussi écrite et dite en arabe.
    const tr = act.help && tradOf(act.a);
    if (tr) {
      const ar = h('p', 'nk-sit-ar', tr.ar); ar.dir = 'rtl'; ar.lang = 'ar'; c.insertBefore(ar, answer);
      row.append(ibtn('nk-pill', 'Écouter en arabe ce que tu veux dire', 'speaker', 'En arabe', async () => { stopAudio(); await sayArabic(act.a); }));
    }
    shell.stage.append(c);
    const askQ = () => tr ? seq(() => say(act.q, act.qVoice), () => wait(250), () => sayArabic(act.q), () => wait(300), () => sayArabic(act.a), () => wait(200), () => prompt('reponds')) : seq(() => say(act.q, act.qVoice), () => wait(250), () => sayArabic(act.q), () => wait(200), () => prompt('role'));
    const ex = oralExercise({ container: shell.stage, text: act.a, intro: askQ, noModel: true, onDone: () => nextButton(true) });
    setIntro(askQ, () => ex.ready());
    nextButton(false);
    ex.start();
  },

  async situation(act, my) {
    const box = h('section', 'nk-situation');
    const head = h('div', 'nk-sit-head'); head.append(pic(act.scene, 'nk-pic lg nk-scene'));
    const items = [{ who: 'ctx', text: act.context[0], ar: act.context[1] }, ...act.lines.map(([who, text, ar]) => ({ who, text, ar }))];
    const rows = items.map((it, i) => {
      const r = h('div', 'nk-sit-row ' + (it.who === 'ctx' ? 'ctx' : it.who === 'S' ? 'me' : 'other'));
      if (it.who !== 'ctx') { const av = h('span', 'nk-avatar'); av.innerHTML = AVATAR[it.who] || AVATAR.F; r.append(av); }
      const t = h('div', 'nk-sit-text'), ar = h('p', 'nk-sit-ar', (tradOf(it.text) || it).ar); ar.dir = 'rtl'; ar.lang = 'ar';
      t.append(h('p', 'nk-sit-fr', it.text), ar);
      r.append(t, ibtn('nk-pill nk-sit-play', 'Réécouter cette phrase en français et en arabe', 'speaker', '', async () => { stopAudio(); await readOne(i); }));
      (i === 0 ? head : box).append(r);
      return r;
    });
    box.prepend(head);
    shell.stage.append(box);
    const voice = it => it.who === 'M' ? 'M' : 'F';
    async function readOne(i) {
      const my = token;
      rows.forEach((r, j) => r.classList.toggle('speaking', j === i));
      rows[i].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      setStatus('listen');
      const ok = await seq(() => say(items[i].text, voice(items[i])), () => wait(250), () => sayArabic(items[i].text), () => wait(450));
      if (my === token) rows[i].classList.remove('speaking');
      return ok;
    }
    let heard = false;
    setIntro(async () => {
      talking(1);
      try { for (let i = 0; i < items.length; i++) if (!(await readOne(i))) return false; } finally { talking(-1); }
      return true;
    }, () => { if (!heard) { heard = true; record(act, 'écouté'); } nextButton(true); })();
  },

  async syllable(act, my) {
    // B + A = BA : les deux lettres glissent l'une vers l'autre et se collent.
    const c = h('section', 'nk-card nk-syllable');
    const row = h('div', 'nk-syl-row');
    const v = act.syl.slice(act.c.length);
    row.append(h('span', 'nk-syl-l c', act.c), h('span', 'nk-syl-op', '+'), h('span', 'nk-syl-l v', v), h('span', 'nk-syl-op', '='), h('span', 'nk-syl-res', act.syl));
    c.append(row);
    c.append(listenButtons(() => act.say));
    shell.stage.append(c);
    let seen = false;
    const first = session.acts.findIndex(a => a.type === 'syllable') === pos;
    requestAnimationFrame(() => c.classList.add('joined'));
    setIntro(again => seq(() => first || again ? prompt('syllabe') : null, () => say(act.say)),
      () => { nextButton(true); if (!seen) { seen = true; record(act, 'vu'); } })();
  },

  async readword(act, my) {
    // Le mot découpé en syllabes : on l'entend morceau par morceau, puis l'image apparaît.
    const c = h('section', 'nk-card nk-readcard');
    const p = pic(act.pic, 'nk-pic xl nk-read-pic', act.text);
    const parts = h('div', 'nk-read-parts');
    act.parts.forEach((t, i) => { const s = h('span', 'nk-read-part', t); s.style.setProperty('--i', i); parts.append(s); });
    c.append(p, parts, listenButtons(() => act.say));
    shell.stage.append(c);
    let seen = false;
    const first = session.acts.findIndex(a => a.type === 'readword') === pos;
    setIntro(again => seq(() => first || again ? prompt('ecouteMot') : null, () => { c.classList.add('reading'); return say(act.say); }, () => { c.classList.add('shown'); return wait(300); }),
      () => { nextButton(true); if (!seen) { seen = true; record(act, 'lu'); } })();
  },

  async dialogue(act, my) {
    const box = dialogueBox(act);
    shell.stage.append(box.el);
    let heard = false;
    setIntro(async () => { if (await playDialogue(box, act.lines)) reveal(); });
    function reveal() { if (!heard) { heard = true; record(act, 'écouté'); } nextButton(true); }
    if (!(await playDialogue(box, act.lines, false))) return;
    reveal();
  },

  async roleplay(act, my) {
    const box = dialogueBox(act);
    if (act.alone) box.el.classList.add('alone');
    shell.stage.append(box.el);
    nextButton(false);
    const alive = () => session && session.acts[pos] === act && app.contains(box.el);
    let current = null, curEx = null;
    setIntro(() => current ? current() : prompt('role'), () => curEx && curEx.ready());
    for (let i = 0; i < act.lines.length; i++) {
      if (!alive()) return;
      const [who, line] = act.lines[i];
      box.focus(i);
      if (who !== 'S') { setStatus('listen'); if (await seq(() => say(line, who === 'M' ? 'M' : 'F'))) { await wait(250); await sayArabic(line); } continue; }
      const slot = h('div', 'nk-role-slot'); box.rows[i].append(slot);
      current = () => seq(() => act.alone ? prompt('role') : prompt('ecoute'), () => act.alone ? null : say(line), () => wait(250), () => sayArabic(line), () => wait(200), () => act.alone ? null : prompt('aToi'));
      await new Promise(resolve => {
        const ex = oralExercise({ container: box.rows[i], text: line, compact: true, noModel: !!act.alone, intro: act.alone ? () => seq(() => prompt('role'), () => wait(250), () => sayArabic(line)) : null, onDone: () => { slot.remove(); box.rows[i].querySelector('.nk-oral').remove(); box.rows[i].classList.add('done'); resolve(); } });
        curEx = ex;
        ex.start();
      });
      curEx = null;
    }
    if (!alive()) return;
    box.focus(-1);
    await prompt('bravo');
    nextButton(true);
  },

  async choose(act, my) {
    const grid = h('div', 'nk-choices');
    let solved = false, wrong = false, helped = false;
    act.options.forEach(o => {
      const b = btn('nk-choice', o.text, '', async el => {
        if (solved) return;
        stopAudio();
        if (o.text === act.target.text) {
          solved = true; el.classList.add('right'); record(act, !wrong && !helped);
          const tr = tradOf(o.text);
          if (tr && wrong) { const ar = h('span', 'nk-choice-ar', tr.ar); ar.dir = 'rtl'; ar.lang = 'ar'; el.append(ar); }
          cheer(el); nextButton(true);
          await say(o.text);
          if (tr) { await wait(250); await sayArabic(o.text); } // correction : le mot en arabe
        } else {
          wrong = true; el.classList.add('wrong'); setTimeout(() => el.classList.remove('wrong'), 600);
          noteWord(act, false); saveProgress();
          cross(el); setStatus('touch');
        }
      });
      b.append(pic(o.pic, 'nk-pic lg', o.text));
      grid.append(b);
    });
    if (act.read) {
      // Lecture : le mot est écrit, Sondes le lit et touche l'image. Le bouton « Écouter » l'aide si besoin.
      const word = h('div', 'nk-readword'); word.append(h('span', 'nk-readword-w', act.read), ibtn('nk-pill', 'Écouter le mot', 'speaker', 'Écouter', async () => { stopAudio(); helped = true; await say(act.target.text); setStatus('touch'); }));
      shell.stage.append(word, grid);
      setIntro(() => prompt('lisMot'), () => { if (!solved) setStatus('touch'); })();
      return;
    }
    shell.stage.append(grid);
    const first = !session.acts.slice(0, pos).some(a => a.type === 'choose' && a.step === act.step);
    setIntro(again => seq(() => first || again ? prompt('touche') : null, () => say(act.target.text)), () => { if (!solved) setStatus('touch'); })();
  },

  async sound(act, my) {
    const c = card(act.word.pic, null, 'nk-sound', act.word.text);
    const chip = h('div', 'nk-letter-chip'); chip.append(h('small', null, 'le son'), document.createTextNode(act.letter.length > 3 ? act.sound : act.letter)); c.append(chip);
    shell.stage.append(c);
    const ex = LETTER_SOUNDS[act.letter];
    const answers = h('div', 'nk-yesno');
    let solved = false, wrong = false;
    const choose = async (val, el) => {
      if (solved) return; stopAudio();
      if (val === act.answer) {
        solved = true; el.classList.add('right'); record(act, !wrong);
        cheer(el); nextButton(true);
      } else { wrong = true; el.classList.add('wrong'); setTimeout(() => el.classList.remove('wrong'), 600); cross(el); setStatus('yesno'); }
    };
    answers.append(ibtn('nk-yes', 'Oui, j\'entends le son', 'thumbUp', 'Oui', el => choose(true, el)), ibtn('nk-no', 'Non, je n\'entends pas le son', 'thumbDown', 'Non', el => choose(false, el)));
    shell.stage.append(answers);
    const firstSound = !session.acts.slice(0, pos).some(a => a.type === 'sound' && a.letter === act.letter);
    setIntro(again => seq(() => firstSound || again ? say(ex) : null, () => firstSound || again ? wait(300) : null, () => say(act.word.text), () => wait(250), () => sayArabic(act.word.text), () => wait(200), () => firstSound || again ? prompt('son') : null), () => { if (!solved) setStatus('yesno'); })();
  },

  async letter(act, my) {
    const ex = act.say || LETTER_SOUNDS[act.letter] || act.letter;
    const grid = h('div', 'nk-letters' + (act.syl ? ' syl' : ''));
    let solved = false, wrong = false;
    [...new Set(act.choices)].forEach(l => grid.append(btn('nk-letter', l, l, async el => {
      if (solved) return; stopAudio();
      if (l === act.letter) { solved = true; el.classList.add('right'); record(act, !wrong); cheer(el); nextButton(true); }
      else { wrong = true; el.classList.add('wrong'); setTimeout(() => el.classList.remove('wrong'), 600); cross(el); setStatus('touch'); }
    })));
    shell.stage.append(grid);
    setIntro(() => seq(() => prompt(act.syl ? 'touchSyllabe' : act.digit ? 'chiffre' : 'lettre'), () => say(ex)), () => { if (!solved) setStatus('touch'); })();
  },

  async spot(act, my) {
    const c = card(act.word.pic, null, 'nk-spot', act.word.text);
    const word = h('div', 'nk-spell');
    let left = 0, wrong = false;
    const L = act.letter, text = act.word.text, tokens = [];
    for (let i = 0; i < text.length;) {
      if (text.substr(i, L.length).toUpperCase() === L) { tokens.push([text.substr(i, L.length), true]); i += L.length; }
      else { tokens.push([text[i], false]); i++; }
    }
    tokens.forEach(([ch, match]) => {
      if (ch === ' ') { word.append(h('span', 'gap')); return; }
      if (match) left++;
      word.append(btn('nk-spell-letter', ch, ch, async el => {
        if (el.classList.contains('right')) return;
        stopAudio();
        if (match) { el.classList.add('right'); left--; if (!left) { record(act, !wrong); cheer(el); nextButton(true); say(act.word.text); } }
        else { wrong = true; el.classList.add('wrong'); setTimeout(() => el.classList.remove('wrong'), 600); cross(el); setStatus('touch'); }
      }));
    });
    c.append(word);
    shell.stage.append(c);
    setIntro(() => seq(() => say(act.word.text), () => wait(250), () => sayArabic(act.word.text), () => wait(200), () => prompt('lettre'), () => say(LETTER_SOUNDS[act.letter])), () => { if (left) setStatus('touch'); })();
  },

  async trace(act, my) {
    const L1 = act.glyph.toUpperCase();
    const sound = act.say || (act.spell ? LETTER_SOUNDS[L1] : act.word ? act.word.text : LETTER_SOUNDS[L1]) || act.glyph;
    const isMark = !/[A-Za-zÀ-ÿ0-9]/.test(act.glyph);
    const key = act.free ? 'libre' : isMark ? 'traceTrait' : act.word && !act.spell ? 'traceMot' : 'trace';
    let missing = false;
    const t = tracer(act.glyph, async () => { record(act, act.free ? 'écrit seule' : 'tracé'); cheer(); nextButton(true); }, { free: act.free, onMiss: async () => { if (missing) return; missing = true; stopAudio(); await prompt('libreEncore'); t.clear(); await t.peek(); missing = false; } });
    const wrap = h('section', 'nk-trace-wrap');
    if (act.word) wrap.append(pic(act.word.pic, 'nk-pic md', act.word.text));
    if (act.spell) { // le mot entier, la lettre à écrire en couleur
      const w = h('div', 'nk-spell');
      [...act.spell.w].forEach((c, i) => w.append(h('span', i < act.spell.i ? 'done' : i === act.spell.i ? 'now' : '', c)));
      wrap.append(w);
    }
    wrap.append(t.el);
    const row = h('div', 'nk-listen'); row.append(ibtn('nk-pill', 'Effacer et recommencer', 'again', 'Effacer', () => t.clear()));
    if (act.free) row.append(ibtn('nk-pill', 'Revoir le modèle', 'eye', 'Revoir', () => t.peek()));
    wrap.append(row);
    shell.stage.append(wrap);
    setIntro(() => seq(() => prompt(key), () => say(sound), async () => { if (act.free) await t.peek(); }), () => setStatus('trace'))();
  },
};

function dialogueBox(act) {
  const el = h('section', 'nk-dialogue');
  el.append(pic(act.scene, 'nk-pic md nk-scene'));
  const rows = act.lines.map(([who, line]) => {
    const r = h('div', 'nk-line ' + (who === 'S' ? 'me' : 'other'));
    const av = h('span', 'nk-avatar'); av.innerHTML = AVATAR[who] || AVATAR.F;
    r.append(av, h('p', 'nk-bubble', line));
    el.append(r);
    return r;
  });
  return { el, rows, focus(i) { rows.forEach((r, j) => r.classList.toggle('speaking', j === i)); if (rows[i]) rows[i].scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } };
}
// Joue le dialogue réplique par réplique. Renvoie false si la lecture a été interrompue.
async function playDialogue(box, lines, restart = true) {
  if (restart) stopAudio();
  const my = token;
  setStatus('listen');
  for (let i = 0; i < lines.length; i++) {
    if (my !== token) return false;
    box.focus(i);
    await say(lines[i][1], lines[i][0] === 'M' ? 'M' : 'F');
    if (my !== token) return false;
    await wait(150); await sayArabic(lines[i][1]); // chaque réplique traduite à l'oral
    await wait(250);
  }
  if (my !== token) return false;
  box.focus(-1);
  return true;
}

// Tracé : la lettre modèle en pointillés ; le tracé est validé quand il couvre une bonne
// partie du modèle (mesure de recouvrement, pas une note de qualité du geste).
// En mode « libre » (écrire de mémoire), le modèle est montré puis caché : la même mesure
// est faite sur la forme cachée, et un tracé qui déborde trop (gribouillage) n'est pas validé.
function tracer(glyph, onDone, opts = {}) {
  const W = 360, H = 300, free = !!opts.free;
  const el = h('div', 'nk-trace' + (free ? ' free' : ''));
  const canvas = h('canvas'); canvas.width = W; canvas.height = H; el.append(canvas);
  const ctx = canvas.getContext('2d');
  const font = (glyph.length > 2 ? 110 : 230) + 'px "Andika", "Comic Sans MS", "Segoe Print", sans-serif';
  const mask = document.createElement('canvas'); mask.width = W; mask.height = H;
  const m = mask.getContext('2d');
  m.font = font; m.textAlign = 'center'; m.textBaseline = 'middle'; m.fillText(glyph, W / 2, H / 2 + 10);
  const md = m.getImageData(0, 0, W, H).data;
  const pts = [];
  for (let y = 0; y < H; y += 6) for (let x = 0; x < W; x += 6) if (md[(y * W + x) * 4 + 3] > 128) pts.push([x, y]);
  const hit = new Uint8Array(pts.length);
  const R = free ? 26 : 22, NEED = free ? 0.5 : 0.6;
  let finished = false, last = null, ink = 0, outside = 0, showing = !free, strokes = [];
  function drawModel() {
    ctx.clearRect(0, 0, W, H);
    ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (showing) {
      ctx.fillStyle = '#efe2f0'; ctx.fillText(glyph, W / 2, H / 2 + 10);
      ctx.setLineDash([6, 8]); ctx.lineWidth = 3; ctx.strokeStyle = '#a64ca6'; ctx.strokeText(glyph, W / 2, H / 2 + 10); ctx.setLineDash([]);
    } else { // lignes d'écriture seulement
      ctx.strokeStyle = '#e6d3e8'; ctx.lineWidth = 2; ctx.setLineDash([10, 10]);
      for (const y of [70, 230]) { ctx.beginPath(); ctx.moveTo(20, y); ctx.lineTo(W - 20, y); ctx.stroke(); }
      ctx.setLineDash([]);
    }
    ctx.strokeStyle = '#7b1f7f'; ctx.lineWidth = 16; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const st of strokes) { ctx.beginPath(); ctx.moveTo(...st[0]); for (const q of st) ctx.lineTo(...q); ctx.stroke(); }
  }
  drawModel();
  const point = e => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height]; };
  function mark(p) {
    let near = false;
    for (let i = 0; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - p[0], pts[i][1] - p[1]); if (d < R) { hit[i] = 1; near = true; } else if (d < 34) near = true; }
    ink++; if (!near) outside++;
  }
  // On juge le tracé seulement quand Sondes s'arrête d'écrire (pause), jamais au milieu d'une lettre.
  let judge = null;
  const PAUSE = free ? 2500 : 2000;
  canvas.addEventListener('pointerdown', e => { clearTimeout(judge); canvas.setPointerCapture(e.pointerId); last = point(e); strokes.push([last]); ctx.beginPath(); ctx.moveTo(...last); mark(last); });
  canvas.addEventListener('pointermove', e => {
    if (!last) return; const p = point(e);
    const steps = Math.ceil(Math.hypot(p[0] - last[0], p[1] - last[1]) / 6);
    for (let s = 1; s <= steps; s++) mark([last[0] + (p[0] - last[0]) * s / steps, last[1] + (p[1] - last[1]) * s / steps]);
    strokes[strokes.length - 1].push(p);
    ctx.lineTo(...p); ctx.stroke(); last = p;
  });
  canvas.addEventListener('pointerup', () => {
    last = null;
    clearTimeout(judge);
    judge = setTimeout(() => {
      if (finished || last || !el.isConnected) return;
      const cover = hit.reduce((a, b) => a + b, 0) / Math.max(1, pts.length);
      const neat = !free || outside / Math.max(1, ink) <= 0.35;
      if (cover >= NEED && neat) { finished = true; el.classList.add('done'); onDone(); }
      else if (free && !neat && ink > 40 && opts.onMiss) opts.onMiss();
    }, (window.__nkTracePause ?? PAUSE));
  });
  return {
    el,
    clear() { clearTimeout(judge); hit.fill(0); ink = 0; outside = 0; strokes = []; finished = false; el.classList.remove('done'); drawModel(); },
    // Mode libre : montre le modèle 4 secondes, puis le cache.
    async peek() { if (!free) return; showing = true; drawModel(); el.classList.add('peek'); await wait(4000); showing = false; el.classList.remove('peek'); drawModel(); },
    coverage: () => hit.reduce((a, b) => a + b, 0) / Math.max(1, pts.length),
  };
}

// ------------------------------------------------------------------ démarrage
async function boot() {
  if (window.speechSynthesis) { speechSynthesis.getVoices(); speechSynthesis.onvoiceschanged = () => {}; }
  try { document.body.classList.toggle('textes', !!(await settings()).textes); } catch (e) {}
  try { const r = await fetch('vocab-photos.json'); if (r.ok) photos = (await r.json()).photos || {}; } catch (e) { console.warn('NAHKI photos :', e); }
  try { const r = await fetch('traductions.json'); if (r.ok) TRAD = (await r.json()).words || {}; } catch (e) { console.warn('NAHKI traductions :', e); }
  // Sans la bibliothèque audio, aucune consigne ne peut être dite : on le montre au lieu de continuer muet.
  try {
    const r = await fetch('audio-library.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error('audio-library.json : HTTP ' + r.status);
    library = (await r.json()).items || {};
    if (!Object.keys(library).length) throw new Error('audio-library.json est vide');
  } catch (e) {
    console.error('NAHKI audio :', e);
    logAudioError({ kind: 'bibliothèque', detail: String(e && e.message || e) });
    app.className = 'nk-home'; app.replaceChildren();
    const box = h('div', 'nk-audio-fail static');
    const b = h('div', 'nk-audio-retry broken', '🔇');
    const tip = h('p', 'nk-audio-tip', 'Les sons de NAHKI ne se chargent pas (' + (e && e.message || e) + ').');
    const help = h('a', 'nk-audio-help', 'Vérifier le son'); help.href = 'son.html';
    box.append(b, tip, help); app.append(box);
    return;
  }
  await loadProgress();
  if ((await settings()).audioEngine === 'webaudio' && !/[?&]audio=element/.test(location.search)) engine = 'webaudio';
  if (!Voice || !Voice.micSupported()) oralMode = 'listen';
  window.__nahki = { state: () => ({ pos, lesson: session && session.lesson.id, act: session && session.acts[pos], oralMode, engine, total: session && session.acts.length }), openLesson, home, advance, startScreen, soundTest, showHand,
    ageReview: days => { for (const r of Object.values(reviewBook())) r.due -= days * DAY; return saveProgress(); } };
  startScreen();
  // Chargement du modèle de reconnaissance en arrière-plan (≈ 42 Mo, une seule fois).
  if (oralMode === 'voice') Voice.loadModel().catch(e => { console.warn('Reconnaissance indisponible', e); oralMode = 'listen'; });
  if ('serviceWorker' in navigator) {
    // Une ancienne version gardée en mémoire laisse la place à la nouvelle : on recharge une fois.
    const had = !!navigator.serviceWorker.controller;
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !reloaded) { reloaded = true; location.reload(); } });
    navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(reg => {
      navigator.serviceWorker.addEventListener('message', e => { if (e.data && e.data.type === 'warm-done') put('nahki-offline', { at: Date.now(), total: e.data.total, missing: e.data.missing }); });
      if (reg.active) reg.active.postMessage({ type: 'warm' });
    }).catch(() => {});
  }
}
boot();
