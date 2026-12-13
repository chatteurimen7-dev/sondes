// NAHKI — transforme une leçon du programme en séance d'environ 30 minutes.
// Étapes : révision, découverte, écoute, expression orale, sons, lettres, écriture, défi.
import { allLessons, LETTER_SOUNDS } from './curriculum.js';

export const STEPS = [
  { key: 'revision', pic: '🔄', prompt: 'revision' },
  { key: 'decouverte', pic: '✨', prompt: 'decouverte' },
  { key: 'ecoute', pic: '👂', prompt: 'ecouteDialogue' },
  { key: 'parle', pic: '🗣️', prompt: 'parle' },
  { key: 'sons', pic: '🎵', prompt: 'sons' },
  { key: 'lettres', pic: '🔤', prompt: 'lettres' },
  { key: 'ecriture', pic: '✍️', prompt: 'ecriture' },
  { key: 'defi', pic: '🏆', prompt: 'defi' },
];

// Une leçon se fait en 3 séances d'environ 10 minutes (une par jour, ou à la suite si Sondes le veut).
export const PARTS = [['revision', 'decouverte'], ['ecoute', 'parle'], ['sons', 'lettres', 'ecriture', 'defi']];
export const partOf = step => PARTS.findIndex(p => p.includes(step));

const LETTER_POOL = ['S', 'A', 'L', 'M', 'O', 'I', 'E', 'U', 'R', 'T', 'N', 'P', 'D', 'B', 'F', 'V', 'J', 'C', 'G', 'Z'];

// Petit générateur pseudo-aléatoire stable : la même leçon donne toujours la même séance.
function rng(seed) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507), h = Math.imul(h ^ (h >>> 13), 3266489909), (h ^= h >>> 16) >>> 0) / 4294967296);
}
function shuffle(list, rand) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const pairSound = s => { const [text, pic] = s.split(':'); return { text, pic: pic || '👂' }; };

export function lessonById(id) { return allLessons().find(l => l.id === id); }

export function previousLessons(id, n = 2) {
  const all = allLessons().filter(l => !(l.writing || l.situation || l.reading) || l.id === id), i = all.findIndex(l => l.id === id);
  return all.slice(Math.max(0, i - n), i);
}

