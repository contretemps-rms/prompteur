/*
 * Contretemps Prompteur — modèle du texte
 * Découpe un texte en paragraphes, mots affichés, phrases et « jetons »
 * (mots normalisés utilisés par la reconnaissance vocale).
 */
(function (root) {
  'use strict';
  var A = (typeof module !== 'undefined' && module.exports) ? require('./aligner.js') : root.CTPAligner;

  var END_SENTENCE = /[.!?…]+["»”’)\]]*$/;

  function buildModel(content) {
    var lines = String(content || '').replace(/\r\n?/g, '\n').split('\n');
    var model = { paras: [], words: [], tokens: [], sentences: [] };
    var sentStart = null; // index du premier mot de la phrase en cours

    function closeSentence(lastWord) {
      if (sentStart === null) return;
      var s = { w0: sentStart, w1: lastWord, t0: -1, t1: -1 };
      var idx = model.sentences.length;
      for (var w = sentStart; w <= lastWord; w++) {
        var wd = model.words[w];
        wd.s = idx;
        if (wd.t0 >= 0) {
          if (s.t0 < 0) s.t0 = wd.t0;
          s.t1 = wd.t1;
        }
      }
      model.sentences.push(s);
      sentStart = null;
    }

    for (var li = 0; li < lines.length; li++) {
      var line = lines[li].replace(/\t/g, ' ').trim();
      var para = { w0: model.words.length, w1: -1, empty: !line };
      var p = model.paras.length;
      model.paras.push(para);
      if (!line) continue;
      var parts = line.split(/\s+/);
      for (var k = 0; k < parts.length; k++) {
        var wi = model.words.length;
        var word = { text: parts[k], p: p, s: -1, t0: -1, t1: -1 };
        var sub = A.splitWord(parts[k]);
        for (var q = 0; q < sub.length; q++) {
          if (word.t0 < 0) word.t0 = model.tokens.length;
          word.t1 = model.tokens.length;
          model.tokens.push({ n: sub[q], d: wi });
        }
        model.words.push(word);
        if (sentStart === null) sentStart = wi;
        if (END_SENTENCE.test(parts[k])) closeSentence(wi);
      }
      para.w1 = model.words.length - 1;
      closeSentence(model.words.length - 1); // fin de paragraphe = fin de phrase
    }
    // Phrases navigables (contenant au moins un mot prononçable)
    model.readable = [];
    for (var si = 0; si < model.sentences.length; si++) if (model.sentences[si].t0 >= 0) model.readable.push(si);
    return model;
  }

  /** Index (dans model.readable) de la phrase contenant le jeton t */
  function sentenceOfToken(model, t) {
    if (!model.tokens.length) return -1;
    t = Math.max(0, Math.min(model.tokens.length - 1, t));
    return model.words[model.tokens[t].d].s;
  }

  var api = { buildModel: buildModel, sentenceOfToken: sentenceOfToken };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CTPTexte = api;
})(this);
