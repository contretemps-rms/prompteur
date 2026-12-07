/*
 * Contretemps Prompteur — lecture des fichiers Word (.docx) et texte (.txt)
 * Sans bibliothèque externe : lecteur ZIP + décompression « deflate »
 * (natif via DecompressionStream si disponible, sinon en JavaScript).
 */
(function (root) {
  'use strict';

  /* ---------- Décompression deflate (inspirée de « puff », zlib) ---------- */
  var LBASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
  var LEXT = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
  var DBASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
  var DEXT = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
  var CL_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

  function buildHuff(lengths, n) {
    var counts = new Uint16Array(16), offs = new Uint16Array(16), syms = new Uint16Array(n), i;
    for (i = 0; i < n; i++) counts[lengths[i]]++;
    counts[0] = 0;
    for (i = 1; i < 16; i++) offs[i] = offs[i - 1] + counts[i - 1];
    for (i = 0; i < n; i++) if (lengths[i]) syms[offs[lengths[i]]++] = i;
    return { counts: counts, syms: syms };
  }

  var fixedLit = null, fixedDist = null;
  function fixedTables() {
    if (fixedLit) return;
    var l = new Uint8Array(288), i;
    for (i = 0; i < 144; i++) l[i] = 8;
    for (; i < 256; i++) l[i] = 9;
    for (; i < 280; i++) l[i] = 7;
    for (; i < 288; i++) l[i] = 8;
    fixedLit = buildHuff(l, 288);
    var d = new Uint8Array(30);
    for (i = 0; i < 30; i++) d[i] = 5;
    fixedDist = buildHuff(d, 30);
  }

  function inflateRaw(data, sizeHint) {
    var out = new Uint8Array(Math.max(1024, sizeHint || data.length * 4)), op = 0;
    var ip = 0, bitbuf = 0, bitcnt = 0;
    function need(n) {
      if (op + n > out.length) {
        var o = new Uint8Array(Math.max(out.length * 2, op + n));
        o.set(out); out = o;
      }
    }
    function bits(n) {
      while (bitcnt < n) {
        if (ip >= data.length) throw new Error('Fichier compressé incomplet');
        bitbuf |= data[ip++] << bitcnt; bitcnt += 8;
      }
      var v = bitbuf & ((1 << n) - 1);
      bitbuf >>>= n; bitcnt -= n;
      return v;
    }
    function decode(h) {
      var code = 0, first = 0, index = 0;
      for (var len = 1; len < 16; len++) {
        code |= bits(1);
        var count = h.counts[len];
        if (code - count < first) return h.syms[index + (code - first)];
        index += count; first += count; first <<= 1; code <<= 1;
      }
      throw new Error('Code de compression invalide');
    }
    function codes(lit, dist) {
      for (;;) {
        var sym = decode(lit);
        if (sym < 256) { need(1); out[op++] = sym; }
        else if (sym === 256) return;
        else {
          sym -= 257;
          if (sym >= 29) throw new Error('Longueur invalide');
          var len = LBASE[sym] + bits(LEXT[sym]);
          var ds = decode(dist);
          var d = DBASE[ds] + bits(DEXT[ds]);
          if (d > op) throw new Error('Distance invalide');
          need(len);
          for (var k = 0; k < len; k++) { out[op] = out[op - d]; op++; }
        }
      }
    }
    var last;
    do {
      last = bits(1);
      var type = bits(2);
      if (type === 0) {
        bitbuf = 0; bitcnt = 0;
        if (ip + 4 > data.length) throw new Error('Bloc incomplet');
        var len = data[ip] | (data[ip + 1] << 8);
        ip += 4;
        need(len);
        out.set(data.subarray(ip, ip + len), op);
        ip += len; op += len;
      } else if (type === 1) {
        fixedTables();
        codes(fixedLit, fixedDist);
      } else if (type === 2) {
        var hlit = bits(5) + 257, hdist = bits(5) + 1, hclen = bits(4) + 4, i;
        var cl = new Uint8Array(19);
        for (i = 0; i < hclen; i++) cl[CL_ORDER[i]] = bits(3);
        var clh = buildHuff(cl, 19);
        var lens = new Uint8Array(hlit + hdist);
        i = 0;
        while (i < hlit + hdist) {
          var s = decode(clh), rep, val = 0;
          if (s < 16) { lens[i++] = s; continue; }
          if (s === 16) { if (!i) throw new Error('Répétition invalide'); val = lens[i - 1]; rep = 3 + bits(2); }
          else if (s === 17) rep = 3 + bits(3);
          else rep = 11 + bits(7);
          while (rep--) lens[i++] = val;
        }
        codes(buildHuff(lens.subarray(0, hlit), hlit), buildHuff(lens.subarray(hlit), hdist));
      } else {
        throw new Error('Type de bloc invalide');
      }
    } while (!last);
    return out.subarray(0, op);
  }

  function inflateNative(data) {
    var ds = new DecompressionStream('deflate-raw');
    var stream = new Blob([data]).stream().pipeThrough(ds);
    return new Response(stream).arrayBuffer().then(function (b) { return new Uint8Array(b); });
  }

  function inflate(data, size) {
    if (typeof DecompressionStream !== 'undefined') {
      return inflateNative(data).catch(function () { return inflateRaw(data, size); });
    }
    return Promise.resolve().then(function () { return inflateRaw(data, size); });
  }

  /* ---------- Lecture ZIP ---------- */
  function u16(b, o) { return b[o] | (b[o + 1] << 8); }
  function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }

  function readZipEntry(bytes, wanted) {
    var eocd = -1;
    for (var i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
      if (u32(bytes, i) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('Ce fichier n\'est pas un document Word (.docx) valide.');
    var count = u16(bytes, eocd + 10), p = u32(bytes, eocd + 16);
    var dec = new TextDecoder('utf-8');
    for (var n = 0; n < count; n++) {
      if (u32(bytes, p) !== 0x02014b50) break;
      var method = u16(bytes, p + 10), csize = u32(bytes, p + 20), usize = u32(bytes, p + 24);
      var nlen = u16(bytes, p + 28), elen = u16(bytes, p + 30), clen = u16(bytes, p + 32);
      var local = u32(bytes, p + 42);
      var name = dec.decode(bytes.subarray(p + 46, p + 46 + nlen));
      if (name === wanted) {
        var lnlen = u16(bytes, local + 26), lelen = u16(bytes, local + 28);
        var start = local + 30 + lnlen + lelen;
        var raw = bytes.subarray(start, start + csize);
        if (method === 0) return Promise.resolve(raw);
        if (method === 8) return inflate(raw, usize);
        return Promise.reject(new Error('Compression non prise en charge'));
      }
      p += 46 + nlen + elen + clen;
    }
    return Promise.reject(new Error('Contenu du document introuvable (word/document.xml).'));
  }

  /* ---------- Extraction du texte Word ---------- */
  function decodeEntities(s) {
    return s.replace(/&(lt|gt|amp|quot|apos|#\d+|#x[0-9a-fA-F]+);/g, function (m, e) {
      if (e === 'lt') return '<';
      if (e === 'gt') return '>';
      if (e === 'amp') return '&';
      if (e === 'quot') return '"';
      if (e === 'apos') return '\'';
      if (e.charAt(1) === 'x' || e.charAt(1) === 'X') return String.fromCodePoint(parseInt(e.slice(2), 16));
      return String.fromCodePoint(parseInt(e.slice(1), 10));
    });
  }

  function docxXmlToText(xml) {
    var body = xml;
    var b0 = xml.indexOf('<w:body');
    if (b0 >= 0) body = xml.slice(b0);
    // On retire les propriétés (tabulations de mise en page…) et le texte supprimé
    body = body.replace(/<w:pPr>[\s\S]*?<\/w:pPr>/g, '')
      .replace(/<w:rPr>[\s\S]*?<\/w:rPr>/g, '')
      .replace(/<w:del\b[\s\S]*?<\/w:del>/g, '')
      .replace(/<w:instrText\b[\s\S]*?<\/w:instrText>/g, '');
    var paras = [];
    var reP = /<w:p\b[^>]*\/>|<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g, m;
    while ((m = reP.exec(body))) {
      var inner = m[1] || '';
      var txt = '';
      var reT = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\b[^>]*\/>|<w:(?:br|cr)\b[^>]*\/>|<w:noBreakHyphen\/>/g, t;
      while ((t = reT.exec(inner))) {
        if (t[1] !== undefined) txt += decodeEntities(t[1]);
        else if (t[0].indexOf('<w:tab') === 0) txt += ' ';
        else if (t[0].indexOf('noBreakHyphen') >= 0) txt += '-';
        else txt += '\n';
      }
      paras.push(txt.replace(/[  \t]+/g, ' ').trim());
    }
    // Paragraphes Word séparés par une ligne vide ; les sauts de ligne internes restent simples
    return paras.map(function (p) { return cleanText(p); }).filter(Boolean).join('\n\n');
  }

  /** Normalise les sauts de ligne : un paragraphe vide entre deux paragraphes. */
  function cleanText(s, spaced) {
    var lines = String(s).replace(/\r\n?/g, '\n').split('\n').map(function (l) { return l.replace(/[ \t ]+/g, ' ').trim(); });
    var out = [], blank = true;
    for (var i = 0; i < lines.length; i++) {
      if (lines[i]) {
        if (out.length && (blank || spaced)) out.push('');
        out.push(lines[i]); blank = false;
      } else blank = true;
    }
    // Paragraphes Word consécutifs : on les sépare par une ligne vide pour la lisibilité
    return out.join('\n').replace(/\n{3,}/g, '\n\n');
  }

  function docxToText(arrayBuffer) {
    var bytes = new Uint8Array(arrayBuffer);
    if (bytes[0] === 0xD0 && bytes[1] === 0xCF) {
      return Promise.reject(new Error('Ancien format Word (.doc) : ouvre-le dans Word et enregistre-le en .docx.'));
    }
    return readZipEntry(bytes, 'word/document.xml').then(function (xmlBytes) {
      return docxXmlToText(new TextDecoder('utf-8').decode(xmlBytes));
    });
  }

  function bytesToText(arrayBuffer) {
    var bytes = new Uint8Array(arrayBuffer);
    if (bytes[0] === 0xFF && bytes[1] === 0xFE) return new TextDecoder('utf-16le').decode(bytes.subarray(2));
    if (bytes[0] === 0xFE && bytes[1] === 0xFF) return new TextDecoder('utf-16be').decode(bytes.subarray(2));
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^﻿/, '');
    } catch (e) {
      return new TextDecoder('windows-1252').decode(bytes);
    }
  }

  /** Lit un fichier choisi par l'utilisateur → {titre, contenu} */
  function readFile(file) {
    var name = file.name || 'Sans titre';
    var base = name.replace(/\.[^.]+$/, '');
    var ext = (name.match(/\.([^.]+)$/) || [, ''])[1].toLowerCase();
    return file.arrayBuffer().then(function (buf) {
      if (ext === 'docx' || ext === 'docm' || ext === 'dotx') return docxToText(buf);
      if (ext === 'doc') return Promise.reject(new Error('Ancien format Word (.doc) : ouvre-le dans Word et enregistre-le en .docx.'));
      if (ext === 'txt' || ext === 'text' || ext === 'md' || !ext) return cleanText(bytesToText(buf));
      // Format inconnu : on tente Word puis texte
      return docxToText(buf).catch(function () { return cleanText(bytesToText(buf)); });
    }).then(function (txt) {
      if (!txt || !txt.trim()) throw new Error('Aucun texte trouvé dans ce fichier.');
      return { titre: base, contenu: txt };
    });
  }

  var api = { readFile: readFile, docxToText: docxToText, docxXmlToText: docxXmlToText, inflateRaw: inflateRaw, cleanText: cleanText, bytesToText: bytesToText };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CTPDocx = api;
})(this);
