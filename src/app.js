/* =========================================================================
   app.js – giao diện "Tạo hợp đồng và phụ lục theo mẫu".
   Mọi xử lý diễn ra trên trình duyệt; không gửi dữ liệu, không lưu lại.
   ========================================================================= */
(function () {
  'use strict';
  const E = window.HDEngine, CFG = window.CAU_HINH, ASSETS = window.ASSETS;
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();
  const NHOM = { chai: 'Chai', vay: 'Vảy' };
  const MISS = CFG.chu_khi_thieu || '…………';

  /* ---------------- Tài nguyên nhúng sẵn ---------------- */
  const bytesOf = name => { const b64 = ASSETS[name]; if (!b64) throw new Error('Thiếu file mẫu ' + name + ' trong app'); const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
  function saveBlob(blob, name) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 8000);
  }
  const safeName = s => String(s).replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 150);

  /* ---------------- Ngày hôm nay ---------------- */
  const now = new Date();
  const TODAY = E.mkDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
  const isoToDate = iso => { if (!iso) return null; const [y, m, d] = iso.split('-').map(Number); return E.mkDate(y, m, d); };
  const dmy = d => d ? E.fmtDate(d, 'dd/MM/yyyy') : '';
  function endOfYearIso(iso) {
    const y = (iso || E.isoOf(TODAY)).slice(0, 4);
    const [dd, mm] = (CFG.mac_dinh.hieu_luc_den_ngay_thang || '31/12').split('/');
    return `${y}-${mm}-${dd}`;
  }

  /* ---------------- Trường bắt buộc của NCC ---------------- */
  const NEED_COMMON = ['THOI_HAN_TT', 'DIEN_THOAI_B', 'MST_B', 'SO_TK_B', 'NGAN_HANG_B'];
  const NEED_DN = ['TEN_DN_B', 'SO_DKDN_B', 'NOI_CAP_DKDN_B', 'NGAY_DK_LAN_DAU_B', 'DIA_CHI_DN_B', 'DANH_XUNG_DD_B', 'DAI_DIEN_B', 'CHUC_VU_DD_B'];
  const NEED_HKD = ['HO_TEN_B', 'CCCD_B', 'NOI_CAP_CCCD_B', 'NGAY_CAP_CCCD_B', 'DC_THUONG_TRU_B', 'DC_LIEN_LAC_B', 'TEN_HKD_B', 'SO_GCN_HKD_B', 'NOI_CAP_HKD_B', 'NGAY_DK_LAN_DAU_HKD_B', 'DIA_CHI_HKD_B'];
  const COMPUTED_LABEL = { SO_HD: 'Số hợp đồng', NGAY_KY: 'Ngày ký', HIEU_LUC_DEN: 'Hiệu lực đến', TAM_UNG: 'Tạm ứng %', THOI_HAN_TT: 'Thời hạn thanh toán', SO_PL: 'Số phụ lục', TEN_HANG: 'Tên hàng', NGUOI_KY_B: 'Người ký Bên B', TEN_CTY_THUONG: 'Tên công ty Bên A', DIA_CHI_KHO: 'Bên A – Địa chỉ kho nhận hàng', HOTLINE: 'Bên A – Đường dây nóng', EMAIL_HOTLINE: 'Bên A – Email báo cáo' };
  const OPTIONAL = new Set(['TD_A', 'TD_B', 'TD_HKD', 'FAX_TXT']);

  /* ---------------- Trạng thái ---------------- */
  const S = {
    fileName: '', data: null, loadErr: '', busy: false,
    cty: null, signer: null, row: null, nq: '',
    loai: null, pls: [], plNo: {}, tenHang: '', tenHangEdited: false, so: '', ngay: E.isoOf(TODAY), hieuLuc: endOfYearIso(E.isoOf(TODAY)),
    tamung: CFG.mac_dinh.tam_ung_phan_tram, hanTT: '', hanTTEdited: false, plOk: false,
    docs: { hd: true }, tried: false, result: null
  };

  /* ---------------- Đọc file Excel ---------------- */
  function cleanLabel(s) { return String(s || '').replace(/^\[(DN|HKD)\]\s*/, '').replace(/\s*\*$/, '').trim(); }
  async function loadExcel(file) {
    S.loadErr = ''; S.busy = true; render();
    try {
      const sheets = await E.readXlsx(await file.arrayBuffer());
      const need = ['CongTy', 'NguoiKy', 'NCC'].filter(n => !sheets[n]);
      if (need.length) throw new Error(`File thiếu sheet: ${need.join(', ')}. Hãy dùng đúng file Excel mẫu.`);
      const tC = E.sheetTable(sheets.CongTy), tK = E.sheetTable(sheets.NguoiKy), tN = E.sheetTable(sheets.NCC);
      const labels = {};
      for (const [k, v] of Object.entries(tN.labels)) labels[k] = cleanLabel(v);
      for (const [k, v] of Object.entries(tC.labels)) if (!labels[k]) labels[k] = 'Bên A – ' + cleanLabel(v);
      for (const [k, v] of Object.entries(tK.labels)) if (!labels[k]) labels[k] = 'Người ký – ' + cleanLabel(v);
      const cty = tC.data.filter(r => r.MA_CTY).map(r => ({ ...r, id: E.plain(r.MA_CTY) }));
      const signers = tK.data.filter(r => r.MA_NGUOI_KY).map(r => ({ ...r, id: E.plain(r.MA_NGUOI_KY), cty: E.plain(r.MA_CTY), loai: norm(r.LOAI_KY).includes('phap luat') ? 'pl' : 'uq' }));
      const ncc = tN.data.filter(r => r.MA_NCC).map(r => {
        const loai = norm(r.LOAI_NCC).startsWith('doanh') ? 'DN' : (norm(r.LOAI_NCC).includes('ho kinh doanh') || norm(r.LOAI_NCC) === 'hkd') ? 'HKD' : '';
        const nhomN = norm(r.NHOM_HANG); const nhom = nhomN.startsWith('chai') ? 'chai' : nhomN.startsWith('vay') ? 'vay' : '';
        const mhNames = E.plain(r.MAT_HANG).split(/[,;\n]+/).map(x => x.trim()).filter(Boolean);
        const mhs = [], mhBad = [];
        mhNames.forEach(n => { const k = CFG.mat_hang.findIndex(m => norm(m.ten) === norm(n)); if (k >= 0) { if (!mhs.includes(k)) mhs.push(k); } else mhBad.push(n); });
        const ten = loai === 'DN' ? E.plain(r.TEN_DN_B) : (E.plain(r.TEN_HKD_B) || E.plain(r.HO_TEN_B));
        return { ...r, _loai: loai, _nhom: nhom, _mhs: mhs, _mhBad: mhBad, _ten: ten || E.plain(r.MA_NCC) };
      });
      if (!cty.length) throw new Error('Sheet CongTy chưa có công ty nào (dữ liệu từ dòng 3).');
      S.data = { cty, signers, ncc, labels };
      S.fileName = file.name; S.row = null; S.result = null; S.nq = '';
      if (!cty.some(c => c.id === S.cty)) S.cty = cty[0].id;
      pickDefaultSigner();
    } catch (e) {
      S.loadErr = /NotReadable|could not be read/i.test(e.message || '') ? 'Không đọc được file – nếu file đang mở trong Excel, hãy lưu lại rồi chọn lại.' : (e.message || 'Không đọc được file.');
    } finally { S.busy = false; render(); }
  }

  /* ---------------- Người ký ---------------- */
  function signerState(s) {
    if (!s) return { ok: false, text: 'Chưa chọn người ký' };
    if (!E.plain(s.HO_TEN) || !E.plain(s.CHUC_VU)) return { ok: false, text: 'Thiếu họ tên hoặc chức vụ người ký (sheet NguoiKy)' };
    if (s.loai === 'pl') return { ok: true, text: 'Đại diện theo pháp luật – không in dòng ủy quyền' };
    const ngay = E.toDate(s.NGAY_UY_QUYEN), den = E.toDate(s.UQ_HIEU_LUC_DEN);
    if (!E.plain(s.SO_UY_QUYEN) || !ngay) return { ok: false, text: 'Thiếu số hoặc ngày giấy ủy quyền (sheet NguoiKy)' };
    if (den && den < TODAY) return { ok: false, text: `Giấy ủy quyền ${E.plain(s.SO_UY_QUYEN)} đã hết hạn ngày ${dmy(den)}` };
    return { ok: true, text: `Theo giấy ủy quyền số ${E.plain(s.SO_UY_QUYEN)} ký ngày ${dmy(ngay)}${den ? ` (hiệu lực đến ${dmy(den)})` : ''}${E.plain(s.PHAM_VI_UQ) ? ` · Phạm vi: ${E.plain(s.PHAM_VI_UQ)}` : ''}` };
  }
  const signersOf = ctyId => S.data ? S.data.signers.filter(s => s.cty === ctyId) : [];
  function pickDefaultSigner() { const ok = signersOf(S.cty).filter(s => signerState(s).ok); S.signer = ok[0]?.id || null; }

  /* ---------------- NCC ---------------- */
  function missingOf(r) {
    const keys = [...NEED_COMMON, ...(r._loai === 'DN' ? NEED_DN : r._loai === 'HKD' ? NEED_HKD : [])];
    const miss = keys.filter(k => k === 'THOI_HAN_TT' ? !(parseInt(E.plain(r[k]), 10) > 0) : E.isEmpty(r[k])).map(k => S.data.labels[k] || k);
    if (!r._loai) miss.unshift('Loại NCC');
    return miss;
  }
  const subOf = r => r._loai === 'DN' ? `Đại diện: ${E.plain(r.DAI_DIEN_B) || '—'}` : r._loai === 'HKD' ? `Chủ hộ: ${E.plain(r.HO_TEN_B) || '—'}` : 'Chưa chọn loại NCC';
  const shortName = r => r._ten.replace(/^(công ty|cty)\s+(tnhh|cổ phần|cp)(\s+(mtv|một thành viên))?\s*/i, '').replace(/^hộ kinh doanh\s*/i, '').trim() || r._ten;
  function dkText(so, ngay, lan, ngayTd) {
    if (!so) return '';
    return `${so}${ngay ? `, ĐK lần đầu ${dmy(E.toDate(ngay))}` : ''}${lan ? `, thay đổi lần ${lan}${ngayTd ? ' ngày ' + dmy(E.toDate(ngayTd)) : ''}` : ''}`;
  }

  /* ---------------- Văn bản cần tạo ---------------- */
  const LOAI_TEN = { DN: 'Doanh nghiệp', HKD: 'Hộ kinh doanh' };
  const curRec = () => S.data && S.row !== null ? S.data.ncc[S.row] : null;
  const hdOf = () => { const r = curRec(); return S.loai && r && r._loai ? CFG.hop_dong[S.loai][r._loai] : null; };
  const plsOfGroup = loai => CFG.mat_hang.map((x, i) => ({ x, i })).filter(({ x }) => x.nhom === loai);
  const plNo = i => (S.plNo[i] ?? CFG.mat_hang[i].so_pl).trim();
  const selPls = () => S.pls.filter(i => CFG.mat_hang[i].nhom === S.loai).sort((a, b) => (plNo(a) || '99').localeCompare(plNo(b) || '99', 'vi', { numeric: true }) || a - b);
  const tamUngOn = () => !!(hdOf() && hdOf().tam_ung);
  function autoTenHang() {
    const r = curRec(), h = hdOf();
    if (r && E.plain(r.TEN_HANG)) return E.plain(r.TEN_HANG);
    if (S.loai === 'chai') return h ? h.ten_hang || '' : '';
    const groups = [];
    selPls().forEach(i => { const t = CFG.mat_hang[i].ten_hang; if (!t) return; let g = groups.find(x => x.k === t[0]); if (!g) groups.push(g = { k: t[0], v: [] }); if (!g.v.includes(t[1])) g.v.push(t[1]); });
    return groups.map(g => `${g.k} ${g.v.join(', ')}`).join('; ');
  }
  function syncTenHang() { if (!S.tenHangEdited) S.tenHang = autoTenHang(); }
  /* Thời hạn thanh toán (ngày): theo từng NCC (cột THOI_HAN_TT), không có mặc định – trống thì nhập trên app */
  function autoHanTT() {
    const r = curRec(), x = r ? parseInt(E.plain(r.THOI_HAN_TT), 10) : NaN;
    return x > 0 ? String(x) : '';
  }
  function syncHanTT() { if (!S.hanTTEdited) S.hanTT = autoHanTT(); }
  const hanTTOk = () => /^\d{1,3}$/.test(S.hanTT) && +S.hanTT > 0;
  const pad2 = v => String(v).padStart(2, '0');
  function plProblem() {
    const sel = selPls(); if (!sel.length) return '';
    if (sel.some(i => !plNo(i))) return 'Nhập số cho từng phụ lục.';
    const nos = sel.map(plNo); if (new Set(nos).size !== nos.length) return 'Hai phụ lục đang trùng số – sửa lại số phụ lục.';
    return '';
  }
  function docsFor() {
    const out = [];
    const h = hdOf(); if (S.docs.hd && h) out.push({ title: h.ten.replace(/^HĐNT/, 'Hợp đồng nguyên tắc'), file: h.file, soPL: '' });
    selPls().forEach(i => { const m = CFG.mat_hang[i]; out.push({ title: `Phụ lục ${plNo(i)} – ${m.phu_luc.ten}`, file: m.phu_luc.file, soPL: plNo(i) }); });
    return out;
  }

  /* ---------------- Dữ liệu điền vào mẫu ---------------- */
  function titleCaseCompany(s) {
    const KEEP = new Set(['TNHH', 'CP', 'MTV', 'TM', 'DV', 'XNK', 'SX', 'KCN']);
    return String(s || '').toLocaleLowerCase('vi-VN').split(/(\s+)/).map(w => {
      const u = w.toLocaleUpperCase('vi-VN'); if (KEEP.has(u)) return u;
      return w ? w[0].toLocaleUpperCase('vi-VN') + w.slice(1) : w;
    }).join('');
  }
  function tdText(lan, ngay) { const l = E.plain(lan), d = E.toDate(ngay); return l && d ? `, đăng ký thay đổi lần thứ ${l} ngày ${dmy(d)}` : ''; }
  function buildValues(rec, soPL) {
    const c = S.data.cty.find(x => x.id === S.cty) || {};
    const s = S.data.signers.find(x => x.id === S.signer) || {};
    const v = {};
    for (const [k, val] of Object.entries(c)) if (!k.startsWith('_')) v[k] = val;
    Object.assign(v, { DANH_XUNG: s.DANH_XUNG, HO_TEN: s.HO_TEN, CHUC_VU: s.CHUC_VU,
      SO_UY_QUYEN: s.loai === 'uq' ? s.SO_UY_QUYEN : '', NGAY_UY_QUYEN: s.loai === 'uq' ? s.NGAY_UY_QUYEN : '' });
    for (const [k, val] of Object.entries(rec)) if (!k.startsWith('_')) v[k] = val;
    Object.assign(v, {
      SO_HD: S.so.trim(), NGAY_KY: isoToDate(S.ngay), HIEU_LUC_DEN: isoToDate(S.hieuLuc), TAM_UNG: String(S.tamung), THOI_HAN_TT: hanTTOk() ? pad2(+S.hanTT) : '', SO_PL: soPL || '',
      TEN_HANG: S.tenHang.trim(),
      TD_A: tdText(c.LAN_THAY_DOI, c.NGAY_THAY_DOI), TD_B: tdText(rec.LAN_THAY_DOI_B, rec.NGAY_THAY_DOI_B), TD_HKD: tdText(rec.LAN_THAY_DOI_HKD_B, rec.NGAY_THAY_DOI_HKD_B),
      FAX_TXT: E.plain(c.FAX) ? `\tFax: ${E.plain(c.FAX)}` : '',
      IS_DN: rec._loai === 'DN' ? 'x' : '', IS_HKD: rec._loai === 'HKD' ? 'x' : '',
      NGUOI_KY_B: rec._loai === 'DN' ? rec.DAI_DIEN_B : rec.HO_TEN_B,
      TEN_CTY_THUONG: titleCaseCompany(c.TEN_CTY),
      LOGO_DTR: E.plain(c.TEN_CTY).toLocaleUpperCase('vi-VN').includes((CFG.logo_khi_ten_ben_a_chua || 'DUY TÂN').toLocaleUpperCase('vi-VN')) ? 'x' : ''
    });
    return v;
  }
  const labelOf = k => COMPUTED_LABEL[k] || S.data.labels[k] || k;

  /* ---------------- Tạo hồ sơ ---------------- */
  async function create() {
    const rec = S.data.ncc[S.row]; const docs = docsFor();
    S.busy = true; render();
    try {
      const out = [], miss = new Set();
      for (const d of docs) {
        const v = buildValues(rec, d.soPL); const lookup = k => v[k];
        const r = await E.renderDocx(bytesOf(d.file), lookup, { missingText: MISS, optional: OPTIONAL });
        r.missing.forEach(k => miss.add(k));
        out.push({ name: safeName(`${d.title} – ${shortName(rec)}`) + '.docx', blob: r.blob });
      }
      const go = async () => {
        let blob, name;
        if (out.length === 1) { blob = out[0].blob; name = out[0].name; }
        else {
          const z = new JSZip(); out.forEach(f => z.file(f.name, f.blob));
          blob = await z.generateAsync({ type: 'blob', compression: 'DEFLATE' });
          name = safeName(`${E.plain(rec.MA_NCC)}_${S.so.trim().replace(/[\/\\]/g, '-')}`) + '.zip';
        }
        saveBlob(blob, name);
        S.result = { name, blob, files: out.map(f => f.name), miss: [...miss].map(labelOf) };
        render();
      };
      if (miss.size) askConfirm('Còn trống thông tin', `Các trường sau chưa có dữ liệu và sẽ để “${MISS}” trong văn bản: ${[...miss].map(labelOf).join(', ')}. Vẫn tải về?`, go);
      else await go();
    } catch (e) { alertBox('Không tạo được văn bản', e.message || String(e)); }
    finally { S.busy = false; render(); }
  }

  /* ---------------- Hộp thoại ---------------- */
  function modal(html) {
    const bg = document.createElement('div'); bg.className = 'modal-bg';
    bg.innerHTML = `<div class="modal" role="dialog" aria-modal="true">${html}</div>`; document.body.appendChild(bg);
    bg.onclick = e => { if (e.target === bg) bg.remove(); };
    bg.querySelectorAll('[data-close]').forEach(b => b.onclick = () => bg.remove());
    const f = bg.querySelector('.btn-ok'); if (f) f.focus();
    return bg;
  }
  function askConfirm(title, msg, ok) {
    const bg = modal(`<div class="modal-h"><b>${esc(title)}</b></div><div class="modal-b"><div>${esc(msg)}</div></div>
      <div class="modal-f"><span></span><div class="toolbar"><button class="btn-small" data-close>Hủy</button><button class="btn-ok" id="cfOk">Vẫn tải về</button></div></div>`);
    bg.querySelector('#cfOk').onclick = () => { bg.remove(); ok(); };
  }
  function alertBox(title, msg) { modal(`<div class="modal-h"><b>${esc(title)}</b></div><div class="modal-b"><div>${esc(msg)}</div></div><div class="modal-f"><span></span><button class="btn-ok" data-close>Đã hiểu</button></div>`); }

  /* ---------------- Biểu tượng ---------------- */
  const I = (d, s = 16) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const P = {
    doc: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6"/><path d="M9 17h4"/>',
    file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    check: '<path d="M5 12l5 5L20 7"/>', user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    dl: '<path d="M12 4v12"/><path d="M7 11l5 5 5-5"/><path d="M4 20h16"/>',
    book: '<path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5z"/><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3"/><path d="M9 7h6"/>'
  };

  /* ---------------- Vẽ giao diện ---------------- */
  function render() {
    const D = S.data, rec = D && S.row !== null ? D.ncc[S.row] : null;
    const ctys = D ? D.cty : [], sg = signersOf(S.cty);
    const cur = D ? D.signers.find(s => s.id === S.signer) : null, st = cur ? signerState(cur) : null;
    const h = hdOf(), sel = D ? selPls() : [], plErr = plProblem();
    const docs = D ? docsFor() : [];
    const needPL = sel.length > 0, needTen = !!(S.docs.hd && h), tu = tamUngOn();
    const ready = rec && cur && st.ok && S.loai && docs.length && S.so.trim() && S.ngay && S.hieuLuc && (!needTen || S.tenHang.trim()) && (!S.docs.hd || !h || hanTTOk()) && (!needPL || (!plErr && S.plOk)) && !S.result && !S.busy;
    const badSg = sg.filter(s => !signerState(s).ok).length;
    const sgNote = D ? (cur ? st.text : (sg.length ? 'Chọn người ký' : 'Công ty này chưa có người ký trong sheet NguoiKy')) + (badSg ? ` · ${badSg} người ký không hợp lệ (xem sheet NguoiKy)` : '') : '';

    // ----- khung bên phải
    let panel;
    if (S.result) {
      const r = S.result;
      panel = `<div class="done-h"><span class="ck">${I(P.check, 16)}</span>Đã tạo ${r.files.length} văn bản</div>
        <div class="meta">Đã tải về: ${esc(r.name)} – kiểm tra thư mục Downloads</div>
        <div class="files">${r.files.map(f => `<div><span class="fi">${I(P.file, 18)}</span><span>${esc(f)}</span></div>`).join('')}</div>
        ${r.miss.length ? `<div class="alert warn"><b>Còn ${r.miss.length} trường để trống “${esc(MISS)}”</b>${esc(r.miss.join(', '))}</div>` : ''}
        <div class="alert ok">File chỉ có trên máy bạn – app không lưu lại dữ liệu hay văn bản.</div>
        <div class="row2"><button class="btn-out" id="again">Tải lại</button><button class="btn-sec" id="another">Tạo hồ sơ khác</button></div>`;
    } else if (!rec) {
      panel = `<div class="empty"><span style="color:var(--gray-icon)">${I(P.user, 40)}</span><div>${D ? 'Chọn một nhà cung cấp để xem thông tin sẽ được điền vào hợp đồng' : 'Chọn file Excel dữ liệu ở bước 1 để bắt đầu'}</div></div>`;
    } else {
      const c = D.cty.find(x => x.id === S.cty) || {};
      const miss = missingOf(rec).filter(x => !(hanTTOk() && x === (S.data.labels.THOI_HAN_TT || 'THOI_HAN_TT'))), w = [];
      if (!rec._nhom) w.push(`<div class="alert warn"><b>Chưa có nhóm hàng</b>Cột Nhóm hàng của NCC này đang trống hoặc sai – hãy chọn loại hợp đồng ở bước 4.</div>`);
      if (!rec._loai) w.push(`<div class="alert err"><b>Chưa rõ loại NCC</b>Cột Loại NCC phải là Doanh nghiệp hoặc Hộ kinh doanh – app dựa vào đó để chọn mẫu hợp đồng.</div>`);
      if (rec._mhBad.length) w.push(`<div class="alert warn"><b>Mặt hàng không có trong danh mục</b>“${esc(rec._mhBad.join(', '))}” – tick phụ lục cần tạo ở bước 4. Danh mục: ${esc(CFG.mat_hang.map(x => x.ten).join(', '))}.</div>`);
      if (miss.length) w.push(`<div class="alert warn"><b>NCC còn thiếu ${miss.length} trường</b>${esc(miss.join(', '))}. Chỗ thiếu sẽ để “${esc(MISS)}”.</div>`);
      if (S.loai && rec._nhom && rec._nhom !== S.loai) w.push(`<div class="alert warn"><b>Khác nhóm hàng trong Excel</b>NCC này ghi nhóm “${NHOM[rec._nhom]}”, bạn đang tạo hợp đồng mua ${NHOM[S.loai].toLowerCase()}.</div>`);
      if (st && !st.ok) w.push(`<div class="alert err"><b>Người ký chưa hợp lệ</b>${esc(st.text)}</div>`);
      const rows = [
        ['Số hợp đồng', S.so.trim()], ['Ngày ký', dmy(isoToDate(S.ngay))],
        ['Hiệu lực đến', dmy(isoToDate(S.hieuLuc))],
        ...(S.docs.hd && h ? [['Thời hạn thanh toán', hanTTOk() ? `${pad2(+S.hanTT)} ngày kể từ khi nhận đủ hồ sơ hợp lệ` : '']] : []),
        ...(tu ? [['Tạm ứng', `Tối đa ${S.tamung}% giá trị đơn hàng tháng`]] : []),
        ['Mẫu hợp đồng', h ? h.ten : '', 1], ['Tên hàng (Điều 1)', S.tenHang.trim(), 1],
        ['Phụ lục', sel.map(i => `PL ${plNo(i)} – ${CFG.mat_hang[i].ten}`).join(' · '), 1],
        ['Bên A', E.plain(c.TEN_CTY), 1], ['Người ký Bên A', cur ? `${E.plain(cur.DANH_XUNG)} ${E.plain(cur.HO_TEN)} – ${E.plain(cur.CHUC_VU)}` : '', 1],
        ['Ủy quyền', cur ? (cur.loai === 'pl' ? 'Đại diện theo pháp luật' : `${E.plain(cur.SO_UY_QUYEN)} ngày ${dmy(E.toDate(cur.NGAY_UY_QUYEN))}`) : '', 1],
        ['Bên B', rec._ten, 1], ['Loại Bên B', rec._loai === 'DN' ? 'Doanh nghiệp' : rec._loai === 'HKD' ? 'Hộ kinh doanh' : ''],
        ['Mã số thuế', E.plain(rec.MST_B)],
        ['GCN đăng ký', rec._loai === 'DN' ? dkText(E.plain(rec.SO_DKDN_B), rec.NGAY_DK_LAN_DAU_B, E.plain(rec.LAN_THAY_DOI_B), rec.NGAY_THAY_DOI_B) : dkText(E.plain(rec.SO_GCN_HKD_B), rec.NGAY_DK_LAN_DAU_HKD_B, E.plain(rec.LAN_THAY_DOI_HKD_B), rec.NGAY_THAY_DOI_HKD_B), 1],
        ...(rec._loai === 'DN' ? [['Người đại diện', `${E.plain(rec.DAI_DIEN_B)}${E.plain(rec.CHUC_VU_DD_B) ? ' – ' + E.plain(rec.CHUC_VU_DD_B) : ''}`, 1]] : [['Chủ hộ', E.plain(rec.HO_TEN_B)], ['Số CCCD', E.plain(rec.CCCD_B)]]),
        ['Tài khoản', E.plain(rec.SO_TK_B) ? `${E.plain(rec.SO_TK_B)} – ${E.plain(rec.NGAN_HANG_B)}` : '', 1]
      ];
      panel = `${w.join('')}<div class="cap">Thông tin sẽ điền</div>
        <div class="kv2">${rows.map(([k, v, wide]) => `<div class="${wide ? 'wide' : ''}"><span class="k">${esc(k)}</span><span class="v">${v ? esc(v) : '<span class="sub-t">(trống)</span>'}</span></div>`).join('')}</div>`;
    }

    // ----- danh sách NCC
    const kw = norm(S.nq);
    const list = D ? D.ncc.map((r, i) => ({ r, i })).filter(({ r }) => !kw || norm([r.MA_NCC, r._ten, r.MST_B, r.HO_TEN_B, r.DAI_DIEN_B, r.CCCD_B, r.MAT_HANG].map(E.plain).join(' ')).includes(kw)) : [];
    const listHtml = !D ? `<div class="placeholder">${S.loadErr ? `<div class="alert err">${esc(S.loadErr)}</div>` : 'Chưa có dữ liệu – hãy chọn file Excel ở bước 1'}</div>`
      : !D.ncc.length ? `<div class="placeholder">Sheet NCC chưa có dòng dữ liệu nào (dữ liệu bắt đầu từ dòng 3)</div>`
      : `<div class="list"><table><colgroup><col class="c-r"><col><col class="c-m"><col class="c-t"><col class="c-d"></colgroup>
          <thead><tr><th></th><th>Nhà cung cấp</th><th>Mặt hàng</th><th>MST</th><th>Dữ liệu</th></tr></thead><tbody>
          ${list.map(({ r, i }) => { const n = missingOf(r).length; return `<tr data-i="${i}" class="click ${S.row === i ? 'sel' : ''}" tabindex="0">
            <td class="radio"><span class="rdo"></span></td>
            <td title="${esc(r._ten)}"><div class="main-t">${esc(r._ten)}</div><div class="sub-t">${esc(E.plain(r.MA_NCC))} ${r._loai ? `<span class="tag ${r._loai === 'DN' ? 'dn' : 'hkd'}">${r._loai === 'DN' ? 'Doanh nghiệp' : 'Hộ KD'}</span>` : ''} · ${esc(subOf(r))}</div></td>
            <td class="ell" title="${esc(E.plain(r.MAT_HANG))}">${esc(E.plain(r.MAT_HANG)) || '—'}</td><td>${esc(E.plain(r.MST_B))}</td>
            <td>${n ? `<span class="st bad">Thiếu ${n}</span>` : '<span class="st ok">Đủ</span>'}</td></tr>`; }).join('') || '<tr><td colspan="5" class="meta" style="text-align:center;padding:24px">Không tìm thấy nhà cung cấp phù hợp</td></tr>'}
          </tbody></table></div>`;

    const dis = rec ? '' : 'disabled';
    $('#root').innerHTML = `<div class="shell solo"><div class="content">
      <header class="hdr"><div class="brand"><div class="icon">${I(P.doc, 20)}</div><div><b>${esc(CFG.ten_app)}</b><small>${esc(CFG.cong_ty)} · v${esc(CFG.phien_ban)}</small></div></div>
        <div class="hdr-r"><div class="badge">${I(P.lock, 15)}<span>Xử lý ngay trên máy bạn · không gửi dữ liệu lên máy chủ</span></div>
        <button class="btn-small gd-open" id="guideBtn" onclick="openGuide()" title="Hướng dẫn sử dụng từng bước, kèm hình">${I(P.book, 15)}<span>Hướng dẫn</span></button></div></header>
      <div class="main fit">
        <div class="col">
          <section class="card"><div class="ab">
            <div class="field"><div class="head"><div class="t"><span class="num">1</span>File dữ liệu (Excel)</div></div>
              <div class="filebox"><div class="path ${S.fileName ? 'has' : ''}">${I(P.folder, 18)}<span>${esc(S.fileName || 'Chưa chọn file')}</span></div><button class="btn-out" id="pick" ${S.busy ? 'disabled' : ''}>${S.busy && !D ? 'Đang đọc…' : 'Chọn file…'}</button></div>
              <div class="note one ${S.loadErr ? 'bad' : ''}">${S.loadErr ? esc(S.loadErr) : D ? `Đọc được: ${D.cty.length} công ty · ${D.signers.length} người ký · ${D.ncc.length} nhà cung cấp` : `Chưa có file? <a href="#" id="dlx">Tải file Excel mẫu</a> · <a href="#" onclick="openGuide('chuan-bi-excel'); return false;">Xem hướng dẫn</a>`}</div></div>
            <div class="field"><div class="head"><div class="t"><span class="num">2</span>Bên mua và người ký</div></div>
              <div class="row-f">
                <select class="selx" id="selCty" aria-label="Công ty (Bên A)" ${D ? '' : 'disabled'}>${ctys.map(c => `<option value="${esc(c.id)}" ${c.id === S.cty ? 'selected' : ''}>${esc(E.plain(c.KY_HIEU) || c.id)} – ${esc(E.plain(c.TEN_CTY))}</option>`).join('')}</select>
                <select class="selx" id="selSg" aria-label="Người ký" ${D ? '' : 'disabled'}>${sg.length ? '' : '<option value="">(chưa có người ký)</option>'}${sg.map(s => { const t = signerState(s); return `<option value="${esc(s.id)}" ${s.id === S.signer ? 'selected' : ''} ${t.ok ? '' : 'disabled'}>${esc(E.plain(s.DANH_XUNG))} ${esc(E.plain(s.HO_TEN))} – ${esc(E.plain(s.CHUC_VU))}${t.ok ? '' : ' (không hợp lệ)'}</option>`; }).join('')}</select>
              </div>
              <div class="note one ${st && !st.ok ? 'bad' : ''}" title="${esc(sgNote)}">${esc(sgNote) || '&nbsp;'}</div></div>
          </div></section>

          <section class="card grow"><div class="head"><div class="t"><span class="num">3</span>Chọn nhà cung cấp</div>
            ${D ? `<div class="hr"><span class="meta">${kw ? `${list.length}/${D.ncc.length} khớp` : `${D.ncc.length} NCC`}</span><input class="searchbox" id="nq" type="search" placeholder="Tìm mã, tên, MST, chủ hộ…" value="${esc(S.nq)}" aria-label="Tìm nhà cung cấp"></div>` : ''}</div>
            ${listHtml}
          </section>

          <section class="card"><div class="head"><div class="t"><span class="num">4</span>Hợp đồng và phụ lục</div><label class="chk ${S.tried && needPL && !S.plOk ? 'need' : ''}" style="${needPL && rec ? '' : 'opacity:.45'}" title="Xác nhận số phụ lục khớp hệ thống QLHĐ"><input type="checkbox" id="plOk" ${S.plOk ? 'checked' : ''} ${needPL && rec ? '' : 'disabled'}>Đã kiểm tra số phụ lục</label></div>
            <div class="f4 ${tu ? 'tu' : ''}">
              <div class="field"><label>Hợp đồng mua</label><div class="seg">${['chai', 'vay'].map(l => `<button data-l="${l}" class="${S.loai === l ? 'on' : ''}" ${dis}>${NHOM[l]}</button>`).join('')}</div></div>
              <div class="field"><label for="inTen" title="Tên hàng in vào Điều 1 hợp đồng – tự điền theo mẫu và phụ lục đã chọn, sửa được">Tên hàng (Điều 1)${S.tenHangEdited ? ' <a href="#" id="tenReset" title="Lấy lại tên hàng tự động">↺</a>' : ''}</label><input class="inp sm ${S.tried && needTen && !S.tenHang.trim() ? 'need' : ''}" id="inTen" value="${esc(S.tenHang)}" ${rec && S.loai ? '' : 'disabled'}></div>
              <div class="field"><label for="inSo">Số hợp đồng</label><input class="inp sm ${S.tried && rec && !S.so.trim() ? 'need' : ''}" id="inSo" value="${esc(S.so)}" placeholder="Số HĐ từ hệ thống QLHĐ" ${dis}></div>
              <div class="field"><label for="inNgay">Ngày ký</label><input class="inp sm" type="date" id="inNgay" value="${S.ngay}" ${dis}></div>
              <div class="field"><label for="inHH" title="Hiệu lực của hợp đồng và phụ lục">Hiệu lực đến</label><input class="inp sm" type="date" id="inHH" value="${S.hieuLuc}" ${dis}></div>
              <div class="field"><label for="inTT" title="Thời hạn thanh toán: số ngày kể từ khi Bên A nhận đủ hồ sơ thanh toán hợp lệ – lấy theo cột Thời hạn thanh toán của NCC, sửa được">Thanh toán${S.hanTTEdited ? ' <a href="#" id="ttReset" title="Lấy lại thời hạn theo file Excel">↺</a>' : ''}</label><div class="sfx"><input class="inp sm ${S.tried && S.docs.hd && h && !hanTTOk() ? 'need' : ''}" type="number" min="1" max="365" step="1" id="inTT" value="${esc(S.hanTT)}" ${rec && h && S.docs.hd ? '' : 'disabled'}><span>ngày</span></div></div>
              ${tu ? `<div class="field"><label for="inTU" title="Tạm ứng tối đa (% giá trị đơn hàng tháng) – chỉ có trong mẫu HĐ mua vảy với hộ kinh doanh">Tạm ứng</label><div class="sfx"><input class="inp sm" type="number" min="0" max="100" id="inTU" value="${esc(S.tamung)}" ${dis}><span>%</span></div></div>` : ''}
            </div>
            <div class="f4b">
              <label class="doc hd"><input type="checkbox" id="dHd" ${S.docs.hd && h ? 'checked' : ''} ${h ? '' : 'disabled'}><span title="${esc(h ? h.ten : '')}">${esc(h ? h.ten : rec && !rec._loai ? 'Chưa rõ loại NCC' : 'Hợp đồng nguyên tắc')}</span></label>
              ${(S.loai ? plsOfGroup(S.loai) : plsOfGroup('chai')).map(({ x, i }) => { const on = S.pls.includes(i) && !!S.loai; return `<label class="doc pl ${on ? 'on' : ''}" title="Phụ lục – ${esc(x.phu_luc.ten)}"><input type="checkbox" data-pl="${i}" ${on ? 'checked' : ''} ${rec && S.loai ? '' : 'disabled'}><span>PL ${esc(x.ten)}</span><input class="plno ${S.tried && on && !plNo(i) ? 'need' : ''}" data-plno="${i}" value="${esc(S.plNo[i] ?? x.so_pl)}" maxlength="6" aria-label="Số phụ lục ${esc(x.ten)}" ${on && rec ? '' : 'disabled'}></label>`; }).join('')}
            </div>
          </section>
        </div>
        <div class="col right">
          <div class="panel">${panel}</div>
          <div class="save">
            ${rec && !S.result && !ready && S.loai && !S.busy ? `<div class="note warn">${!S.so.trim() ? 'Nhập số hợp đồng. ' : ''}${needTen && !S.tenHang.trim() ? 'Nhập tên hàng. ' : ''}${S.docs.hd && h && !hanTTOk() ? 'Nhập thời hạn thanh toán (số ngày). ' : ''}${needPL && plErr ? plErr + ' ' : needPL && !S.plOk ? 'Xác nhận số phụ lục. ' : ''}${!docs.length ? 'Chọn ít nhất 1 văn bản. ' : ''}${!cur || !st.ok ? 'Chọn người ký hợp lệ.' : ''}</div>` : ''}
            <button class="btn-main" id="create" ${ready ? '' : 'disabled'}>${I(P.doc, 20)}<span>${S.busy && D ? 'Đang tạo…' : `Tạo hồ sơ${docs.length ? ` (${docs.length} văn bản)` : ''}`}</span></button>
          </div>
        </div>
      </div>
      <footer><span>Công cụ chuyển đổi: đọc Excel, điền mẫu, tải văn bản về – dữ liệu NCC không rời khỏi máy bạn, không lưu lại</span><a href="#" id="dlx2">${I(P.dl, 13)} Tải file Excel mẫu</a></footer>
    </div></div>`;
    bind();
  }

  /* ---------------- Gắn sự kiện ---------------- */
  function bind() {
    const fileIn = $('#fileIn');
    $('#pick').onclick = () => fileIn.click();
    const dlx = () => { saveBlob(new Blob([bytesOf(CFG.file_excel_mau)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), CFG.file_excel_mau); return false; };
    ['#dlx', '#dlx2'].forEach(id => { const a = $(id); if (a) a.onclick = e => { e.preventDefault(); dlx(); }; });
    const nq = $('#nq'); if (nq) nq.oninput = e => { S.nq = e.target.value; const p = e.target.selectionStart; render(); const x = $('#nq'); x.focus(); try { x.setSelectionRange(p, p); } catch (_) { } };
    const sc = $('#selCty'); if (sc) sc.onchange = () => { S.cty = sc.value; pickDefaultSigner(); S.result = null; render(); };
    const ss = $('#selSg'); if (ss) ss.onchange = () => { S.signer = ss.value || null; S.result = null; render(); };
    document.querySelectorAll('tr.click[data-i]').forEach(tr => {
      const pick = () => {
        const i = +tr.dataset.i; const r = S.data.ncc[i];
        if (i !== S.row) { S.so = ''; S.plNo = {}; S.plOk = false; S.tried = false; S.docs = { hd: true }; S.tenHangEdited = false; S.hanTTEdited = false; S.tamung = CFG.mac_dinh.tam_ung_phan_tram; }
        S.row = i; S.result = null;
        S.loai = r._nhom || null;
        S.pls = r._mhs.filter(k => CFG.mat_hang[k].nhom === S.loai);
        syncTenHang(); syncHanTT(); render();
      };
      tr.onclick = pick; tr.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } };
    });
    document.querySelectorAll('.seg button[data-l]').forEach(b => b.onclick = () => {
      if (S.loai === b.dataset.l) return;
      S.loai = b.dataset.l; const r = S.data.ncc[S.row];
      S.pls = r ? r._mhs.filter(k => CFG.mat_hang[k].nhom === S.loai) : [];
      S.plOk = false; S.tenHangEdited = false; syncTenHang(); S.hanTTEdited = false; syncHanTT();
      S.result = null; render();
    });
    const tn = $('#inTen'); if (tn) { tn.oninput = () => { S.tenHang = tn.value; S.tenHangEdited = true; }; tn.onchange = () => { S.tenHang = tn.value; S.tenHangEdited = tn.value.trim() !== autoTenHang(); render(); }; }
    const tt = $('#inTT'); if (tt) tt.onchange = () => { const v = tt.value.trim().replace(/^0+(?=\d)/, ''); S.hanTT = v; S.hanTTEdited = v !== autoHanTT(); render(); };
    const ttr = $('#ttReset'); if (ttr) ttr.onclick = e => { e.preventDefault(); S.hanTTEdited = false; syncHanTT(); render(); };
    const tr = $('#tenReset'); if (tr) tr.onclick = e => { e.preventDefault(); S.tenHangEdited = false; syncTenHang(); render(); };
    document.querySelectorAll('input[data-pl]').forEach(cb => cb.onchange = () => {
      const i = +cb.dataset.pl; S.pls = cb.checked ? [...S.pls.filter(x => x !== i), i] : S.pls.filter(x => x !== i);
      S.plOk = false; syncTenHang(); render();
    });
    document.querySelectorAll('input[data-plno]').forEach(inp => { inp.onclick = e => e.stopPropagation(); inp.onchange = () => { S.plNo[+inp.dataset.plno] = inp.value.trim(); S.plOk = false; render(); }; });
    const so = $('#inSo'); if (so) { so.oninput = () => { S.so = so.value; }; so.onchange = () => { S.so = so.value; render(); }; }
    const ng = $('#inNgay'); if (ng) ng.onchange = () => { const oldY = S.ngay.slice(0, 4); S.ngay = ng.value; if (S.hieuLuc === endOfYearIso(oldY + '-01-01')) S.hieuLuc = endOfYearIso(S.ngay); render(); };
    const hh = $('#inHH'); if (hh) hh.onchange = () => { S.hieuLuc = hh.value; render(); };
    const tu = $('#inTU'); if (tu) tu.onchange = () => { S.tamung = Math.max(0, Math.min(100, +tu.value || 0)); render(); };
    const po = $('#plOk'); if (po) po.onchange = () => { S.plOk = po.checked; render(); };
    const dh = $('#dHd'); if (dh) dh.onchange = () => { S.docs.hd = dh.checked; render(); };
    const c = $('#create'); if (c) c.onclick = () => { if (!c.disabled) create(); };
    const sv = document.querySelector('.save'); if (sv) sv.onclick = e => { if (e.target.closest('#create')?.disabled && !S.tried) { S.tried = true; render(); } };
    const a = $('#another'); if (a) a.onclick = () => { S.row = null; S.result = null; S.so = ''; S.plNo = {}; S.plOk = false; S.tried = false; render(); };
    const g = $('#again'); if (g) g.onclick = () => saveBlob(S.result.blob, S.result.name);
  }

  /* ---------------- Khởi động ---------------- */
  document.addEventListener('DOMContentLoaded', () => {
    const fi = document.createElement('input'); fi.type = 'file'; fi.id = 'fileIn'; fi.accept = '.xlsx'; fi.hidden = true;
    fi.onchange = () => { const f = fi.files[0]; fi.value = ''; if (!f) return; if (!/\.xlsx$/i.test(f.name)) { S.loadErr = 'File dữ liệu phải là Excel .xlsx'; render(); return; } loadExcel(f); };
    document.body.appendChild(fi);
    if (!window.JSZip || !window.DOMParser || !window.Blob) { $('#root').innerHTML = '<div class="alert err" style="margin:40px">Trình duyệt quá cũ – hãy dùng Chrome, Edge, Firefox hoặc Safari bản mới.</div>'; return; }
    render();
  });
})();
