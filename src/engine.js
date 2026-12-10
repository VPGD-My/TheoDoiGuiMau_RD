/* =========================================================================
   engine.js – đọc Excel (.xlsx) và điền mẫu Word (.docx) ngay trên trình duyệt.
   Không gửi dữ liệu đi đâu. Cần thư viện JSZip (đã nhúng sẵn).
   ========================================================================= */
(function (global) {
  'use strict';
  const NS_S = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const NS_PR = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const NS_W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const NS_XML = 'http://www.w3.org/XML/1998/namespace';
  const XML_DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n';

  const parseXml = s => {
    const d = new DOMParser().parseFromString(s, 'application/xml');
    if (d.getElementsByTagName('parsererror').length) throw new Error('File XML hỏng');
    return d;
  };
  const kids = (el, ns, name) => Array.from(el.childNodes).filter(n => n.nodeType === 1 && n.namespaceURI === ns && n.localName === name);
  const kid = (el, ns, name) => kids(el, ns, name)[0] || null;
  const all = (el, ns, name) => Array.from(el.getElementsByTagNameNS(ns, name));

  /* ----------------------------- Ngày ----------------------------- */
  // Ngày lưu dạng Date theo UTC 00:00 để không lệch múi giờ.
  const mkDate = (y, m, d) => new Date(Date.UTC(y, m - 1, d));
  const fromOADate = n => new Date(Date.UTC(1899, 11, 30) + Math.round(n * 86400000));
  function toDate(v) {
    if (v instanceof Date) return v;
    if (typeof v === 'number' && v > 1 && v < 2958466) return fromOADate(v);
    if (typeof v === 'string') {
      const s = v.trim();
      let m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/);
      if (m) return mkDate(+m[3], +m[2], +m[1]);
      m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (m) return mkDate(+m[1], +m[2], +m[3]);
    }
    return null;
  }
  const pad = n => String(n).padStart(2, '0');
  function fmtDate(d, f) {
    const dd = pad(d.getUTCDate()), MM = pad(d.getUTCMonth() + 1), yyyy = String(d.getUTCFullYear());
    return f.replace(/yyyy|dd|MM/g, t => ({ yyyy, dd, MM })[t]);
  }
  const isoOf = d => d ? `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}` : '';

  /* -------------------------- Định dạng giá trị -------------------------- */
  const isEmpty = v => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
  function plain(v) {
    if (isEmpty(v)) return '';
    if (v instanceof Date) return fmtDate(v, 'dd/MM/yyyy');
    if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(+v.toFixed(10)).replace('.', ',');
    if (typeof v === 'boolean') return v ? 'Có' : 'Không';
    return String(v).replace(/^[ \u00a0\r]+|[ \u00a0\r]+$/g, ''); // giữ \t, \n để đổi thành tab/xuống dòng Word
  }
  function format(v, spec) {
    if (isEmpty(v)) return '';
    spec = (spec || '').trim();
    if (!spec) return plain(v);
    const up = spec.toUpperCase();
    if (up === 'UPPER') return plain(v).toLocaleUpperCase('vi-VN');
    if (up === 'LOWER') return plain(v).toLocaleLowerCase('vi-VN');
    if (/^(dd|MM|yyyy|[dMy\/.\- ]+)$/.test(spec)) { const d = toDate(v); if (d) return fmtDate(d, spec); }
    return plain(v);
  }
  const TOKEN = /\{\{\s*([^{}]+?)\s*\}\}/g;
  function splitToken(tok) { const i = tok.indexOf(':'); return i < 0 ? [tok.trim(), ''] : [tok.slice(0, i).trim(), tok.slice(i + 1)]; }

  /* ------------------------------ Đọc Excel ------------------------------ */
  function isDateFmt(id, code) {
    if ((id >= 14 && id <= 22) || (id >= 27 && id <= 36) || (id >= 45 && id <= 47) || (id >= 50 && id <= 58)) return true;
    if (!code) return false;
    const c = code.replace(/"[^"]*"|\[[^\]]*\]|\\./g, '').toLowerCase();
    return /[dmyhs]/.test(c) && !/^[#0.,%\s]*$/.test(c);
  }
  async function readXlsx(buf) {
    let zip;
    try { zip = await JSZip.loadAsync(buf); } catch (e) { throw new Error('File không phải Excel .xlsx hợp lệ.'); }
    const load = async p => { const f = zip.file(p); return f ? parseXml(await f.async('string')) : null; };
    const wb = await load('xl/workbook.xml');
    if (!wb) throw new Error('File không phải Excel .xlsx hợp lệ.');
    const relDoc = await load('xl/_rels/workbook.xml.rels');
    const rels = {};
    if (relDoc) all(relDoc, NS_PR, 'Relationship').forEach(r => rels[r.getAttribute('Id')] = r.getAttribute('Target'));
    const shared = [];
    const sst = await load('xl/sharedStrings.xml');
    if (sst) kids(sst.documentElement, NS_S, 'si').forEach(si => {
      shared.push(all(si, NS_S, 't').filter(t => t.parentNode.localName !== 'rPh').map(t => t.textContent).join(''));
    });
    const styleIsDate = [];
    const st = await load('xl/styles.xml');
    if (st) {
      const custom = {};
      all(st, NS_S, 'numFmt').forEach(n => custom[+n.getAttribute('numFmtId')] = n.getAttribute('formatCode'));
      const xfs = kid(st.documentElement, NS_S, 'cellXfs');
      if (xfs) kids(xfs, NS_S, 'xf').forEach(xf => { const id = +(xf.getAttribute('numFmtId') || 0); styleIsDate.push(isDateFmt(id, custom[id])); });
    }
    const colIdx = ref => { let n = 0; for (const ch of ref) { const c = ch.toUpperCase().charCodeAt(0); if (c >= 65 && c <= 90) n = n * 26 + c - 64; else break; } return n; };
    const sheets = {};
    for (const sh of all(wb, NS_S, 'sheet')) {
      const target = rels[sh.getAttributeNS(NS_R, 'id')];
      if (!target) continue;
      const path = target.startsWith('/') ? target.slice(1) : 'xl/' + target.replace(/^\.\//, '');
      const doc = await load(path);
      if (!doc) continue;
      const rows = {};
      for (const row of all(doc, NS_S, 'row')) {
        const r = +row.getAttribute('r'); const cells = {}; let next = 1;
        for (const c of kids(row, NS_S, 'c')) {
          const ref = c.getAttribute('r'); const col = ref ? colIdx(ref) : next; next = col + 1;
          const t = c.getAttribute('t'); const s = +(c.getAttribute('s') || 0);
          const vEl = kid(c, NS_S, 'v'); const v = vEl ? vEl.textContent : null;
          let val = null;
          if (t === 's') val = shared[+v] ?? null;
          else if (t === 'inlineStr') val = all(c, NS_S, 't').map(x => x.textContent).join('');
          else if (t === 'str' || t === 'e') val = v;
          else if (t === 'b') val = v === '1';
          else if (v !== null && v !== '') { const n = parseFloat(v); if (!isNaN(n)) val = styleIsDate[s] ? fromOADate(n) : n; }
          if (typeof val === 'string' && val === '') val = null;
          if (val !== null) cells[col] = val;
        }
        if (Object.keys(cells).length) rows[r] = cells;
      }
      sheets[sh.getAttribute('name')] = rows;
    }
    return sheets;
  }
  /** Bảng theo quy ước: dòng 1 tên cột, dòng 2 mã trường, dữ liệu từ dòng 3. */
  function sheetTable(rows, codeRow = 2, firstRow = 3) {
    const codes = {}, labels = {};
    const cr = rows[codeRow] || {};
    for (const [c, v] of Object.entries(cr)) { const s = plain(v); if (/^[A-Za-z][A-Za-z0-9_]*$/.test(s)) { codes[c] = s; labels[s] = plain((rows[codeRow - 1] || {})[c]) || s; } }
    const data = [];
    for (const r of Object.keys(rows).map(Number).sort((a, b) => a - b)) {
      if (r < firstRow) continue;
      const o = { _row: r }; let any = false;
      for (const [c, code] of Object.entries(codes)) { const v = rows[r][c]; if (!isEmpty(v)) { o[code] = typeof v === 'string' ? v.trim() : v; any = true; } }
      if (any) data.push(o);
    }
    return { codes: Object.values(codes), labels, data };
  }

  /* ---------------------------- Điền mẫu Word ---------------------------- */
  function ownTexts(p) {
    return all(p, NS_W, 't').filter(t => { let n = t.parentNode; while (n && !(n.namespaceURI === NS_W && n.localName === 'p')) n = n.parentNode; return n === p; });
  }
  function replaceSpan(texts, start, len, repl) {
    let pos = 0, first = true; const end = start + len;
    for (const t of texts) {
      const s = t.textContent; const a = pos, b = pos + s.length; pos = b;
      if (b <= start) continue;
      if (a >= end) break;
      const ls = Math.max(start, a) - a, le = Math.min(end, b) - a;
      t.textContent = first ? s.slice(0, ls) + repl + s.slice(le) : s.slice(0, ls) + s.slice(le);
      t.setAttributeNS(NS_XML, 'xml:space', 'preserve'); first = false;
    }
  }
  // Ký tự \t → tab, \n → xuống dòng trong Word
  function splitSpecial(t) {
    const s = t.textContent; if (!/[\t\n]/.test(s)) return;
    const doc = t.ownerDocument, parts = s.split(/(\t|\n)/); let last = t;
    t.textContent = parts[0];
    for (let i = 1; i < parts.length; i++) {
      const piece = parts[i]; let node;
      if (piece === '\t') node = doc.createElementNS(NS_W, 'w:tab');
      else if (piece === '\n') node = doc.createElementNS(NS_W, 'w:br');
      else { if (piece === '') continue; node = doc.createElementNS(NS_W, 'w:t'); node.textContent = piece; node.setAttributeNS(NS_XML, 'xml:space', 'preserve'); }
      last.parentNode.insertBefore(node, last.nextSibling); last = node;
    }
  }
  function processPart(doc, lookup, opt, missing) {
    let changed = false; const remove = [];
    for (const p of all(doc, NS_W, 'p')) {
      const texts = ownTexts(p); if (!texts.length) continue;
      const full = texts.map(t => t.textContent).join('');
      if (full.indexOf('{{') < 0) continue;
      const ms = [...full.matchAll(TOKEN)]; if (!ms.length) continue;
      changed = true; let drop = false; const pm = [];
      for (let i = ms.length - 1; i >= 0; i--) {
        const m = ms[i]; const [key, spec] = splitToken(m[1]); let rep;
        if (key.startsWith('?')) { if (isEmpty(lookup(key.slice(1)))) drop = true; rep = ''; }
        else {
          const v = lookup(key);
          if (isEmpty(v)) { if (opt.optional.has(key)) rep = ''; else { pm.push(key); rep = opt.missingText; } }
          else rep = format(v, spec);
        }
        replaceSpan(texts, m.index, m[0].length, rep);
      }
      if (drop) { remove.push(p); continue; }
      pm.forEach(k => missing.add(k));
      texts.forEach(splitSpecial);
    }
    for (const p of remove) {
      const par = p.parentNode;
      if (par.namespaceURI === NS_W && par.localName === 'tc' && kids(par, NS_W, 'p').length === 1)
        Array.from(p.childNodes).forEach(n => { if (!(n.nodeType === 1 && n.localName === 'pPr')) p.removeChild(n); });
      else par.removeChild(p);
    }
    return changed;
  }
  const PART = /^word\/(document|header\d*|footer\d*|footnotes|endnotes)\.xml$/i;
  /** Điền mẫu. Trả về { blob, missing: [mã trường còn trống] } */
  async function renderDocx(tplBytes, lookup, opt = {}) {
    opt = { missingText: '…………', optional: new Set(), ...opt };
    const zip = await JSZip.loadAsync(tplBytes); const missing = new Set();
    for (const name of Object.keys(zip.files)) {
      if (!PART.test(name)) continue;
      const doc = parseXml(await zip.file(name).async('string'));
      if (processPart(doc, lookup, opt, missing)) {
        const xml = new XMLSerializer().serializeToString(doc).replace(/^\s*<\?xml[^>]*\?>\s*/, '');
        zip.file(name, XML_DECL + xml);
      }
    }
    const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
    return { blob, missing: [...missing] };
  }
  /** Liệt kê trường {{...}} trong mẫu (để kiểm tra mẫu khớp dữ liệu). */
  async function templateFields(tplBytes) {
    const zip = await JSZip.loadAsync(tplBytes); const keys = new Set();
    for (const name of Object.keys(zip.files)) {
      if (!PART.test(name)) continue;
      const doc = parseXml(await zip.file(name).async('string'));
      for (const p of all(doc, NS_W, 'p')) {
        const s = ownTexts(p).map(t => t.textContent).join('');
        for (const m of s.matchAll(TOKEN)) keys.add(splitToken(m[1])[0].replace(/^\?/, ''));
      }
    }
    return [...keys];
  }

  global.HDEngine = { readXlsx, sheetTable, renderDocx, templateFields, toDate, mkDate, fmtDate, isoOf, plain, format, isEmpty };
})(window);
