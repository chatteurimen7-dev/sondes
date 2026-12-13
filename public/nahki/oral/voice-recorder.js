/*
 * NAHKI — micro et reconnaissance vocale hors connexion (Vosk, modèle français small 0.22).
 *
 * Vie privée : la voix reste sur le téléphone. Rien n'est envoyé sur Internet.
 * Le modèle (≈ 42 Mo) est téléchargé une seule fois puis gardé en cache.
 */
(function (root) {
  'use strict';

  // Adresse complète : Vosk charge le modèle depuis son propre worker, qui ne connaît pas le dossier de la page
  // (en ligne, NAHKI est dans un sous-dossier : sondes/nahki/).
  var MODEL_URL = new URL((root.NAHKI_ORAL_BASE || 'oral/') + 'models/vosk-model-small-fr-0.22.tar.gz', root.document ? root.document.baseURI : root.location.href).href;
  var SILENCE_RMS = 0.012;      // en dessous : silence
  var SILENCE_AFTER_SPEECH = 1200; // ms de silence après la parole => arrêt automatique
  var MAX_DURATION = 8000;      // ms : arrêt de sécurité
  var NO_SPEECH_TIMEOUT = 5000; // ms sans aucun son => arrêt

  var modelPromise = null;

  function loadModel() {
    if (!modelPromise) {
      if (!root.Vosk) return Promise.reject(new Error('vosk-absent'));
      modelPromise = root.Vosk.createModel(MODEL_URL, -1).catch(function (e) {
        modelPromise = null; throw e;
      });
    }
    return modelPromise;
  }

  function micSupported() {
    return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  }

  /** État de l'autorisation micro : 'granted' | 'denied' | 'prompt' | 'unknown' */
  function micPermission() {
    if (!navigator.permissions || !navigator.permissions.query) return Promise.resolve('unknown');
    return navigator.permissions.query({ name: 'microphone' })
      .then(function (s) { return s.state; }, function () { return 'unknown'; });
  }

  /**
   * Enregistre jusqu'à la fin de la parole (ou un nouvel appui sur stop()).
   * @returns {{done: Promise<{samples: Float32Array, sampleRate: number, spoke: boolean}>, stop: Function, onLevel: Function}}
   */
  function record() {
    var stopFn = function () {};
    var levelCb = function () {};
    var done = navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
      video: false
    }).then(function (stream) {
      return new Promise(function (resolve) {
        var Ctx = root.AudioContext || root.webkitAudioContext;
        var ctx = new Ctx();
        var src = ctx.createMediaStreamSource(stream);
        var node = ctx.createScriptProcessor(4096, 1, 1);
        var chunks = [], total = 0, start = Date.now(), lastVoice = 0, spoke = false, finished = false;

        function finish() {
          if (finished) return; finished = true;
          node.disconnect(); src.disconnect();
          stream.getTracks().forEach(function (t) { t.stop(); });
          var out = new Float32Array(total), off = 0;
          chunks.forEach(function (c) { out.set(c, off); off += c.length; });
          var rate = ctx.sampleRate;
          ctx.close();
          resolve({ samples: out, sampleRate: rate, spoke: spoke });
        }
        stopFn = finish;

        node.onaudioprocess = function (ev) {
          var data = new Float32Array(ev.inputBuffer.getChannelData(0));
          chunks.push(data); total += data.length;
          var sum = 0;
          for (var i = 0; i < data.length; i++) sum += data[i] * data[i];
          var rms = Math.sqrt(sum / data.length);
          var now = Date.now();
          levelCb(Math.min(1, rms * 12));
          if (rms > SILENCE_RMS) { spoke = true; lastVoice = now; }
          if (now - start > MAX_DURATION) finish();
          else if (spoke && now - lastVoice > SILENCE_AFTER_SPEECH) finish();
          else if (!spoke && now - start > NO_SPEECH_TIMEOUT) finish();
        };
        src.connect(node);
        node.connect(ctx.destination); // nécessaire pour que onaudioprocess tourne (sortie silencieuse)
      });
    });
    return {
      done: done,
      stop: function () { stopFn(); },
      onLevel: function (cb) { levelCb = cb; }
    };
  }

  // Renvoie le texte reconnu et, pour chaque mot, la confiance du modèle acoustique (0 à 1).
  function recognizeWith(model, samples, rate, grammar) {
    return new Promise(function (resolve) {
      var rec = grammar ? new model.KaldiRecognizer(rate, JSON.stringify(grammar))
                        : new model.KaldiRecognizer(rate);
      rec.setWords(true);
      var texts = [], words = [], timer = null, finalAsked = false;
      function settle() { rec.remove(); resolve({ text: texts.join(' ').trim(), words: words }); }
      rec.on('result', function (msg) {
        var r = msg.result || {};
        if (r.text) texts.push(r.text);
        (r.result || []).forEach(function (w) { words.push({ word: w.word, conf: w.conf }); });
        if (finalAsked) { clearTimeout(timer); timer = setTimeout(settle, 350); }
      });
      var step = Math.floor(rate / 4);
      for (var i = 0; i < samples.length; i += step) {
        rec.acceptWaveformFloat(samples.subarray(i, Math.min(samples.length, i + step)), rate);
      }
      finalAsked = true;
      rec.retrieveFinalResult();
      timer = setTimeout(settle, 4000);
    });
  }

  /** Reconnaissance libre + guidée sur le même enregistrement. */
  function recognize(samples, rate, expectedText) {
    return loadModel().then(function (model) {
      var grammar = root.NahkiSpeechCheck.guidedGrammar(expectedText);
      return Promise.all([
        recognizeWith(model, samples, rate, null),
        recognizeWith(model, samples, rate, grammar)
      ]).then(function (r) { return { free: r[0].text, guided: r[1].text, guidedWords: r[1].words, freeWords: r[0].words }; });
    });
  }

  /** Rejoue l'enregistrement de Sondes ("écouter ma voix"). */
  function playSamples(samples, rate) {
    var Ctx = root.AudioContext || root.webkitAudioContext;
    var ctx = new Ctx();
    var buf = ctx.createBuffer(1, samples.length, rate);
    buf.copyToChannel(samples, 0);
    var s = ctx.createBufferSource();
    s.buffer = buf; s.connect(ctx.destination);
    return new Promise(function (resolve) {
      s.onended = function () { ctx.close(); resolve(); };
      s.start();
    });
  }

  root.NahkiVoice = {
    loadModel: loadModel, micSupported: micSupported, micPermission: micPermission,
    record: record, recognize: recognize, playSamples: playSamples
  };
})(this);