// review : mots ratés à revoir aujourd'hui (révision espacée), fixés au début de la leçon
// pour que la séance reste identique si Sondes s'arrête et reprend plus tard.
export function buildSession(lessonId, review = []) {
  const all = allLessons();
  const lesson = all.find(l => l.id === lessonId);
  if (!lesson) throw Error('Leçon introuvable : ' + lessonId);
  if (lesson.writing) return buildWriting(lesson);
  if (lesson.situation) return buildSituation(lesson);
  if (lesson.reading) return buildReading(lesson);
  const rand = rng(lessonId);
  const acts = [];
  const add = (step, type, data) => acts.push(Object.assign({ id: lessonId + '-' + acts.length, step, type }, data));
  const words = lesson.words.map(([text, pic]) => ({ text, pic }));

  // 1. Révision : mots et phrases des leçons précédentes (ou de tout le parcours en consolidation).
  // Lire dans la rue : on ne révise que des panneaux (pas d'images mélangées avec les mots écrits).
  const before = lesson.review ? all.filter(l => l.parcours !== 'p10' && all.indexOf(l) < all.indexOf(lesson))
    : previousLessons(lessonId, 2).filter(l => (l.parcours === 'p11') === (lesson.parcours === 'p11'));
  const again = review.filter(w => !words.some(x => x.text === w.text)).slice(0, 4);
  for (const w of again) {
    const pool = [...again, ...before.flatMap(l => l.words.map(([text, pic]) => ({ text, pic }))), ...words];
    add('revision', 'choose', { target: w, options: optionsFor(w, pool, rand), review: true });
    add('revision', 'repeat', { text: w.text, pic: w.pic, review: true });
  }
  if (before.length) {
    const pool = shuffle(before.flatMap(l => l.words.map(([text, pic]) => ({ text, pic }))).filter(w => !again.some(x => x.text === w.text)), rand);
    const phrases = shuffle(before.flatMap(l => l.phrases), rand);
    const n = again.length ? 2 : 4;
    for (const w of pool.slice(0, n)) add('revision', 'choose', { target: w, options: optionsFor(w, pool, rand) });
    for (const w of pool.slice(n, n + 3)) add('revision', 'repeat', { text: w.text, pic: w.pic });
    for (const p of phrases.slice(0, again.length ? 1 : 3)) add('revision', 'repeat', { text: p, pic: '💬' });
  } else if (!again.length) {
    add('revision', 'discover', { text: 'Bonjour !', pic: '👋', intro: true });
  }

  // 2. Découverte : chaque nouveau mot est montré, entendu, puis répété.
  for (const w of words) {
    add('decouverte', 'discover', { text: w.text, pic: w.pic });
    add('decouverte', 'repeat', { text: w.text, pic: w.pic });
  }

  // 3. Écoute : le dialogue complet, puis reconnaissance des mots entendus.
  add('ecoute', 'dialogue', { scene: lesson.dialogue.scene, lines: lesson.dialogue.lines });
  for (const w of shuffle(words, rand).slice(0, 4)) add('ecoute', 'choose', { target: w, options: optionsFor(w, words, rand) });

  // 4. Expression orale : phrases utiles, puis jeu de rôle (Sondes dit ses répliques).
  for (const p of lesson.phrases) add('parle', 'repeat', { text: p, pic: '💬', scene: lesson.pic });
  add('parle', 'roleplay', { scene: lesson.dialogue.scene, lines: lesson.dialogue.lines });
  add('parle', 'roleplay', { scene: lesson.dialogue.scene, lines: lesson.dialogue.lines, alone: true });

  // 5. Sons : « Tu entends le son… dans ce mot ? »
  const s = lesson.sound;
  if (s && s.yes.length) {
    const items = shuffle([...s.yes.map(x => ({ ...pairSound(x), yes: true })), ...s.no.map(x => ({ ...pairSound(x), yes: false }))], rand).slice(0, 5);
    for (const it of items) add('sons', 'sound', { sound: s.s, example: s.ex, letter: lesson.letter, word: it, answer: it.yes });
  } else {
    // Leçons de chiffres : écouter un nombre et toucher le bon chiffre.
    const digits = lesson.letterChoices || [];
    for (const d of shuffle(digits, rand).slice(0, 4)) add('sons', 'letter', { letter: d, choices: pick3(d, digits, rand), digit: true });
  }

  // 6. Lettres : entendre le son, toucher la lettre ; puis retrouver la lettre dans un mot.
  const letter = lesson.letter;
  const isDigit = /^\d+$/.test(letter);
  const choices = lesson.letterChoices || distractors(letter, rand);
  for (let i = 0; i < 3; i++) add('lettres', 'letter', { letter, choices: pick3(letter, choices, rand), digit: isDigit });
  if (!isDigit && letter !== 'SONDES') {
    const withLetter = words.filter(w => w.text.toUpperCase().normalize('NFC').includes(letter));
    for (const w of withLetter.slice(0, 2)) add('lettres', 'spot', { letter, word: w });
  }

  // 7. Écriture : tracer la lettre en majuscule et en minuscule (ou le chiffre).
  if (letter === 'SONDES') {
    add('ecriture', 'trace', { glyph: 'Sondes' });
  } else {
    add('ecriture', 'trace', { glyph: letter });
    if (!isDigit) add('ecriture', 'trace', { glyph: letter.toLowerCase() });
    const short = words.find(w => /^[a-zà-ÿ]{2,6}$/i.test(w.text) && w.text.toUpperCase().includes(letter));
    if (short) add('ecriture', 'trace', { glyph: short.text, word: short });
  }

  // 8. Défi : une situation, Sondes répond seule à l'oral.
  add('defi', 'challenge', lesson.challenge);
  if (lesson.review) {
    const ln = lesson.dialogue.lines, i = ln.findIndex((l, k) => l[0] !== 'S' && ln[k + 1] && ln[k + 1][0] === 'S');
    if (i >= 0) add('defi', 'challenge', { scene: lesson.dialogue.scene, q: ln[i][1], qVoice: ln[i][0] === 'M' ? 'M' : 'F', a: ln[i + 1][1] });
  }

  return { lesson, acts };
}

