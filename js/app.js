/*
 * Contretemps Prompteur — application (écrans, bibliothèque, prompteur)
 */
(function () {
  'use strict';
  var S = window.CTPStore, D = window.CTPDocx, T = window.CTPTexte, A = window.CTPAligner,
    V = window.CTPVoice, I = window.CTPIcones, DEMO = window.CTPDemo;

  function $(s, el) { return (el || document).querySelector(s); }
  function $$(s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' }[c];
    });
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function now() { return Date.now(); }
  function compterMots(txt) { var m = String(txt).match(/\S+/g); return m ? m.length : 0; }
  function duree(mots) {
    var min = Math.max(1, Math.round(mots / 130));
    return min < 60 ? min + ' min' : Math.floor(min / 60) + ' h ' + (min % 60) + ' min';
  }

  /* =====================================================================
   * Réglages
   * ===================================================================== */
  var PROFILS = {
    pupitre: { nom: 'Pupitre', desc: 'Discours devant un public : grand texte, ligne de lecture au centre de l\'écran.', taille: 58, interligne: 1.45, marges: 6, ligne: 38, miroir: false },
    camera: { nom: 'Caméra', desc: 'Lire en regardant l\'objectif : la ligne de lecture est en haut, au plus près de la caméra. Activez le miroir pour un prompteur à vitre.', taille: 52, interligne: 1.4, marges: 10, ligne: 16, miroir: false },
    formation: { nom: 'Formation / réunion', desc: 'Présentation ou intervention professionnelle : texte plus petit, davantage de lignes visibles.', taille: 40, interligne: 1.5, marges: 5, ligne: 32, miroir: false }
  };
  var cfg = chargerReglages();

  function chargerReglages() {
    var s = S.settings() || {};
    var d = { profil: 'pupitre', profils: {}, vitesse: 5, surligner: true, masquerAuto: true, compte: true, mode: 'voix', consentVoix: false };
    Object.keys(d).forEach(function (k) { if (s[k] !== undefined && k !== 'profils') d[k] = s[k]; });
    Object.keys(PROFILS).forEach(function (p) {
      var base = clone(PROFILS[p]);
      var perso = (s.profils && s.profils[p]) || {};
      ['taille', 'interligne', 'marges', 'ligne', 'miroir'].forEach(function (k) { if (perso[k] !== undefined) base[k] = perso[k]; });
      d.profils[p] = base;
    });
    if (!PROFILS[d.profil]) d.profil = 'pupitre';
    return d;
  }
  function sauverReglages() { S.saveSettings(cfg); }
  function prof() { return cfg.profils[cfg.profil]; }

  /* =====================================================================
   * Navigation entre écrans (+ bouton Retour d'Android)
   * ===================================================================== */
  var ecranCourant = 'accueil';

  function afficher(nom, sansHistorique) {
    if (ecranCourant === 'editeur' && nom !== 'editeur') sauverEdition(true);
    if (ecranCourant === 'lecture' && nom !== 'lecture') quitterLecture();
    $$('.ecran').forEach(function (e) { e.classList.remove('actif'); });
    $('#ecran-' + nom).classList.add('actif');
    ecranCourant = nom;
    if (!sansHistorique) history.pushState({ ecran: nom }, '', '#' + nom);
    if (nom === 'accueil') rendreAccueil();
    if (nom === 'bibliotheque') rendreBibliotheque();
    window.scrollTo(0, 0);
  }

  function retour() {
    if (history.state && history.state.ecran && history.state.ecran !== 'accueil') history.back();
    else afficher('accueil');
  }

  window.addEventListener('popstate', function (e) {
    if (fenetreOuverte()) masquerFenetres();
    var nom = (e.state && e.state.ecran) || 'accueil';
    if (nom === ecranCourant) return;
    if (nom === 'lecture') {
      // Retour vers le prompteur : on le rouvre proprement
      if (L.texte && S.get(L.texte.id)) ouvrirLecture(L.texte.id, true);
      else afficher('accueil', true);
      return;
    }
    afficher(nom, true);
  });

  /* =====================================================================
   * Fenêtres, messages, toast
   * ===================================================================== */
  function fenetreOuverte() { return !$('#voile').hidden; }

  function ouvrirFenetre(id) {
    masquerFenetres();
    $('#voile').hidden = false;
    $('#' + id).hidden = false;
    history.pushState({ ecran: ecranCourant, fenetre: id }, '', location.hash);
  }
  function masquerFenetres() {
    $$('.fenetre').forEach(function (f) { f.hidden = true; });
    $('#voile').hidden = true;
  }
  function fermerFenetre() {
    if (history.state && history.state.fenetre) history.back();
    else masquerFenetres();
  }

  /** Message avec boutons : [{label, principal, danger, fn}] (pas d'historique) */
  function message(titre, html, boutons) {
    masquerFenetres();
    $('#msg-titre').textContent = titre;
    $('#msg-texte').innerHTML = html;
    var pied = $('#msg-boutons');
    pied.innerHTML = '';
    (boutons && boutons.length ? boutons : [{ label: 'OK', principal: true }]).forEach(function (b) {
      var el = document.createElement('button');
      el.className = 'btn' + (b.principal ? ' btn-principal' : '') + (b.danger ? ' btn-danger' : '');
      el.textContent = b.label;
      el.addEventListener('click', function () {
        masquerFenetres();
        if (b.fn) b.fn();
      });
      pied.appendChild(el);
    });
    $('#voile').hidden = false;
    $('#fen-message').hidden = false;
  }

  var toastTimer = 0;
  function toast(txt, ms) {
    var t = $('#toast');
    t.textContent = txt;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, ms || 2600);
  }

  /* =====================================================================
   * Accueil et bibliothèque
   * ===================================================================== */
  function carteTexte(t, simple) {
    var mots = compterMots(t.contenu);
    var meta = (t.categorie ? '<span class="badge">' + esc(t.categorie) + '</span>' : '') +
      mots + ' mots · ≈ ' + duree(mots) + ' · modifié le ' + new Date(t.modifie).toLocaleDateString('fr-FR');
    var actions = '<button class="btn btn-principal" data-action="lire" data-id="' + t.id + '"><span data-icone="lecture"></span>Lire</button>' +
      '<button class="btn-icone" data-action="modifier" data-id="' + t.id + '" aria-label="Modifier" data-icone="modifier"></button>';
    if (!simple) {
      actions += '<button class="btn-icone" data-action="dupliquer" data-id="' + t.id + '" aria-label="Dupliquer" data-icone="dupliquer"></button>' +
        '<button class="btn-icone" data-action="supprimer" data-id="' + t.id + '" aria-label="Supprimer" data-icone="supprimer"></button>';
    }
    return '<div class="carte"><div class="infos"><div class="titre">' + esc(t.titre) + '</div><div class="meta">' + meta +
      '</div></div><div class="actions">' + actions + '</div></div>';
  }

  function rendreAccueil() {
    var rec = S.recent(4);
    var el = $('#liste-recents');
    if (!rec.length) {
      el.innerHTML = '<div class="vide-liste">Aucun texte lu pour l\'instant. Importez un document Word ou essayez la démonstration.</div>';
    } else {
      el.innerHTML = rec.map(function (t) { return carteTexte(t, true); }).join('');
    }
    I.fill(el);
  }

  var filtreCat = '';
  function rendreBibliotheque() {
    var q = A.normalize($('#recherche').value || '');
    var tri = $('#tri').value;
    var cats = S.categories();
    if (filtreCat && cats.indexOf(filtreCat) < 0) filtreCat = '';
    $('#filtres-categories').innerHTML = cats.length ? ['<button class="puce' + (filtreCat ? '' : ' active') + '" data-action="filtre" data-cat="">Toutes</button>']
      .concat(cats.map(function (c) {
        return '<button class="puce' + (c === filtreCat ? ' active' : '') + '" data-action="filtre" data-cat="' + esc(c) + '">' + esc(c) + '</button>';
      })).join('') : '';
    var liste = S.list().filter(function (t) {
      if (filtreCat && (t.categorie || '') !== filtreCat) return false;
      if (!q) return true;
      return A.normalize(t.titre + ' ' + (t.categorie || '')).indexOf(q) >= 0 ||
        A.normalize(t.contenu.slice(0, 3000)).indexOf(q) >= 0;
    });
    liste.sort(function (a, b) {
      if (tri === 'recent') return Math.max(b.modifie, b.utilise || 0) - Math.max(a.modifie, a.utilise || 0);
      if (tri === 'categorie') {
        var c = (a.categorie || '~').localeCompare(b.categorie || '~', 'fr');
        if (c) return c;
      }
      return a.titre.localeCompare(b.titre, 'fr', { sensitivity: 'base' });
    });
    var el = $('#liste-textes');
    el.innerHTML = liste.length ? liste.map(function (t) { return carteTexte(t, false); }).join('')
      : '<div class="vide-liste">' + (S.list().length ? 'Aucun texte ne correspond à la recherche.' : 'La bibliothèque est vide. Touchez « Nouveau » ou « Importer ».') + '</div>';
    I.fill(el);
  }

  $('#recherche').addEventListener('input', rendreBibliotheque);
  $('#tri').addEventListener('change', rendreBibliotheque);

  /* =====================================================================
   * Éditeur (sauvegarde automatique)
   * ===================================================================== */
  var edition = { id: null, timer: 0 };

  function ouvrirEditeur(id) {
    var t = id ? S.get(id) : null;
    edition.id = t ? t.id : null;
    $('#champ-titre').value = t ? t.titre : '';
    $('#champ-categorie').value = t ? (t.categorie || '') : '';
    $('#champ-contenu').value = t ? t.contenu : '';
    $('#editeur-titre-ecran').textContent = t ? 'Modifier le texte' : 'Nouveau texte';
    $('#etat-sauvegarde').textContent = '';
    $('#liste-categories').innerHTML = S.categories().map(function (c) { return '<option value="' + esc(c) + '">'; }).join('');
    afficher('editeur');
    statsEditeur();
    if (!t) setTimeout(function () { $('#champ-titre').focus(); }, 50);
  }

  function statsEditeur() {
    var n = compterMots($('#champ-contenu').value);
    $('#stats-texte').textContent = n ? n + ' mots · durée de lecture ≈ ' + duree(n) : '';
  }

  function sauverEdition(silencieux) {
    clearTimeout(edition.timer);
    var contenu = $('#champ-contenu').value;
    var titre = $('#champ-titre').value.trim();
    if (!contenu.trim() && !titre && !edition.id) return null;
    if (!titre) titre = (contenu.trim().split('\n')[0] || 'Sans titre').slice(0, 60);
    var t = S.save({ id: edition.id, titre: titre, categorie: $('#champ-categorie').value.trim(), contenu: contenu });
    edition.id = t.id;
    if (S.error()) { toast(S.error(), 5000); $('#etat-sauvegarde').textContent = ''; }
    else if (!silencieux) $('#etat-sauvegarde').textContent = 'Enregistré ✓';
    return t;
  }

  ['#champ-titre', '#champ-categorie', '#champ-contenu'].forEach(function (s) {
    $(s).addEventListener('input', function () {
      $('#etat-sauvegarde').textContent = 'Enregistrement…';
      clearTimeout(edition.timer);
      edition.timer = setTimeout(function () { sauverEdition(false); }, 600);
      if (s === '#champ-contenu') statsEditeur();
    });
  });

  /* =====================================================================
   * Import de fichiers
   * ===================================================================== */
  var importCible = 'nouveau';
  function choisirFichier(cible) {
    importCible = cible;
    $('#fichier').click();
  }

  $('#fichier').addEventListener('change', function () {
    var f = this.files && this.files[0];
    this.value = '';
    if (!f) return;
    toast('Lecture du fichier…', 8000);
    D.readFile(f).then(function (r) {
      $('#toast').hidden = true;
      var n = compterMots(r.contenu);
      if (importCible === 'editeur') {
        $('#champ-contenu').value = r.contenu;
        if (!$('#champ-titre').value.trim()) $('#champ-titre').value = r.titre;
        statsEditeur();
        sauverEdition(false);
        toast('Texte remplacé (' + n + ' mots)');
        return;
      }
      var t = S.save({ titre: r.titre, categorie: '', contenu: r.contenu });
      if (S.error()) { message('Enregistrement impossible', esc(S.error())); return; }
      if (ecranCourant === 'bibliotheque') rendreBibliotheque();
      message('Document importé', '<p><b>« ' + esc(t.titre) + ' »</b><br>' + n + ' mots · durée de lecture ≈ ' + duree(n) + '</p><p>Il est enregistré dans votre bibliothèque.</p>', [
        { label: 'Vérifier / modifier', fn: function () { ouvrirEditeur(t.id); } },
        { label: 'Lire maintenant', principal: true, fn: function () { ouvrirLecture(t.id); } }
      ]);
    }).catch(function (e) {
      $('#toast').hidden = true;
      message('Import impossible', '<p>' + esc(e.message || e) + '</p><p>Formats acceptés : Word (.docx) et texte (.txt). Vous pouvez aussi copier-coller votre texte dans « Nouveau texte ».</p>');
    });
  });

  /* =====================================================================
   * Sauvegarde (export / restauration)
   * ===================================================================== */
  function exporter() {
    var blob = new Blob([S.exportAll()], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'contretemps-prompteur-sauvegarde-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
    toast('Fichier de sauvegarde créé (dossier Téléchargements)', 4000);
  }
  $('#fichier-sauvegarde').addEventListener('change', function () {
    var f = this.files && this.files[0];
    this.value = '';
    if (!f) return;
    f.text().then(function (txt) {
      var n = S.importAll(txt);
      masquerFenetres();
      toast(n + ' texte(s) restauré(s)', 4000);
      if (ecranCourant === 'bibliotheque') rendreBibliotheque();
      if (ecranCourant === 'accueil') rendreAccueil();
    }).catch(function (e) { message('Restauration impossible', esc(e.message || e)); });
  });

  function ouvrirDemo() {
    var t = S.list().filter(function (x) { return x.demo; })[0];
    if (!t) {
      t = S.save({ titre: DEMO.titre, categorie: DEMO.categorie, contenu: DEMO.contenu });
      t.demo = true;
      S.save(t);
    }
    ouvrirLecture(t.id);
  }

  /* =====================================================================
   * PROMPTEUR
   * ===================================================================== */
  var defile = $('#defile'), texteEl = $('#texte'), ecranL = $('#ecran-lecture');
  var L = {
    texte: null, model: null, al: null, spans: [], tops: null,
    pos: -1, cw: -1, sent: -1,
    mode: 'voix', lecture: false, suivre: true,
    curY: 0, targetY: 0, glide: false, progY: -1,
    raf: 0, lastT: 0, userUntil: 0, toucher: false, apresUser: false,
    lineY: 0, lineH: 0, choix: -1,
    tail: [], dernierMot: 0, dernierAccord: 0, voixErreur: '', voixT: 0, autoPosT: 0,
    hideTimer: 0, saveTimer: 0, wakeLock: null, compteTimer: 0, reprendreTimer: 0
  };
  var voice = V.supported() ? new V({
    onWords: surMots,
    onState: function () { majEtatVoix(); },
    onError: surErreurVoix
  }) : null;
  if (voice) V.checkLocal().then(function (ok) { voice.local = ok; });

  function ouvrirLecture(id, sansHistorique) {
    var t = S.get(id);
    if (!t) return;
    if (!t.contenu.trim()) { toast('Ce texte est vide.'); return; }
    if (ecranCourant === 'lecture') quitterLecture();
    S.touch(id);
    L.texte = t;
    L.model = T.buildModel(t.contenu);
    L.al = new A.Aligner(L.model.tokens.map(function (x) { return x.n; }));
    L.lecture = false; L.suivre = true; L.choix = -1; L.voixErreur = '';
    L.cw = -1; L.sent = -1; L.pos = -1;
    $('#titre-lecture').textContent = t.titre;
    rendreTexte();
    afficher('lecture', sansHistorique);
    var mode = cfg.mode;
    if (mode === 'voix' && !voice) mode = 'auto';
    changerMode(mode, true);
    appliquerReglages();
    var nTok = L.model.tokens.length;
    var depart = (t.position >= 0 && t.position < nTok - 2) ? t.position : -1;
    setPos(depart, { instant: true });
    L.al.setPosition(depart, now());
    if (depart > 0) toast('Reprise là où vous vous étiez arrêté', 3000);
    demanderEveil();
    montrerCommandes();
    L.lastT = 0;
    cancelAnimationFrame(L.raf);
    L.raf = requestAnimationFrame(boucle);
  }

  function quitterLecture() {
    arreterLecture();
    cancelAnimationFrame(L.raf); L.raf = 0;
    if (L.texte) S.setPosition(L.texte.id, L.pos);
    clearTimeout(L.saveTimer);
    libererEveil();
    if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(function () {});
    $('#reprendre').hidden = true;
  }

  function rendreTexte() {
    var m = L.model, frag = document.createDocumentFragment();
    L.spans = new Array(m.words.length);
    m.paras.forEach(function (p) {
      var el = document.createElement('p');
      if (p.empty) { el.className = 'vide'; frag.appendChild(el); return; }
      for (var w = p.w0; w <= p.w1; w++) {
        if (w > p.w0) el.appendChild(document.createTextNode(' '));
        var sp = document.createElement('span');
        sp.className = 'm';
        sp.textContent = m.words[w].text;
        sp.setAttribute('data-w', w);
        el.appendChild(sp);
        L.spans[w] = sp;
      }
      frag.appendChild(el);
    });
    texteEl.innerHTML = '';
    texteEl.appendChild(frag);
    L.tops = null;
  }

  function appliquerReglages() {
    var p = prof();
    var st = document.documentElement.style;
    st.setProperty('--p-taille', p.taille + 'px');
    st.setProperty('--p-interligne', p.interligne);
    st.setProperty('--p-marges', p.marges + '%');
    texteEl.classList.toggle('miroir', !!p.miroir);
    texteEl.classList.toggle('surligner', !!cfg.surligner);
    $('#valeur-vitesse').textContent = cfg.vitesse;
    if (ecranCourant !== 'lecture') return;
    var h = defile.clientHeight || window.innerHeight;
    L.lineH = p.taille * p.interligne;
    L.lineY = Math.round(h * p.ligne / 100);
    texteEl.style.paddingTop = L.lineY + 'px';
    texteEl.style.paddingBottom = Math.max(h - L.lineY, 200) + 'px';
    var band = $('#ligne-lecture');
    band.style.top = (L.lineY - 4) + 'px';
    band.style.height = (L.lineH + 8) + 'px';
    L.tops = null;
    if (L.model) setPos(L.pos, { instant: true, force: true });
  }

  function topOf(w) {
    if (!L.tops) {
      var n = L.spans.length;
      L.tops = new Float64Array(n);
      for (var i = 0; i < n; i++) L.tops[i] = L.spans[i].offsetTop;
    }
    return L.tops[clamp(w, 0, L.tops.length - 1)] || 0;
  }

  function maxScroll() { return Math.max(0, defile.scrollHeight - defile.clientHeight); }

  /** Position = index du dernier jeton lu (-1 = rien lu) */
  function setPos(p, opts) {
    opts = opts || {};
    var m = L.model;
    if (!m) return;
    var nTok = m.tokens.length, nW = m.words.length;
    p = clamp(p, -1, nTok - 1);
    L.pos = p;
    var cw = p + 1 < nTok ? m.tokens[p + 1].d : nW;
    // Mots déjà lus (grisés)
    var old = L.cw < 0 ? 0 : L.cw;
    if (cw !== L.cw || opts.force) {
      var a = Math.min(old, cw), b = Math.max(old, cw);
      if (opts.force) { a = 0; b = nW; }
      for (var w = a; w < b && w < nW; w++) L.spans[w].classList.toggle('lu', w < cw);
      L.cw = cw;
    }
    // Phrase en cours
    var s = cw < nW ? m.words[cw].s : -1;
    if (s !== L.sent || opts.force) {
      if (L.sent >= 0) marquerPhrase(L.sent, false);
      if (s >= 0) marquerPhrase(s, true);
      L.sent = s;
    }
    $('#fin-texte').hidden = cw < nW;
    if (!opts.noScroll) {
      var wt = Math.min(cw, nW - 1);
      L.targetY = clamp(topOf(wt) - L.lineY, 0, maxScroll());
      L.glide = true;
      if (opts.instant) { L.curY = L.targetY; ecrireScroll(); }
    }
    majBoutons();
    clearTimeout(L.saveTimer);
    L.saveTimer = setTimeout(function () { if (L.texte) S.setPosition(L.texte.id, L.pos); }, 1500);
  }

  function marquerPhrase(s, on) {
    var ph = L.model.sentences[s];
    if (!ph) return;
    for (var w = ph.w0; w <= ph.w1; w++) L.spans[w].classList.toggle('ph', on);
  }

  /** Mot situé sur la ligne de lecture */
  function motSurLigne() {
    var y = defile.scrollTop + L.lineY + L.lineH * 0.5;
    var n = L.spans.length;
    if (!n) return 0;
    topOf(0);
    var lo = 0, hi = n - 1;
    while (lo < hi) {
      var mid = (lo + hi + 1) >> 1;
      if (L.tops[mid] <= y) lo = mid; else hi = mid - 1;
    }
    // premier mot de cette ligne
    var top = L.tops[lo];
    while (lo > 0 && L.tops[lo - 1] === top) lo--;
    return lo;
  }

  /** Position (jeton) juste avant le mot w */
  function posAvantMot(w) {
    var m = L.model;
    for (var i = w; i < m.words.length; i++) if (m.words[i].t0 >= 0) return m.words[i].t0 - 1;
    return m.tokens.length - 1;
  }

  function posDepuisLigne() {
    var p = posAvantMot(motSurLigne());
    if (p !== L.pos) setPos(p, { noScroll: true });
    if (L.al) L.al.setPosition(p, now());
  }

  function ecrireScroll() {
    var y = Math.round(L.curY * 2) / 2;
    if (Math.abs(defile.scrollTop - y) >= 0.5) defile.scrollTop = y;
    L.progY = defile.scrollTop;
  }

  function vitessePx() { return cfg.vitesse * 0.08 * L.lineH; } // lignes par seconde

  /* ---------- Boucle d'animation ---------- */
  function boucle(t) {
    L.raf = requestAnimationFrame(boucle);
    var dt = L.lastT ? Math.min(0.1, (t - L.lastT) / 1000) : 0.016;
    L.lastT = t;
    var n = now();
    if (defilementExterne()) surScrollUtilisateur(); // molette, souris, ascenseur…
    if (L.toucher || n < L.userUntil) { L.curY = defile.scrollTop; L.progY = defile.scrollTop; L.apresUser = true; return; }
    if (L.apresUser) {
      L.apresUser = false;
      L.curY = defile.scrollTop;
      if (L.mode === 'manuel') { L.glide = false; posDepuisLigne(); }
      if (L.mode === 'auto') { L.glide = false; posDepuisLigne(); }
    }
    if (L.glide && (L.mode !== 'voix' || L.suivre)) {
      L.targetY = Math.min(L.targetY, maxScroll());
      var diff = L.targetY - L.curY;
      if (Math.abs(diff) < 0.6) {
        L.curY = L.targetY;
        if (L.mode !== 'voix') L.glide = false;
      } else {
        var k = Math.abs(diff) > defile.clientHeight * 0.8 ? 5 : 2.6;
        var step = diff * (1 - Math.exp(-k * dt));
        var minStep = 20 * dt;
        if (Math.abs(step) < minStep) step = diff > 0 ? Math.min(diff, minStep) : Math.max(diff, -minStep);
        L.curY += step;
      }
      ecrireScroll();
    } else if (L.mode === 'auto' && L.lecture && !L.enCompte) {
      L.curY += vitessePx() * dt;
      var mx = maxScroll();
      if (L.curY >= mx) { L.curY = mx; ecrireScroll(); arreterLecture(); toast('Fin du texte'); }
      else ecrireScroll();
      if (n - L.autoPosT > 250) {
        L.autoPosT = n;
        var p = posAvantMot(motSurLigne());
        if (p !== L.pos) setPos(p, { noScroll: true });
      }
    }
    if (n - L.voixT > 300) { L.voixT = n; majEtatVoix(); }
  }

  /* ---------- Gestes de l'utilisateur sur le texte ---------- */
  defile.addEventListener('touchstart', function () { L.toucher = true; }, { passive: true });
  defile.addEventListener('touchend', function () { L.toucher = false; L.userUntil = now() + 400; }, { passive: true });
  defile.addEventListener('touchcancel', function () { L.toucher = false; L.userUntil = now() + 400; }, { passive: true });
  function defilementExterne() { return L.progY >= 0 && Math.abs(defile.scrollTop - L.progY) > 1.5; }
  function surScrollUtilisateur() {
    L.userUntil = now() + 500;
    L.progY = defile.scrollTop;
    L.curY = defile.scrollTop;
    if (L.mode === 'voix' && L.lecture) {
      L.suivre = false;
      montrerReprendre(true);
    }
  }
  defile.addEventListener('scroll', function () {
    if (defilementExterne()) surScrollUtilisateur(); // sinon : défilement programmé
  }, { passive: true });

  $('#scene').addEventListener('click', function (e) {
    if (ecranL.classList.contains('cache')) { montrerCommandes(); return; }
    var w = e.target && e.target.getAttribute && e.target.getAttribute('data-w');
    if (w === null || w === undefined) return;
    choisirMot(parseInt(w, 10));
  });

  function choisirMot(w) {
    if (L.choix >= 0 && L.spans[L.choix]) L.spans[L.choix].classList.remove('choisi');
    L.choix = w;
    L.spans[w].classList.add('choisi');
    if (L.mode === 'manuel') { reprendreIci(); return; }
    montrerReprendre(L.mode === 'voix' && !L.suivre);
  }

  function montrerReprendre(avecSuivre) {
    $('#reprendre').hidden = false;
    $('#btn-suivre').hidden = !avecSuivre;
    clearTimeout(L.reprendreTimer);
    L.reprendreTimer = setTimeout(cacherReprendre, 8000);
  }
  function cacherReprendre() {
    $('#reprendre').hidden = true;
    if (L.choix >= 0 && L.spans[L.choix]) L.spans[L.choix].classList.remove('choisi');
    L.choix = -1;
  }

  function reprendreIci() {
    var w = L.choix >= 0 ? L.choix : motSurLigne();
    var p = posAvantMot(w);
    cacherReprendre();
    allerA(p);
    toast('Reprise ici');
  }

  function suivreVoix() {
    cacherReprendre();
    L.suivre = true;
    L.glide = true;
  }

  function allerA(p) {
    setPos(p);
    if (L.al) L.al.setPosition(L.pos, now());
    L.suivre = true;
    L.userUntil = 0;
  }

  /* ---------- Navigation phrase / paragraphe ---------- */
  function phraseCourante() {
    var m = L.model;
    if (L.sent >= 0) return L.sent;
    return m.readable.length ? m.readable[m.readable.length - 1] : -1;
  }
  function allerPhrase(dir) {
    var m = L.model, r = m.readable;
    if (!r.length) return;
    var s = phraseCourante();
    var i = r.indexOf(s);
    if (i < 0) { // phrase sans mot prononçable : on cherche la suivante
      i = 0;
      while (i < r.length && r[i] < s) i++;
    }
    var debut = m.sentences[r[clamp(i, 0, r.length - 1)]].t0;
    var cible;
    if (dir === 0) {               // début de la phrase en cours (ou précédente si déjà au début)
      cible = (L.pos + 1 > debut || L.cw >= m.words.length) ? clamp(i, 0, r.length - 1) : i - 1;
    } else if (dir < 0) {
      cible = (L.pos + 1 > debut + 2) ? i : i - 1;  // en milieu de phrase : revient à son début
      if (L.cw >= m.words.length) cible = r.length - 1;
    } else {
      cible = i + 1;
    }
    if (cible < 0) cible = 0;
    if (cible >= r.length) { allerA(m.tokens.length - 1); return; }
    allerA(m.sentences[r[cible]].t0 - 1);
  }
  function allerParagraphe(dir) {
    var m = L.model;
    var cw = Math.min(L.cw, m.words.length - 1);
    var p = m.words[cw] ? m.words[cw].p : 0;
    var paras = m.paras;
    function premierJeton(pi) {
      var pa = paras[pi];
      if (!pa || pa.empty) return -1;
      for (var w = pa.w0; w <= pa.w1; w++) if (m.words[w].t0 >= 0) return m.words[w].t0;
      return -1;
    }
    var pi = p, t0;
    if (dir < 0) {
      t0 = premierJeton(p);
      if (t0 >= 0 && L.pos + 1 > t0 && L.cw < m.words.length) { allerA(t0 - 1); return; }
      for (pi = p - 1; pi >= 0; pi--) { t0 = premierJeton(pi); if (t0 >= 0) { allerA(t0 - 1); return; } }
      allerA(-1);
    } else {
      for (pi = p + 1; pi < paras.length; pi++) { t0 = premierJeton(pi); if (t0 >= 0) { allerA(t0 - 1); return; } }
      allerA(m.tokens.length - 1);
    }
  }

  /* ---------- Modes et lecture ---------- */
  function changerMode(mode, initial) {
    if (mode === 'voix' && !voice) {
      message('Reconnaissance vocale indisponible', '<p>Ce navigateur ne permet pas la reconnaissance vocale.</p><p>Pour que le texte suive votre voix, ouvrez Contretemps Prompteur dans <b>Google Chrome</b>. En attendant, le mode automatique est activé.</p>');
      mode = 'auto';
    }
    if (!initial && L.lecture) arreterLecture();
    L.mode = mode;
    cfg.mode = mode;
    sauverReglages();
    ecranL.classList.remove('mode-voix', 'mode-auto', 'mode-manuel');
    ecranL.classList.add('mode-' + mode);
    $$('#choix-mode button').forEach(function (b) { b.classList.toggle('actif', b.getAttribute('data-mode') === mode); });
    L.suivre = true;
    L.glide = mode !== 'auto';
    cacherReprendre();
    majBoutons();
    majEtatVoix();
  }

  function demarrerOuPause() {
    if (L.lecture) { arreterLecture(); montrerCommandes(); return; }
    if (L.mode === 'manuel') { allerPhrase(1); return; }
    if (L.cw >= L.model.words.length) allerA(-1); // texte terminé : on recommence
    pleinEcran(true);
    if (L.mode === 'voix') demarrerVoix();
    else demarrerAuto();
  }

  function demarrerAuto() {
    var n = cfg.compte ? 3 : 0;
    var el = $('#compte');
    clearInterval(L.compteTimer);
    L.lecture = true;
    L.glide = false;
    L.curY = defile.scrollTop;
    L.enCompte = n > 0;
    majBoutons();
    if (!n) { planifierMasquage(); return; }
    el.textContent = n; el.hidden = false;
    L.compteTimer = setInterval(function () {
      n--;
      if (n <= 0 || !L.lecture) {
        clearInterval(L.compteTimer); el.hidden = true; L.enCompte = false;
        L.curY = defile.scrollTop;
        planifierMasquage();
        return;
      }
      el.textContent = n;
    }, 800);
  }

  function demarrerVoix() {
    if (!voice) { changerMode('auto'); return; }
    if (location.protocol === 'http:' && !/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) {
      message('Micro bloqué', '<p>Le micro ne fonctionne que si l\'application est ouverte par une adresse sécurisée (https://). Consultez le guide d\'installation.</p>', [
        { label: 'Mode automatique', principal: true, fn: function () { changerMode('auto'); } }]);
      return;
    }
    if (!cfg.consentVoix) {
      message('Utiliser le micro ?', '<p>En mode <b>Voix</b>, Contretemps Prompteur écoute le micro pour savoir où vous en êtes dans votre texte.</p>' +
        '<p>Pour transformer votre voix en mots, <b>Google Chrome utilise le service de reconnaissance vocale de Google</b> : le son du micro peut donc être envoyé à Google pendant la lecture (sauf si la reconnaissance hors ligne est disponible sur la tablette).</p>' +
        '<p><b>Votre texte, lui, n\'est jamais envoyé</b> : la comparaison entre votre voix et le texte se fait sur la tablette.</p>' +
        '<p>Vous pourrez toujours utiliser les modes Auto ou Manuel, qui n\'utilisent pas le micro.</p>', [
        { label: 'Mode automatique', fn: function () { changerMode('auto'); } },
        { label: 'J\'accepte', principal: true, fn: function () { cfg.consentVoix = true; sauverReglages(); demarrerVoix(); } }
      ]);
      return;
    }
    L.voixErreur = '';
    L.lecture = true;
    L.suivre = true;
    L.glide = true;
    L.dernierMot = 0;
    L.dernierAccord = now();
    L.al.setPosition(L.pos, now());
    voice.history = [];
    voice.start();
    majBoutons();
    majEtatVoix();
    planifierMasquage();
  }

  function arreterLecture() {
    if (voice && voice.active) voice.stop();
    clearInterval(L.compteTimer);
    $('#compte').hidden = true;
    L.enCompte = false;
    L.lecture = false;
    majBoutons();
    majEtatVoix();
  }

  function surMots(tail) {
    L.tail = tail;
    var n = now();
    L.dernierMot = n;
    if (!L.lecture || L.mode !== 'voix' || !L.al) return;
    var r = L.al.update(tail, n);
    if (!r) return;
    L.dernierAccord = n;
    if (r.moved) {
      if (!L.suivre) { L.suivre = true; cacherReprendre(); }
      setPos(r.idx);
      if (r.global) toast('Passage retrouvé ✓', 1800);
    }
  }

  function surErreurVoix(code) {
    L.lecture = false;
    majBoutons();
    var txt = {
      'not-allowed': 'L\'accès au micro a été refusé.',
      'service-not-allowed': 'La reconnaissance vocale est bloquée sur cet appareil.',
      'audio-capture': 'Aucun micro n\'a été détecté.',
      'network': 'La reconnaissance vocale a besoin d\'une connexion internet.',
      'language-not-supported': 'Le français n\'est pas disponible pour la reconnaissance vocale.',
      'unsupported': 'La reconnaissance vocale n\'est pas disponible dans ce navigateur.'
    }[code] || ('La reconnaissance vocale s\'est arrêtée (' + code + ').');
    L.voixErreur = txt;
    majEtatVoix();
    var aide = code === 'not-allowed'
      ? '<p>Pour l\'autoriser : touchez le cadenas à gauche de l\'adresse dans Chrome → <b>Autorisations</b> → <b>Micro</b> → Autoriser. Puis touchez à nouveau Démarrer.</p>'
      : code === 'network' ? '<p>Vérifiez le Wi-Fi, ou utilisez le mode automatique qui fonctionne sans connexion.</p>' : '';
    message('Micro indisponible', '<p>' + esc(txt) + '</p>' + aide, [
      { label: 'Fermer' },
      { label: 'Passer en mode automatique', principal: true, fn: function () { changerMode('auto'); } }
    ]);
  }

  function retrouverLeFil() {
    if (L.mode !== 'voix') return;
    if (!L.lecture) { demarrerVoix(); }
    var r = L.al.findThread(L.tail || [], now());
    if (r) {
      L.suivre = true; cacherReprendre();
      setPos(r.idx);
      toast('Passage retrouvé ✓');
    } else {
      L.suivre = true; L.glide = true;
      toast('Lisez quelques mots : je cherche le passage dans tout le texte…', 3500);
    }
  }

  function majBoutons() {
    var b = $('#btn-demarrer');
    if (!b) return;
    var icone, label;
    if (L.mode === 'manuel') { icone = 'suivant'; label = 'Suivant'; }
    else if (L.lecture) { icone = 'pause'; label = 'Pause'; }
    else if (L.pos >= 0 && L.model && L.cw < L.model.words.length) { icone = 'lecture'; label = 'Reprendre'; }
    else { icone = 'lecture'; label = 'Démarrer'; }
    var sp = b.querySelector('[data-icone]');
    if (sp.getAttribute('data-icone') !== icone) { sp.setAttribute('data-icone', icone); I.fill(b); }
    b.querySelector('b').textContent = label;
    var mic = $('#btn-micro');
    var micOn = L.mode === 'voix' && L.lecture;
    mic.classList.toggle('actif-micro', micOn);
    var ms = mic.querySelector('[data-icone]');
    var mi = micOn ? 'micro' : 'micro-off';
    if (ms.getAttribute('data-icone') !== mi) { ms.setAttribute('data-icone', mi); I.fill(mic); }
    mic.lastChild.textContent = micOn ? 'Micro activé' : 'Micro coupé';
    $('[data-action="suivant"]', ecranL).hidden = L.mode === 'manuel';
  }

  function majEtatVoix() {
    var el = $('#etat-voix');
    if (ecranCourant !== 'lecture' || L.mode !== 'voix') { el.hidden = true; return; }
    var n = now(), cls = '', txt;
    if (L.voixErreur && !L.lecture) { cls = 'erreur'; txt = L.voixErreur; }
    else if (!L.lecture) txt = 'Micro coupé — touchez ' + (L.pos >= 0 ? 'Reprendre' : 'Démarrer');
    else if (!L.dernierMot && n - L.dernierAccord < 4000) { cls = 'ecoute'; txt = 'À l\'écoute… commencez à lire'; }
    else if (n - L.dernierMot < 1600) {
      if (n - L.dernierAccord > 4500) { cls = 'attente'; txt = 'Je cherche où vous en êtes…'; }
      else { cls = 'ecoute'; txt = 'Je vous suis'; }
    } else { cls = 'attente'; txt = 'En pause — reprenez quand vous voulez'; }
    var html = '<span class="point"></span>' + esc(txt);
    if (el._html !== html) { el.innerHTML = html; el._html = html; }
    el.className = 'etat-voix ' + cls;
    el.hidden = false;
  }

  /* ---------- Commandes visibles / masquées ---------- */
  function montrerCommandes() {
    ecranL.classList.remove('cache');
    planifierMasquage();
  }
  function planifierMasquage() {
    clearTimeout(L.hideTimer);
    if (L.lecture && cfg.masquerAuto) L.hideTimer = setTimeout(cacherCommandes, 4000);
  }
  function cacherCommandes() {
    clearTimeout(L.hideTimer);
    if (ecranCourant === 'lecture') ecranL.classList.add('cache');
  }
  $$('.commandes').forEach(function (c) {
    c.addEventListener('pointerdown', function () { planifierMasquage(); });
  });

  /* ---------- Plein écran et écran toujours allumé ---------- */
  function pleinEcran(seulementActiver) {
    var d = document;
    var standalone = window.matchMedia && window.matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches;
    if (d.fullscreenElement) {
      if (!seulementActiver && d.exitFullscreen) d.exitFullscreen().catch(function () {});
      return;
    }
    if (seulementActiver && standalone) return;
    var el = d.documentElement;
    try {
      var p = el.requestFullscreen ? el.requestFullscreen({ navigationUI: 'hide' }) : (el.webkitRequestFullscreen && el.webkitRequestFullscreen());
      if (p && p.catch) p.catch(function () {});
    } catch (e) { /* rien */ }
  }
  document.addEventListener('fullscreenchange', function () {
    if (ecranCourant === 'lecture') setTimeout(appliquerReglages, 150);
  });

  function demanderEveil() {
    try {
      if ('wakeLock' in navigator) {
        navigator.wakeLock.request('screen').then(function (wl) { L.wakeLock = wl; }).catch(function () {});
      }
    } catch (e) { /* rien */ }
  }
  function libererEveil() {
    if (L.wakeLock) { try { L.wakeLock.release(); } catch (e) { /* rien */ } L.wakeLock = null; }
  }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') {
      if (ecranCourant === 'lecture') {
        demanderEveil();
        if (L.lecture && L.mode === 'voix' && voice && !voice.rec) voice.start();
      }
    } else {
      if (ecranCourant === 'editeur') sauverEdition(true);
      if (L.texte && ecranCourant === 'lecture') S.setPosition(L.texte.id, L.pos);
    }
  });
  window.addEventListener('pagehide', function () {
    if (ecranCourant === 'editeur') sauverEdition(true);
    if (L.texte && ecranCourant === 'lecture') S.setPosition(L.texte.id, L.pos);
  });

  var resizeTimer = 0;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { if (ecranCourant === 'lecture') appliquerReglages(); }, 200);
  });

  /* ---------- Clavier, télécommande, pédale Bluetooth ---------- */
  document.addEventListener('keydown', function (e) {
    if (ecranCourant !== 'lecture' || fenetreOuverte()) return;
    var k = e.key;
    if (k === ' ' || k === 'Enter' || k === 'MediaPlayPause') { demarrerOuPause(); }
    else if (k === 'ArrowDown' || k === 'PageDown' || k === 'ArrowRight') { allerPhrase(1); }
    else if (k === 'ArrowUp' || k === 'PageUp' || k === 'ArrowLeft') { allerPhrase(-1); }
    else if (k === '+' || k === '=') { changerVitesse(1); }
    else if (k === '-') { changerVitesse(-1); }
    else if (k === 'Escape') { montrerCommandes(); return; }
    else return;
    e.preventDefault();
  });

  function changerVitesse(d) {
    cfg.vitesse = clamp(cfg.vitesse + d, 1, 15);
    $('#valeur-vitesse').textContent = cfg.vitesse;
    sauverReglages();
  }

  /* =====================================================================
   * Fenêtre des réglages
   * ===================================================================== */
  var CURSEURS = [
    { id: 'taille', fmt: function (v) { return v + ' px'; } },
    { id: 'interligne', fmt: function (v) { return '× ' + Number(v).toFixed(2); } },
    { id: 'marges', fmt: function (v) { return v + ' %'; } },
    { id: 'ligne', fmt: function (v) { return v + ' % du haut'; } },
    { id: 'vitesse', fmt: function (v) { return v; }, global: true }
  ];

  function remplirReglages() {
    var p = prof();
    $$('#choix-profil button').forEach(function (b) { b.classList.toggle('actif', b.getAttribute('data-profil') === cfg.profil); });
    $('#desc-profil').textContent = PROFILS[cfg.profil].desc;
    CURSEURS.forEach(function (c) {
      var v = c.global ? cfg[c.id] : p[c.id];
      $('#r-' + c.id).value = v;
      $('#o-' + c.id).textContent = c.fmt(v);
    });
    $('#c-miroir').checked = !!p.miroir;
    $('#c-surligner').checked = !!cfg.surligner;
    $('#c-masquer').checked = !!cfg.masquerAuto;
    $('#c-compte').checked = !!cfg.compte;
    $('#apercu-reglages').style.transform = p.miroir ? 'scaleX(-1)' : '';
    appliquerReglages();
  }

  CURSEURS.forEach(function (c) {
    $('#r-' + c.id).addEventListener('input', function () {
      var v = parseFloat(this.value);
      if (c.global) cfg[c.id] = v; else prof()[c.id] = v;
      $('#o-' + c.id).textContent = c.fmt(v);
      sauverReglages();
      appliquerReglages();
    });
  });
  $('#c-miroir').addEventListener('change', function () { prof().miroir = this.checked; sauverReglages(); remplirReglages(); });
  $('#c-surligner').addEventListener('change', function () { cfg.surligner = this.checked; sauverReglages(); appliquerReglages(); });
  $('#c-masquer').addEventListener('change', function () { cfg.masquerAuto = this.checked; sauverReglages(); });
  $('#c-compte').addEventListener('change', function () { cfg.compte = this.checked; sauverReglages(); });

  /* =====================================================================
   * Actions (délégation des clics)
   * ===================================================================== */
  var ACTIONS = {
    'nouveau': function () { ouvrirEditeur(null); },
    'importer': function () { choisirFichier('nouveau'); },
    'importer-editeur': function () {
      if ($('#champ-contenu').value.trim()) {
        message('Remplacer le texte ?', '<p>Le texte actuel sera remplacé par le contenu du fichier choisi.</p>', [
          { label: 'Annuler' }, { label: 'Choisir un fichier', principal: true, fn: function () { choisirFichier('editeur'); } }]);
      } else choisirFichier('editeur');
    },
    'bibliotheque': function () { afficher('bibliotheque'); },
    'demo': ouvrirDemo,
    'retour': retour,
    'aide': function () { ouvrirFenetre('fen-aide'); },
    'sauvegarde': function () { ouvrirFenetre('fen-sauvegarde'); },
    'exporter': exporter,
    'restaurer': function () { $('#fichier-sauvegarde').click(); },
    'reglages': function () { remplirReglages(); ouvrirFenetre('fen-reglages'); },
    'fermer': fermerFenetre,
    'filtre': function (el) { filtreCat = el.getAttribute('data-cat') || ''; rendreBibliotheque(); },
    'lire': function (el) { ouvrirLecture(el.getAttribute('data-id')); },
    'modifier': function (el) { ouvrirEditeur(el.getAttribute('data-id')); },
    'dupliquer': function (el) {
      var t = S.duplicate(el.getAttribute('data-id'));
      if (t) { toast('Copie créée : « ' + t.titre + ' »'); rendreBibliotheque(); }
    },
    'supprimer': function (el) {
      var t = S.get(el.getAttribute('data-id'));
      if (!t) return;
      message('Supprimer ce texte ?', '<p><b>« ' + esc(t.titre) + ' »</b> sera définitivement supprimé de la tablette.</p>', [
        { label: 'Annuler' },
        { label: 'Supprimer', danger: true, fn: function () { S.remove(t.id); toast('Texte supprimé'); rendreBibliotheque(); } }
      ]);
    },
    'coller': function () {
      var ta = $('#champ-contenu');
      if (navigator.clipboard && navigator.clipboard.readText) {
        navigator.clipboard.readText().then(function (txt) {
          if (!txt) { toast('Le presse-papiers est vide'); return; }
          var a = ta.selectionStart || 0, b = ta.selectionEnd || 0;
          ta.value = ta.value.slice(0, a) + txt + ta.value.slice(b);
          ta.dispatchEvent(new Event('input'));
          toast('Texte collé');
        }).catch(function () { toast('Appui long dans la zone de texte, puis « Coller »', 4000); ta.focus(); });
      } else { toast('Appui long dans la zone de texte, puis « Coller »', 4000); ta.focus(); }
    },
    'lire-editeur': function () {
      var t = sauverEdition(false);
      if (!t || !t.contenu.trim()) { toast('Le texte est vide'); return; }
      ouvrirLecture(t.id);
    },
    // Prompteur
    'quitter-lecture': retour,
    'demarrer': demarrerOuPause,
    'precedent': function () { allerPhrase(-1); },
    'suivant': function () { allerPhrase(1); },
    'phrase-courante': function () { allerPhrase(0); },
    'paragraphe-prec': function () { allerParagraphe(-1); },
    'paragraphe-suiv': function () { allerParagraphe(1); },
    'retrouver': retrouverLeFil,
    'micro': function () {
      if (L.mode !== 'voix') { changerMode('voix'); if (L.mode === 'voix') demarrerVoix(); return; }
      if (L.lecture) arreterLecture(); else demarrerVoix();
    },
    'moins-vite': function () { changerVitesse(-1); },
    'plus-vite': function () { changerVitesse(1); },
    'reprendre-ici': reprendreIci,
    'suivre-voix': suivreVoix,
    'debut': function () { allerA(-1); toast('Retour au début'); },
    'masquer': cacherCommandes,
    'plein-ecran': function () { pleinEcran(false); },
    'reinit-profil': function () {
      cfg.profils[cfg.profil] = clone(PROFILS[cfg.profil]);
      sauverReglages();
      remplirReglages();
      toast('Profil « ' + PROFILS[cfg.profil].nom + ' » rétabli');
    }
  };

  document.addEventListener('click', function (e) {
    var el = e.target.closest ? e.target.closest('[data-action],[data-mode],[data-profil]') : null;
    if (!el) return;
    if (el.hasAttribute('data-mode')) { changerMode(el.getAttribute('data-mode')); return; }
    if (el.hasAttribute('data-profil')) {
      cfg.profil = el.getAttribute('data-profil');
      sauverReglages();
      remplirReglages();
      return;
    }
    var fn = ACTIONS[el.getAttribute('data-action')];
    if (fn) { e.preventDefault(); fn(el); }
  });
  $('#voile').addEventListener('click', function () { if ($('#fen-message').hidden) fermerFenetre(); });

  /* =====================================================================
   * Démarrage
   * ===================================================================== */
  function verifierEnvironnement() {
    var msgs = [];
    if (!voice) msgs.push('La reconnaissance vocale n\'est pas disponible dans ce navigateur. Pour que le texte suive votre voix, ouvrez Contretemps Prompteur dans <b>Google Chrome</b>. Les modes Auto et Manuel restent disponibles.');
    else if (location.protocol === 'http:' && !/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) msgs.push('Le micro ne peut fonctionner qu\'avec une adresse sécurisée (https://). Voir le guide d\'installation.');
    if (!S.settings || S.error()) msgs.push('Le stockage local est indisponible : vos textes ne pourront pas être conservés.');
    var el = $('#alerte-voix');
    el.innerHTML = msgs.join('<br>');
    el.hidden = !msgs.length;
  }

  I.fill(document);
  appliquerReglages();
  verifierEnvironnement();
  S.askPersistence();
  history.replaceState({ ecran: 'accueil' }, '', '#accueil');
  rendreAccueil();

  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    navigator.serviceWorker.register('sw.js').catch(function () { /* hors ligne indisponible */ });
  }

  // Outils de test (simulation de la voix sans micro) — utilisés pour les tests automatiques
  window.CTP = {
    etat: function () { return { pos: L.pos, mot: L.cw, phrase: L.sent, mode: L.mode, lecture: L.lecture, suivre: L.suivre, scroll: defile.scrollTop, cible: L.targetY }; },
    simulerParole: function (texte, msParMot) {
      var mots = A.spokenWords(texte), heard = (L.tail || []).slice(), i = 0;
      if (!L.lecture) { L.lecture = true; L.mode = 'voix'; majBoutons(); }
      return new Promise(function (res) {
        (function suivant() {
          if (i >= mots.length) { res(window.CTP.etat()); return; }
          heard.push(mots[i++]);
          surMots(heard.slice(-12));
          setTimeout(suivant, msParMot || 250);
        })();
      });
    },
    ouvrir: ouvrirLecture,
    demo: ouvrirDemo
  };
})();
