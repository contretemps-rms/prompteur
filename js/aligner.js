/*
 * Contretemps Prompteur — moteur d'alignement voix ↔ texte
 * --------------------------------------------------------
 * Compare les derniers mots reconnus par le micro avec le texte du discours
 * et en déduit la position de lecture. Fonctionne entièrement en local.
 *
 * Principe : alignement local (type Smith-Waterman) entre la « queue » des
 * mots prononcés (≈ 10 derniers) et une fenêtre du texte autour de la
 * position courante. On n'accepte un déplacement que si l'alignement se
 * termine sur l'un des deux derniers mots prononcés (donc ce qu'on vient
 * réellement de dire), avec assez de mots concordants. Si rien ne correspond
 * pendant un moment, on cherche dans tout le texte (« Retrouver le fil »).
 */
(function (root) {
  'use strict';

  // Mots d'hésitation ignorés
  var FILLERS = {};
  ['euh', 'heu', 'hum', 'hm', 'hmm', 'mmh', 'mm', 'bah', 'ben', 'beh', 'hein', 'pff', 'bref'].forEach(function (w) { FILLERS[w] = 1; });

  // Mots très fréquents : ils comptent moins dans l'alignement
  var STOP = {};
  ('le la les l de des du d un une et a au aux en est que qu qui il ils elle elles on ne n pas se s sa son ses ce c cet cette ces ' +
    'pour par sur dans y je j tu te t nous vous me m mon ma mes ton ta tes leur leurs lui ou mais donc or ni car si plus tres ' +
    'avec sans sous comme bien tout tous toute toutes etre avoir ai as avons avez ont sont fait')
    .split(' ').forEach(function (w) { STOP[w] = 1; });

  var MATCH_TH = 0.72;     // similarité minimale pour considérer deux mots comme identiques
  var GAP_SPOKEN = 0.7;    // pénalité : mot prononcé absent du texte (ajout, mot mal reconnu)
  var GAP_TEXT = 0.5;      // pénalité : mot du texte non prononcé (oubli)
  var MISMATCH = 1.0;      // pénalité : substitution
  var MAX_TAIL = 10;       // nombre de mots prononcés pris en compte

  function normalize(word) {
    if (!word) return '';
    var w = String(word).toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae');
    if (w.normalize) w = w.normalize('NFD').replace(/[̀-ͯ]/g, '');
    return w.replace(/[^a-z0-9]/g, '');
  }

  // Racine grossière : supprime les terminaisons muettes fréquentes du français
  function stem(w) {
    return w.replace(/(aient|ait|ais|ent|ez|er|es|ee|ees|e|s|x|t)$/, '');
  }

  function levenshtein(a, b) {
    var la = a.length, lb = b.length;
    if (!la) return lb;
    if (!lb) return la;
    var prev = new Array(lb + 1), cur = new Array(lb + 1), i, j;
    for (j = 0; j <= lb; j++) prev[j] = j;
    for (i = 1; i <= la; i++) {
      cur[0] = i;
      var ca = a.charCodeAt(i - 1);
      for (j = 1; j <= lb; j++) {
        var cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
        var v = prev[j - 1] + cost;
        if (prev[j] + 1 < v) v = prev[j] + 1;
        if (cur[j - 1] + 1 < v) v = cur[j - 1] + 1;
        cur[j] = v;
      }
      var tmp = prev; prev = cur; cur = tmp;
    }
    return prev[lb];
  }

  var simCache = {};
  var simCacheSize = 0;
  function similarity(a, b) {
    if (a === b) return 1;
    if (!a || !b) return 0;
    var key = a < b ? a + '|' + b : b + '|' + a;
    var c = simCache[key];
    if (c !== undefined) return c;
    var r = computeSim(a, b);
    if (simCacheSize > 20000) { simCache = {}; simCacheSize = 0; }
    simCache[key] = r; simCacheSize++;
    return r;
  }
  function computeSim(a, b) {
    var la = a.length, lb = b.length;
    var sa = stem(a), sb = stem(b);
    if (sa.length >= 3 && sa === sb) return 0.9;
    if (la >= 4 && lb >= 4 && (a.indexOf(b) === 0 || b.indexOf(a) === 0)) return 0.8;
    if (la <= 2 || lb <= 2) return 0;
    if (Math.abs(la - lb) > Math.max(la, lb) / 2) return 0;
    return 1 - levenshtein(a, b) / Math.max(la, lb);
  }

  function weightOf(n) {
    if (STOP[n] || n.length <= 2) return 0.5;
    if (n.length === 3) return 0.8;
    return 1;
  }

  /** Découpe un mot affiché en sous-mots normalisés (l'homme → l, homme). */
  function splitWord(word) {
    var parts = String(word || '').split(/['’ʼ`\-‐‑–—_/]+/);
    var out = [];
    for (var i = 0; i < parts.length; i++) {
      var n = normalize(parts[i]);
      if (n) out.push(n);
    }
    return out;
  }

  /** Découpe une phrase reconnue en mots normalisés, sans hésitations. */
  function spokenWords(text) {
    var parts = String(text || '').split(/\s+/);
    var out = [];
    for (var i = 0; i < parts.length; i++) {
      var sub = splitWord(parts[i]);
      for (var k = 0; k < sub.length; k++) if (!FILLERS[sub[k]]) out.push(sub[k]);
    }
    return out;
  }

  /**
   * @param {string[]} words  mots du texte (déjà normalisés via normalize, vides exclus)
   */
  function Aligner(words) {
    this.t = [];
    for (var i = 0; i < words.length; i++) {
      this.t.push({ n: words[i], w: weightOf(words[i]) });
    }
    this.reset(-1);
  }

  Aligner.prototype.reset = function (pos) {
    this.pos = typeof pos === 'number' ? pos : -1;
    this.lastKey = null;
    this.lastAcceptTime = 0;
    this.pendingBack = null;
    this.pendingGlobal = null;
    this.forceUntil = 0;
    this.lastGlobalTime = 0;
  };

  /** Repositionne manuellement (bouton, toucher). */
  Aligner.prototype.setPosition = function (pos, now) {
    this.pos = Math.max(-1, Math.min(this.t.length - 1, pos));
    this.lastKey = null;
    this.pendingBack = null;
    this.pendingGlobal = null;
    this.lastAcceptTime = now || 0;
  };

  /**
   * Alignement local entre les mots prononcés et le texte [s, e[.
   * Retourne le meilleur candidat {idx, score, count, adj, unique}.
   */
  Aligner.prototype._dp = function (sp, s, e, ref, global) {
    var m = sp.length, n = e - s;
    if (!m || n <= 0) return null;
    var prevH = new Float64Array(n + 1), prevC = new Int32Array(n + 1);
    var curH = new Float64Array(n + 1), curC = new Int32Array(n + 1);
    var cands = [];
    for (var i = 1; i <= m; i++) {
      curH[0] = 0; curC[0] = 0;
      var spw = sp[i - 1];
      for (var j = 1; j <= n; j++) {
        var tok = this.t[s + j - 1];
        var sv = similarity(spw, tok.n);
        var isMatch = sv >= MATCH_TH;
        var diag = prevH[j - 1] + (isMatch ? 2 * tok.w * sv : -MISMATCH);
        var up = prevH[j] - GAP_SPOKEN;
        var left = curH[j - 1] - GAP_TEXT;
        var h = 0, c = 0, fromDiag = false;
        if (diag > h) { h = diag; c = prevC[j - 1] + (isMatch ? 1 : 0); fromDiag = true; }
        if (up > h) { h = up; c = prevC[j]; fromDiag = false; }
        if (left > h) { h = left; c = curC[j - 1]; fromDiag = false; }
        curH[j] = h; curC[j] = c;
        // L'alignement doit se terminer sur l'un des 2 derniers mots prononcés
        if (fromDiag && isMatch && i >= m - 1) {
          cands.push({ idx: s + j - 1, score: h - (i === m ? 0 : 0.3), count: c });
        }
      }
      var t1 = prevH; prevH = curH; curH = t1;
      var t2 = prevC; prevC = curC; curC = t2;
    }
    if (!cands.length) return null;
    var best = null, k, cd;
    for (k = 0; k < cands.length; k++) {
      cd = cands[k];
      cd.adj = cd.score - penalty(cd.idx - ref, global);
      if (!best || cd.adj > best.adj) best = cd;
    }
    // Unicité : pas d'autre passage presque aussi bon ailleurs
    var second = -Infinity;
    for (k = 0; k < cands.length; k++) {
      cd = cands[k];
      if (Math.abs(cd.idx - best.idx) > 20 && cd.adj > second) second = cd.adj;
    }
    best.unique = best.adj - second >= 1.5;
    return best;
  };

  function penalty(d, global) {
    if (global) return Math.abs(d) * 0.002;
    if (d >= 0) return d <= 8 ? 0 : (d - 8) * 0.04;
    return 0.5 + (-d) * 0.1;
  }

  /**
   * Traite la « queue » des mots prononcés.
   * @param {string[]} spoken mots normalisés (ordre chronologique)
   * @param {number} now horodatage en ms
   * @returns {null|{idx:number, moved:boolean, jump:boolean, global:boolean}}
   */
  Aligner.prototype.update = function (spoken, now) {
    now = now || Date.now();
    var sp = [];
    for (var q = 0; q < spoken.length; q++) if (spoken[q] && !FILLERS[spoken[q]]) sp.push(spoken[q]);
    if (sp.length > MAX_TAIL) sp = sp.slice(sp.length - MAX_TAIL);
    if (!sp.length || !this.t.length) return null;
    var key = sp.join(' ');
    if (key === this.lastKey) return null;
    this.lastKey = key;

    var N = this.t.length, pos = this.pos;
    var forced = now < this.forceUntil;
    var r = this._dp(sp, Math.max(0, pos - 25), Math.min(N, pos + 71), pos, false);
    if (r) {
      var d = r.idx - pos;
      if (d > 0) {
        if ((r.count >= 2 && r.score >= 3 && (d <= 30 || r.count >= 3)) ||
            (r.count === 1 && d <= 3 && r.score >= 1.7)) {
          return this._accept(r.idx, now, d > 30, false);
        }
      } else if (d <= -4) {
        if (r.count >= 3 && r.score >= 5) {
          if (this.pendingBack !== null && Math.abs(this.pendingBack - r.idx) <= 3) {
            return this._accept(r.idx, now, true, false);
          }
          this.pendingBack = r.idx;
        }
      } else if (r.count >= 2) {
        // On relit les tout derniers mots : la synchro est bonne, rien ne bouge.
        this.lastAcceptTime = now;
        this.pendingGlobal = null;
        return { idx: pos, moved: false, jump: false, global: false };
      }
    }

    // Recherche dans tout le texte si on semble perdu
    var lost = now - this.lastAcceptTime > 2000;
    if ((lost || forced) && sp.length >= (forced ? 3 : 4) && (forced || now - this.lastGlobalTime > 600)) {
      this.lastGlobalTime = now;
      var g = this._dp(sp, 0, N, pos, true);
      var minCount = forced ? 3 : 4, minScore = forced ? 5 : 7;
      if (g && g.count >= minCount && g.score >= minScore && g.unique && Math.abs(g.idx - pos) > 3) {
        if (forced || g.count >= 6 || (this.pendingGlobal !== null && Math.abs(this.pendingGlobal - g.idx) <= 10)) {
          this.forceUntil = 0;
          return this._accept(g.idx, now, true, true);
        }
        this.pendingGlobal = g.idx;
      }
    }
    return null;
  };

  Aligner.prototype._accept = function (idx, now, jump, global) {
    this.pos = idx;
    this.lastAcceptTime = now;
    this.pendingBack = null;
    this.pendingGlobal = null;
    return { idx: idx, moved: true, jump: !!jump, global: !!global };
  };

  /**
   * « Retrouver le fil » : recherche immédiate dans tout le texte avec les
   * derniers mots prononcés, puis recherche élargie pendant quelques secondes.
   */
  Aligner.prototype.findThread = function (spoken, now) {
    now = now || Date.now();
    this.forceUntil = now + 8000;
    this.lastKey = null;
    var sp = spoken.filter(function (w) { return w && !FILLERS[w]; }).slice(-MAX_TAIL);
    if (sp.length >= 3) {
      var g = this._dp(sp, 0, this.t.length, this.pos, true);
      if (g && g.count >= 3 && g.score >= 5 && g.unique) {
        this.forceUntil = 0;
        this.lastKey = sp.join(' ');
        return this._accept(g.idx, now, true, true);
      }
    }
    return null;
  };

  var api = {
    Aligner: Aligner,
    normalize: normalize,
    splitWord: splitWord,
    spokenWords: spokenWords,
    similarity: similarity
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CTPAligner = api;
})(this);