// Leçon d'écriture (parcours « J'écris ») : reconnaître, tracer, puis écrire de mémoire.
// Tout est à l'étape « écriture » sauf la reconnaissance des lettres : une seule séance de 10 minutes.
function buildWriting(lesson) {
  const acts = [], rand = rng(lesson.id);
  const add = (step, type, data) => acts.push(Object.assign({ id: lesson.id + '-' + acts.length, step, type }, data));
  for (const it of lesson.writing) {
    if (it.t === 'find') add('lettres', 'letter', { letter: it.g, choices: pick3(it.g, distractors(it.g, rand), rand) });
    else if (it.t === 'trace') add('ecriture', 'trace', { glyph: it.g, say: it.say });
    else if (it.t === 'free') add('ecriture', 'trace', { glyph: it.g, say: it.say, free: true });
    else if (it.t === 'word') {
      const word = { text: it.say.replace(/\.$/, ''), pic: it.pic };
      [...it.w].forEach((g, i) => add('ecriture', 'trace', { glyph: g, word, spell: { w: it.w, i } }));
      add('ecriture', 'trace', { glyph: it.w, word, say: it.say });
    }
  }
  return { lesson, acts, writing: true };
}

// Mise en situation (fin de thème) : la scène en français puis en arabe, puis Sondes répond avec de l'aide
// (on lui dit en arabe ce qu'elle veut dire, elle le dit en français), puis elle joue la discussion seule.
// Écoute et parole font partie de la même séance d'environ 10 minutes.
function buildSituation(lesson) {
  const acts = [], sit = lesson.situation;
  const add = (step, type, data) => acts.push(Object.assign({ id: lesson.id + '-' + acts.length, step, type }, data));
  add('ecoute', 'situation', { scene: sit.scene, context: sit.context, lines: sit.lines });
  sit.lines.forEach(([who, text], i) => {
    if (who !== 'S' || i === 0) return;
    const [qw, q] = sit.lines[i - 1];
    add('parle', 'challenge', { scene: sit.scene, q, qVoice: qw === 'M' ? 'M' : 'F', a: text, help: true });
  });
  add('parle', 'roleplay', { scene: sit.scene, lines: lesson.dialogue.lines, alone: true });
  return { lesson, acts, situation: true };
}

