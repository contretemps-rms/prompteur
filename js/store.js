/*
 * Contretemps Prompteur — sauvegarde locale (sur la tablette uniquement)
 * Les textes ne quittent jamais l'appareil.
 */
(function (root) {
  'use strict';
  var KEY = 'ctp.textes.v1';
  var KEY_SET = 'ctp.reglages.v1';
  var cache = null;
  var lastError = null;

  function ls() {
    try { return root.localStorage; } catch (e) { return null; }
  }

  function readJSON(key) {
    var s = ls();
    if (!s) return null;
    var raw = null;
    try { raw = s.getItem(key); } catch (e) { return null; }
    if (!raw) return null;
    try { return JSON.parse(raw); } catch (e) {
      // Données abîmées : on tente la copie de secours
      try { return JSON.parse(s.getItem(key + '.bak')); } catch (e2) { return null; }
    }
  }

  function writeJSON(key, value) {
    var s = ls();
    if (!s) { lastError = 'Stockage indisponible'; return false; }
    var str = JSON.stringify(value);
    try {
      var prev = s.getItem(key);
      if (prev) { try { s.setItem(key + '.bak', prev); } catch (e) { s.removeItem(key + '.bak'); } }
      s.setItem(key, str);
      lastError = null;
      return true;
    } catch (e) {
      // Plus de place : on sacrifie la copie de secours
      try { s.removeItem(key + '.bak'); s.setItem(key, str); lastError = null; return true; } catch (e2) {
        lastError = 'Mémoire pleine : supprime d\'anciens textes.';
        return false;
      }
    }
  }

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function all() {
    if (!cache) {
      var data = readJSON(KEY);
      cache = Array.isArray(data) ? data : [];
    }
    return cache;
  }

  function persist() { return writeJSON(KEY, all()); }

  var Store = {
    error: function () { return lastError; },

    list: function () { return all().slice(); },

    get: function (id) {
      var a = all();
      for (var i = 0; i < a.length; i++) if (a[i].id === id) return a[i];
      return null;
    },

    save: function (t) {
      var now = Date.now();
      var a = all();
      var existing = t.id ? Store.get(t.id) : null;
      if (existing) {
        existing.titre = t.titre;
        existing.categorie = t.categorie || '';
        if (existing.contenu !== t.contenu) existing.position = -1;
        existing.contenu = t.contenu;
        existing.modifie = now;
        persist();
        return existing;
      }
      var n = {
        id: t.id || uid(), titre: t.titre || 'Sans titre', categorie: t.categorie || '',
        contenu: t.contenu || '', cree: now, modifie: now, utilise: 0, position: -1
      };
      a.push(n);
      persist();
      return n;
    },

    remove: function (id) {
      cache = all().filter(function (t) { return t.id !== id; });
      persist();
    },

    duplicate: function (id) {
      var t = Store.get(id);
      if (!t) return null;
      return Store.save({ titre: t.titre + ' (copie)', categorie: t.categorie, contenu: t.contenu });
    },

    touch: function (id) {
      var t = Store.get(id);
      if (t) { t.utilise = Date.now(); persist(); }
    },

    setPosition: function (id, pos) {
      var t = Store.get(id);
      if (t && t.position !== pos) { t.position = pos; persist(); }
    },

    recent: function (n) {
      return all().filter(function (t) { return t.utilise; })
        .sort(function (a, b) { return b.utilise - a.utilise; }).slice(0, n || 4);
    },

    categories: function () {
      var seen = {}, out = [];
      all().forEach(function (t) {
        var c = (t.categorie || '').trim();
        if (c && !seen[c.toLowerCase()]) { seen[c.toLowerCase()] = 1; out.push(c); }
      });
      return out.sort(function (a, b) { return a.localeCompare(b, 'fr'); });
    },

    settings: function () { return readJSON(KEY_SET) || {}; },
    saveSettings: function (s) { return writeJSON(KEY_SET, s); },

    exportAll: function () {
      return JSON.stringify({ application: 'Contretemps Prompteur', version: 1, date: new Date().toISOString(), textes: all() }, null, 1);
    },

    importAll: function (json) {
      var data = JSON.parse(json);
      var list = Array.isArray(data) ? data : data.textes;
      if (!Array.isArray(list)) throw new Error('Fichier de sauvegarde invalide');
      var added = 0;
      list.forEach(function (t) {
        if (!t || typeof t.contenu !== 'string') return;
        if (t.id && Store.get(t.id)) {
          var cur = Store.get(t.id);
          if ((t.modifie || 0) > (cur.modifie || 0)) { cur.titre = t.titre; cur.categorie = t.categorie; cur.contenu = t.contenu; cur.modifie = t.modifie; added++; }
          return;
        }
        all().push({
          id: t.id || uid(), titre: t.titre || 'Sans titre', categorie: t.categorie || '', contenu: t.contenu,
          cree: t.cree || Date.now(), modifie: t.modifie || Date.now(), utilise: t.utilise || 0, position: -1
        });
        added++;
      });
      persist();
      return added;
    },

    /** Demande au navigateur de ne pas effacer les données en cas de manque de place */
    askPersistence: function () {
      try {
        if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
      } catch (e) { /* rien */ }
    }
  };

  root.CTPStore = Store;
})(this);
