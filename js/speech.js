/*
 * Contretemps Prompteur — écoute du micro (Web Speech API de Chrome)
 * Relance automatiquement la reconnaissance (Android l'arrête après chaque
 * silence) et transmet en continu les derniers mots entendus.
 */
(function (root) {
  'use strict';
  var A = root.CTPAligner;
  var Rec = root.SpeechRecognition || root.webkitSpeechRecognition;

  function Voice(handlers) {
    this.h = handlers || {};
    this.active = false;
    this.rec = null;
    this.history = [];      // mots définitifs des sessions précédentes
    this.lastHeard = 0;     // dernier mot reçu (ms)
    this.failures = 0;
    this.restartTimer = null;
    this.local = false;     // reconnaissance sur l'appareil disponible ?
  }

  Voice.supported = function () { return !!Rec; };

  /** Tente d'activer la reconnaissance hors ligne (Chrome récent) */
  Voice.checkLocal = function () {
    try {
      if (Rec && typeof Rec.available === 'function') {
        return Promise.resolve(Rec.available({ langs: ['fr-FR'], processLocally: true }))
          .then(function (s) { return s === 'available'; })
          .catch(function () { return false; });
      }
    } catch (e) { /* rien */ }
    return Promise.resolve(false);
  };

  Voice.prototype.tail = function (extra) {
    var w = this.history.concat(extra || []);
    return w.slice(-12);
  };

  Voice.prototype.start = function () {
    if (!Rec) { this._err('unsupported'); return; }
    this.active = true;
    this.failures = 0;
    this._open();
  };

  Voice.prototype.stop = function () {
    this.active = false;
    clearTimeout(this.restartTimer);
    if (this.rec) {
      try { this.rec.onend = null; this.rec.abort(); } catch (e) { /* rien */ }
      this.rec = null;
    }
    this._state('off');
  };

  Voice.prototype._open = function () {
    var self = this;
    var rec;
    try { rec = new Rec(); } catch (e) { this._err('unsupported'); return; }
    rec.lang = 'fr-FR';
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    if (this.local) { try { rec.processLocally = true; } catch (e) { /* rien */ } }
    var opened = Date.now();
    var sessionFinal = [];

    rec.onstart = function () { self._state('listening'); };
    rec.onresult = function (ev) {
      var finals = [], interim = [];
      for (var i = 0; i < ev.results.length; i++) {
        var r = ev.results[i];
        var words = A.spokenWords(r[0] ? r[0].transcript : '');
        if (r.isFinal) finals = finals.concat(words);
        else interim = interim.concat(words);
      }
      sessionFinal = finals;
      var all = finals.concat(interim);
      if (!all.length) return;
      self.lastHeard = Date.now();
      self.failures = 0;
      if (self.h.onWords) self.h.onWords(self.tail(all));
    };
    rec.onerror = function (ev) {
      var e = ev.error;
      if (e === 'no-speech' || e === 'aborted') return; // silence : on relance simplement
      if (e === 'not-allowed' || e === 'service-not-allowed' || e === 'audio-capture' || e === 'language-not-supported') {
        self.active = false;
        self._err(e);
        return;
      }
      if (e === 'network') self.failures += 2;
      else self.failures++;
      if (self.failures > 6) { self.active = false; self._err(e); }
    };
    rec.onend = function () {
      // On garde les mots de cette session pour la continuité
      if (sessionFinal.length) self.history = self.history.concat(sessionFinal).slice(-12);
      self.rec = null;
      if (!self.active) { self._state('off'); return; }
      self._state('restarting');
      // Si la session s'est arrêtée immédiatement plusieurs fois, on espace les relances
      var quick = Date.now() - opened < 1000;
      if (quick) self.failures++;
      var delay = quick ? Math.min(3000, 200 * self.failures) : 100;
      self.restartTimer = setTimeout(function () { if (self.active) self._open(); }, delay);
    };
    this.rec = rec;
    try { rec.start(); } catch (e) {
      this.rec = null;
      this.restartTimer = setTimeout(function () { if (self.active) self._open(); }, 500);
    }
  };

  Voice.prototype._state = function (s) { if (this.h.onState) this.h.onState(s); };
  Voice.prototype._err = function (e) { if (this.h.onError) this.h.onError(e); };

  root.CTPVoice = Voice;
})(this);
