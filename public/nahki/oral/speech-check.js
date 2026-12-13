/*
 * NAHKI — comparaison entre la phrase attendue et ce que la reconnaissance a compris.
 *
 * Ce module NE mesure PAS la prononciation (phonèmes, accent). Il vérifie seulement
 * si les mots attendus ont été reconnus. Il n'affiche jamais de note chiffrée.
 *
 * Deux résultats de reconnaissance sont combinés :
 *  - "free"    : reconnaissance libre (tout le vocabulaire) — fiable, peu de faux positifs ;
 *  - "guided"  : reconnaissance limitée aux mots attendus + des mots-pièges fréquents,
 *                plus précise sur les mots isolés, sans être forcée vers la bonne réponse.
 */
(function (root) {
  'use strict';

  function normalize(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/\[unk\]/g, ' ')
      .replace(/[’`]/g, "'")
      .replace(/-/g, ' ')
      .replace(/[.,!?;:«»"()]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function words(text) {
    var n = normalize(text);
    return n ? n.split(' ') : [];
  }

  // Clé phonétique simplifiée pour le français : rapproche les homophones
  // fréquents (gare / gars, vert / verre / vers, mais / mes…).
  function phoneticKey(word) {
    var w = word.normalize('NFD').replace(/[̀-ͯ]/g, '');
    w = w.replace(/^[a-z]'/, function (m) { return m; }); // garde "m'", "j'", "s'"
    w = w.replace(/(eau|au)/g, 'o')
      .replace(/(ai|ei)/g, 'e')
      .replace(/qu/g, 'k')
      .replace(/ph/g, 'f')
      .replace(/c(?=[eiy])/g, 's')
      .replace(/c/g, 'k')
      .replace(/g(?=[eiy])/g, 'j')
      .replace(/(.)\1+/g, '$1')
      .replace(/h/g, '');
    if (w.length > 2) w = w.replace(/(es|ent|s|t|x|d|e|z)$/, '');
    if (w.length > 2) w = w.replace(/e$/, '');
    return w;
  }

  function levenshtein(a, b) {
    if (a === b) return 0;
    var prev = [], cur, i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      cur = [i];
      for (j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1,
          prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      prev = cur;
    }
    return prev[b.length];
  }

  // Le prénom « Sondes » (prononcé « Sondès ») n'existe pas dans le vocabulaire du modèle :
  // la reconnaissance l'écrit avec le mot connu le plus proche.
  var ALIASES = { sondes: ['sonde', 'sondes', 'sondage', 'sondé', 'sondez'] };

  function sameWord(expected, heard) {
    if (expected === heard) return true;
    if (ALIASES[expected] && ALIASES[expected].indexOf(heard) !== -1) return true;
    var a = phoneticKey(expected), b = phoneticKey(heard);
    if (a === b) return true;
    return a.length >= 5 && levenshtein(a, b) <= 1;
  }

  // Mots fréquents ajoutés à la reconnaissance guidée comme « pièges » : si Sondes dit
  // « bonsoir » au lieu de « bonjour », la reconnaissance peut choisir « bonsoir »
  // au lieu d'être forcée vers le mot attendu.
  // En dessous de ce seuil de confiance, un mot reconnu par la seule reconnaissance guidée
  // est considéré comme mal articulé ou incertain.
  var FRAGILE = 0.75;

  var DISTRACTORS = ("je tu il elle nous vous ils elles on moi toi lui eux le la les un une des de du au aux " +
    "et ou mais oui non bonjour bonsoir salut merci revoir pardon madame monsieur bien mal ça va vas est " +
    "c'est suis es sont ai as a avez avons ont mon ma mes ton ta tes son sa ses notre votre leur jour nuit " +
    "soir matin bon bonne beaucoup très pas ne rien quoi qui où quand comment pourquoi combien voilà aussi " +
    "encore ici là chat chien maison pain eau gare rue train bus école ami amie fille fils mère père frère " +
    "sœur appelle m'appelle s'appelle nom prénom habite vais allez comprends sais veux voudrais peux faut " +
    "fait faire aller venir manger boire prendre donner").split(' ');

  /**
   * @param {string} expectedText phrase attendue
   * @param {{free?: string, guided?: string}} heard textes reconnus
   *   free   : reconnaissance libre
   *   guided : reconnaissance limitée aux mots attendus + mots-pièges
   * Un mot est validé s'il est reconnu (à l'homophone près) par la reconnaissance libre,
   * ou exactement par la reconnaissance guidée.
   */
  function compare(expectedText, heard) {
    var exp = words(expectedText);
    var free = words(heard && heard.free);
    var guided = words(heard && heard.guided);
    var found = [], missing = [];
    // Confiance acoustique par mot (reconnaissance guidée) : un mot reconnu avec une
    // confiance faible est signalé comme « fragile » pour être retravaillé seul.
    var conf = {};
    ((heard && heard.guidedWords) || []).forEach(function (x) {
      words(x.word).forEach(function (k) { conf[k] = Math.max(conf[k] || 0, x.conf); });
    });
    var fragile = [];
    exp.forEach(function (w) {
      var inFree = free.some(function (h) { return sameWord(w, h); });
      var ok = inFree || guided.some(function (g) { return g === w || (ALIASES[w] && ALIASES[w].indexOf(g) !== -1); });
      (ok ? found : missing).push(w);
      if (ok && !inFree && conf[w] !== undefined && conf[w] < FRAGILE) fragile.push(w);
    });
    var level;
    if (!free.length && !guided.length) level = 'rien';
    else if (!missing.length) level = fragile.length ? 'bien' : 'bravo';
    else if (found.length / exp.length >= 0.5) level = 'presque';
    else level = 'encore';
    return { level: level, found: found, missing: missing, fragile: fragile, heardText: free.join(' ') };
  }

  // Liste de mots pour la reconnaissance guidée (format attendu par Vosk).
  function guidedGrammar(expectedText) {
    var list = [];
    words(expectedText).concat(DISTRACTORS).forEach(function (w) {
      (ALIASES[w] || [w]).forEach(function (x) { if (list.indexOf(x) === -1) list.push(x); });
    });
    list.push('[unk]');
    return list;
  }

  var api = { normalize: normalize, words: words, phoneticKey: phoneticKey,
    compare: compare, guidedGrammar: guidedGrammar };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.NahkiSpeechCheck = api;
})(this);