// Leçon de lecture : la consonne, puis chaque syllabe (« B et A, ça fait ba. »), retrouver la syllabe
// entendue, chaque mot lu morceau par morceau, puis lire le mot seule et toucher la bonne image,
// et enfin écrire une syllabe. Une seule séance d'environ 10 minutes.
// Les groupes de lettres (OU, ON, CH…) se disent lettre par lettre : « O U ».
const spell = g => g.length > 1 ? g.split('').join(' ') : g;
export const readingTexts = r => ({
  syl: r.syl.map(([s, ex, left = r.c]) => ({ syl: s, left, say: spell(left) + ' et ' + spell(s.slice(left.length)) + ', ça fait ' + s.toLowerCase() + '.', ex: s.toLowerCase() + ', comme ' + ex + '.' })),
  words: r.words.map(([w, parts, pic]) => ({ w, parts: parts.split('·'), pic, text: w.toLowerCase(), say: parts.split('·').map(p => p.toLowerCase()).join(', ') + ' : ' + w.toLowerCase() + '.' })),
  trace: 'Écris ' + r.syl[0][0].toLowerCase() + '.',
});
function buildReading(lesson) {
  const acts = [], rand = rng(lesson.id), r = lesson.reading, T = readingTexts(r);
  const add = (step, type, data) => acts.push(Object.assign({ id: lesson.id + '-' + acts.length, step, type }, data));
  add('lettres', 'letter', { letter: r.c, choices: pick3(r.c, distractors(r.c, rand), rand) });
  for (const s of T.syl) add('lettres', 'syllable', { c: s.left, syl: s.syl, say: s.say });
  const sylls = T.syl.map(s => s.syl);
  for (const s of shuffle(T.syl, rand).slice(0, 3)) add('lettres', 'letter', { letter: s.syl, choices: pick3(s.syl, sylls, rand), say: s.ex, syl: true });
  for (const w of T.words) add('lettres', 'readword', { word: w.w, parts: w.parts, pic: w.pic, text: w.text, say: w.say });
  const pics = T.words.map(w => ({ text: w.text, pic: w.pic }));
  for (const w of shuffle(T.words, rand)) add('lettres', 'choose', { target: { text: w.text, pic: w.pic }, options: optionsFor({ text: w.text, pic: w.pic }, pics, rand), read: w.w });
  add('ecriture', 'trace', { glyph: r.syl[0][0], say: T.trace });
  return { lesson, acts, reading: true };
}

function optionsFor(target, pool, rand) {
  const others = shuffle(pool.filter(w => w.text !== target.text && w.pic !== target.pic), rand).slice(0, 2);
  return shuffle([target, ...others], rand);
}
function distractors(letter, rand) {
  return [letter, ...shuffle(LETTER_POOL.filter(l => l !== letter), rand).slice(0, 2)];
}
// La bonne réponse + deux autres propositions, dans le désordre.
function pick3(answer, pool, rand) {
  return shuffle([answer, ...shuffle(pool.filter(x => x !== answer), rand).slice(0, 2)], rand);
}

// Tous les textes français qu'une séance peut faire entendre (pour la bibliothèque audio).
export function speechTexts(lesson) {
  const out = [];
  const push = (text, voice = 'F') => out.push({ text, voice });
  if (lesson.writing) {
    for (const it of lesson.writing) {
      if (it.say) push(it.say);
      for (const g of (it.t === 'word' ? [...it.w] : [it.g])) if (LETTER_SOUNDS[g.toUpperCase()]) push(LETTER_SOUNDS[g.toUpperCase()]);
    }
    return out;
  }
  if (lesson.reading) {
    const T = readingTexts(lesson.reading);
    push(LETTER_SOUNDS[lesson.reading.c]);
    T.syl.forEach(s => { push(s.say); push(s.ex); });
    T.words.forEach(w => { push(w.say); push(w.text); });
    push(T.trace);
    return out;
  }
  if (lesson.situation) {
    push(lesson.situation.context[0]);
    lesson.situation.lines.forEach(([who, t]) => push(t, who === 'M' ? 'M' : 'F'));
    return out;
  }
  lesson.words.forEach(([t]) => push(t));
  lesson.phrases.forEach(t => push(t));
  lesson.dialogue.lines.forEach(([who, t]) => push(t, who === 'M' ? 'M' : 'F'));
  if (lesson.sound) [...lesson.sound.yes, ...lesson.sound.no].forEach(x => push(pairSound(x).text));
  push(LETTER_SOUNDS[lesson.letter] || lesson.letter);
  (lesson.letterChoices || []).forEach(d => LETTER_SOUNDS[d] && push(LETTER_SOUNDS[d]));
  push(lesson.challenge.q); push(lesson.challenge.a);
  return out;
}

// Mots isolés à faire réentendre quand un mot pose problème dans une phrase.
export function wordsOf(text) {
  return text.toLowerCase().replace(/[’]/g, "'").replace(/[.,!?;:…«»"()]/g, ' ').split(/\s+/).filter(Boolean);
}
