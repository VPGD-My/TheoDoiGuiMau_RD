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
  const NEED_COMMON = ['DIEN_THOAI_B', 'MST_B', 'SO_TK_B', 'NGAN_HANG_B'];
  const NEED_DN = ['TEN_DN_B', 'SO_DKDN_B', 'NOI_CAP_DKDN_B', 'NGAY_DK_LAN_DAU_B', 'DIA_CHI_DN_B', 'DANH_XUNG_DD_B', 'DAI_DIEN_B', 'CHUC_VU_DD_B'];
  const NEED_HKD = ['HO_TEN_B', 'CCCD_B', 'NOI_CAP_CCCD_B', 'NGAY_CAP_CCCD_B', 'DC_THUONG_TRU_B', 'DC_LIEN_LAC_B', 'TEN_HKD_B', 'SO_GCN_HKD_B', 'NOI_CAP_HKD_B', 'NGAY_DK_LAN_DAU_HKD_B', 'DIA_CHI_HKD_B'];
  const COMPUTED_LABEL = { SO_HD: 'Số hợp đồng', NGAY_KY: 'Ngày ký', HIEU_LUC_DEN: 'Hiệu lực đến', TAM_UNG: 'Tạm ứng %', SO_PL: 'Số phụ lục', TEN_HANG: 'Tên hàng', NGUOI_KY_B: 'Người ký Bên B', TEN_CTY_THUONG: 'Tên công ty Bên A' };
  const OPTIONAL = new Set(['TD_A', 'TD_B', 'TD_HKD', 'FAX_TXT']);

  /* ---------------- Trạng thái ---------------- */
  const S = {
    fileName: '', data: null, loadErr: '', busy: false,
    cty: null, signer: null, row: null, nq: '',
    loai: null, mh: null, so: '', ngay: E.isoOf(TODAY), hieuLuc: endOfYearIso(E.isoOf(TODAY)),
    tamung: CFG.mac_dinh.tam_ung_phan_tram, soPL: CFG.mac_dinh.so_phu_luc, plOk: false,
    docs: { hd: true, pl: true }, tried: false, result: null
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
        const mhIdx = CFG.mat_hang.findIndex(m => norm(m.ten) === norm(r.MAT_HANG));
        const ten = loai === 'DN' ? E.plain(r.TEN_DN_B) : (E.plain(r.TEN_HKD_B) || E.plain(r.HO_TEN_B));
        return { ...r, _loai: loai, _nhom: nhom, _mh: mhIdx, _ten: ten || E.plain(r.MA_NCC) };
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
    const miss = keys.filter(k => E.isEmpty(r[k])).map(k => S.data.labels[k] || k);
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
  const hdOf = loai => loai ? CFG.hop_dong[loai] : null;
  const mhOf = i => (i === null || i === undefined || i < 0) ? null : CFG.mat_hang[i];
  function docsFor() {
    const out = [];
    const h = hdOf(S.loai); if (S.docs.hd && h) out.push({ title: h.ten, file: h.file });
    const m = mhOf(S.mh); if (S.docs.pl && m && m.nhom === S.loai) out.push({ title: `Phụ lục ${S.soPL.trim() || '01'} – ${m.phu_luc.ten}`, file: m.phu_luc.file });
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
  function buildValues(rec) {
    const c = S.data.cty.find(x => x.id === S.cty) || {};
    const s = S.data.signers.find(x => x.id === S.signer) || {};
    const m = mhOf(S.mh);
    const v = {};
    for (const [k, val] of Object.entries(c)) if (!k.startsWith('_')) v[k] = val;
    Object.assign(v, { DANH_XUNG: s.DANH_XUNG, HO_TEN: s.HO_TEN, CHUC_VU: s.CHUC_VU,
      SO_UY_QUYEN: s.loai === 'uq' ? s.SO_UY_QUYEN : '', NGAY_UY_QUYEN: s.loai === 'uq' ? s.NGAY_UY_QUYEN : '' });
    for (const [k, val] of Object.entries(rec)) if (!k.startsWith('_')) v[k] = val;
    Object.assign(v, {
      SO_HD: S.so.trim(), NGAY_KY: isoToDate(S.ngay), HIEU_LUC_DEN: isoToDate(S.hieuLuc), TAM_UNG: String(S.tamung), SO_PL: S.soPL.trim(),
      TEN_HANG: E.plain(rec.TEN_HANG) || (m ? m.ten_hang : ''),
      TD_A: tdText(c.LAN_THAY_DOI, c.NGAY_THAY_DOI), TD_B: tdText(rec.LAN_THAY_DOI_B, rec.NGAY_THAY_DOI_B), TD_HKD: tdText(rec.LAN_THAY_DOI_HKD_B, rec.NGAY_THAY_DOI_HKD_B),
      FAX_TXT: E.plain(c.FAX) ? `\tFax: ${E.plain(c.FAX)}` : '',
      IS_DN: rec._loai === 'DN' ? 'x' : '', IS_HKD: rec._loai === 'HKD' ? 'x' : '',
      NGUOI_KY_B: rec._loai === 'DN' ? rec.DAI_DIEN_B : rec.HO_TEN_B,
      TEN_CTY_THUONG: titleCaseCompany(c.TEN_CTY)
    });
    return v;
  }
  const labelOf = k => COMPUTED_LABEL[k] || S.data.labels[k] || k;

  /* ---------------- Tạo hồ sơ ---------------- */
  async function create() {
    const rec = S.data.ncc[S.row]; const docs = docsFor();
    S.busy = true; render();
    try {
      const v = buildValues(rec); const lookup = k => v[k];
      const out = [], miss = new Set();
      for (const d of docs) {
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
    dl: '<path d="M12 4v12"/><path d="M7 11l5 5 5-5"/><path d="M4 20h16"/>'
  };

  /* ---------------- Vẽ giao diện ---------------- */
  function render() {
    const D = S.data, rec = D && S.row !== null ? D.ncc[S.row] : null;
    const ctys = D ? D.cty : [], sg = signersOf(S.cty);
    const cur = D ? D.signers.find(s => s.id === S.signer) : null, st = cur ? signerState(cur) : null;
    const h = hdOf(S.loai), m = mhOf(S.mh), pOk = m && m.nhom === S.loai;
    const docs = D ? docsFor() : [];
    const needPL = S.docs.pl && pOk;
    const ready = rec && cur && st.ok && S.loai && docs.length && S.so.trim() && S.ngay && S.hieuLuc && (!needPL || (S.soPL.trim() && S.plOk)) && !S.result && !S.busy;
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
      const miss = missingOf(rec), w = [];
      if (!rec._nhom) w.push(`<div class="alert warn"><b>Chưa có nhóm hàng</b>Cột Nhóm hàng của NCC này đang trống hoặc sai – hãy chọn loại hợp đồng ở bước 4.</div>`);
      if (rec._mh < 0) w.push(`<div class="alert warn"><b>Mặt hàng không có trong danh mục</b>“${esc(E.plain(rec.MAT_HANG))}” – chọn lại mặt hàng ở bước 4.</div>`);
      if (miss.length) w.push(`<div class="alert warn"><b>NCC còn thiếu ${miss.length} trường</b>${esc(miss.join(', '))}. Chỗ thiếu sẽ để “${esc(MISS)}”.</div>`);
      if (S.loai && rec._nhom && rec._nhom !== S.loai) w.push(`<div class="alert warn"><b>Khác nhóm hàng trong Excel</b>NCC này ghi nhóm “${NHOM[rec._nhom]}”, bạn đang tạo hợp đồng mua ${NHOM[S.loai].toLowerCase()}.</div>`);
      if (st && !st.ok) w.push(`<div class="alert err"><b>Người ký chưa hợp lệ</b>${esc(st.text)}</div>`);
      const rows = [
        ['Số hợp đồng', S.so.trim()], ['Ngày ký', dmy(isoToDate(S.ngay))],
        [S.loai === 'vay' ? 'Phụ lục hiệu lực đến' : 'Hiệu lực đến', dmy(isoToDate(S.hieuLuc))],
        ...(S.loai === 'vay' ? [['Tạm ứng', `Tối đa ${S.tamung}% giá trị đơn hàng tháng`]] : []),
        ['Loại hợp đồng', h ? h.ten : '', 1], ['Mặt hàng', m ? `${m.ten} – ${E.plain(rec.TEN_HANG) || m.ten_hang}` : '', 1],
        ...(needPL ? [['Số phụ lục', S.soPL.trim()]] : []),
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
            <td style="white-space:nowrap">${esc(E.plain(r.MAT_HANG)) || '—'}</td><td>${esc(E.plain(r.MST_B))}</td>
            <td>${n ? `<span class="st bad">Thiếu ${n}</span>` : '<span class="st ok">Đủ</span>'}</td></tr>`; }).join('') || '<tr><td colspan="5" class="meta" style="text-align:center;padding:24px">Không tìm thấy nhà cung cấp phù hợp</td></tr>'}
          </tbody></table></div>`;

    const mhs = CFG.mat_hang.map((x, i) => ({ x, i })).filter(({ x }) => x.nhom === S.loai);
    const dis = rec ? '' : 'disabled';
    $('#root').innerHTML = `<div class="shell solo"><div class="content">
      <header class="hdr"><div class="brand"><div class="icon">${I(P.doc, 20)}</div><div><b>${esc(CFG.ten_app)}</b><small>${esc(CFG.cong_ty)} · v${esc(CFG.phien_ban)}</small></div></div>
        <div class="badge">${I(P.lock, 15)}<span>Xử lý ngay trên máy bạn · không gửi dữ liệu lên máy chủ</span></div></header>
      <div class="main fit">
        <div class="col">
          <section class="card"><div class="ab">
            <div class="field"><div class="head"><div class="t"><span class="num">1</span>File dữ liệu (Excel)</div></div>
              <div class="filebox"><div class="path ${S.fileName ? 'has' : ''}">${I(P.folder, 18)}<span>${esc(S.fileName || 'Chưa chọn file')}</span></div><button class="btn-out" id="pick" ${S.busy ? 'disabled' : ''}>${S.busy && !D ? 'Đang đọc…' : 'Chọn file…'}</button></div>
              <div class="note one ${S.loadErr ? 'bad' : ''}">${S.loadErr ? esc(S.loadErr) : D ? `Đọc được: ${D.cty.length} công ty · ${D.signers.length} người ký · ${D.ncc.length} nhà cung cấp` : `Chưa có file? <a href="#" id="dlx">Tải file Excel mẫu</a>`}</div></div>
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

          <section class="card"><div class="head"><div class="t"><span class="num">4</span>Hợp đồng và phụ lục</div><span class="meta">Mặc định theo Nhóm hàng / Mặt hàng của NCC</span></div>
            <div class="f4 ${S.loai === 'vay' ? 'vay' : ''}">
              <div class="field"><label>Hợp đồng mua</label><div class="seg">${['chai', 'vay'].map(l => `<button data-l="${l}" class="${S.loai === l ? 'on' : ''}" ${dis} title="${esc(CFG.hop_dong[l].ten)}">${NHOM[l]}</button>`).join('')}</div></div>
              <div class="field"><label for="selMh">Mặt hàng</label><select class="selx" id="selMh" ${S.loai && rec ? '' : 'disabled'}>${mhs.map(({ x, i }) => `<option value="${i}" ${i === S.mh ? 'selected' : ''}>${esc(x.ten)}</option>`).join('')}</select></div>
              <div class="field"><label for="inSo">Số hợp đồng</label><input class="inp sm ${S.tried && rec && !S.so.trim() ? 'need' : ''}" id="inSo" value="${esc(S.so)}" placeholder="Số HĐ từ hệ thống QLHĐ" ${dis}></div>
              <div class="field"><label for="inNgay">Ngày ký</label><input class="inp sm" type="date" id="inNgay" value="${S.ngay}" ${dis}></div>
              <div class="field"><label for="inHH" title="${S.loai === 'vay' ? 'Hợp đồng mua vảy có hiệu lực đến khi thanh lý; ngày này dùng cho phụ lục' : 'Hiệu lực của hợp đồng và phụ lục'}">${S.loai === 'vay' ? 'PL hiệu lực đến' : 'Hiệu lực đến'}</label><input class="inp sm" type="date" id="inHH" value="${S.hieuLuc}" ${dis}></div>
              ${S.loai === 'vay' ? `<div class="field"><label for="inTU" title="Tạm ứng tối đa (% giá trị đơn hàng tháng)">Tạm ứng %</label><input class="inp sm" type="number" min="0" max="100" id="inTU" value="${esc(S.tamung)}" ${dis}></div>` : ''}
            </div>
            <div class="f4b">
              <label class="doc"><input type="checkbox" id="dHd" ${S.docs.hd && h ? 'checked' : ''} ${h && rec ? '' : 'disabled'}><span title="${esc(h ? h.ten : '')}">${esc(h ? h.ten : 'Hợp đồng nguyên tắc')}</span></label>
              <label class="doc"><input type="checkbox" id="dPl" ${S.docs.pl && pOk ? 'checked' : ''} ${pOk && rec ? '' : 'disabled'}><span title="${esc(pOk ? `Phụ lục ${S.soPL} – ${m.phu_luc.ten}` : '')}">${esc(pOk ? `Phụ lục ${S.soPL.trim() || '01'} – ${m.phu_luc.ten}` : 'Phụ lục – Tiêu chuẩn hàng hóa')}</span></label>
              <div class="field"><label for="inPL" style="white-space:nowrap">Số PL</label><input class="inp sm ${S.tried && needPL && !S.soPL.trim() ? 'need' : ''}" id="inPL" value="${esc(S.soPL)}" maxlength="10" ${needPL && rec ? '' : 'disabled'}></div>
              <label class="chk ${S.tried && needPL && !S.plOk ? 'need' : ''}" style="${needPL && rec ? '' : 'opacity:.45'}"><input type="checkbox" id="plOk" ${S.plOk ? 'checked' : ''} ${needPL && rec ? '' : 'disabled'}>Đã kiểm tra số PL</label>
            </div>
          </section>
        </div>
        <div class="col right">
          <div class="panel">${panel}</div>
          <div class="save">
            ${rec && !S.result && !ready && S.loai && !S.busy ? `<div class="note warn">${!S.so.trim() ? 'Nhập số hợp đồng. ' : ''}${needPL && (!S.soPL.trim() || !S.plOk) ? 'Xác nhận số phụ lục. ' : ''}${!docs.length ? 'Chọn ít nhất 1 văn bản. ' : ''}${!cur || !st.ok ? 'Chọn người ký hợp lệ.' : ''}</div>` : ''}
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
        if (i !== S.row) { S.so = ''; S.soPL = CFG.mac_dinh.so_phu_luc; S.plOk = false; S.tried = false; S.docs = { hd: true, pl: true }; }
        S.row = i; S.result = null;
        S.loai = r._nhom || null;
        S.mh = r._mh >= 0 && CFG.mat_hang[r._mh].nhom === S.loai ? r._mh : (S.loai ? CFG.mat_hang.findIndex(m => m.nhom === S.loai) : null);
        render();
      };
      tr.onclick = pick; tr.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } };
    });
    document.querySelectorAll('.seg button[data-l]').forEach(b => b.onclick = () => {
      S.loai = b.dataset.l; const r = S.data.ncc[S.row];
      S.mh = r && r._mh >= 0 && CFG.mat_hang[r._mh].nhom === S.loai ? r._mh : CFG.mat_hang.findIndex(m => m.nhom === S.loai);
      S.result = null; render();
    });
    const sm = $('#selMh'); if (sm) sm.onchange = () => { S.mh = +sm.value; render(); };
    const so = $('#inSo'); if (so) { so.oninput = () => { S.so = so.value; }; so.onchange = () => { S.so = so.value; render(); }; }
    const ng = $('#inNgay'); if (ng) ng.onchange = () => { const oldY = S.ngay.slice(0, 4); S.ngay = ng.value; if (S.hieuLuc === endOfYearIso(oldY + '-01-01')) S.hieuLuc = endOfYearIso(S.ngay); render(); };
    const hh = $('#inHH'); if (hh) hh.onchange = () => { S.hieuLuc = hh.value; render(); };
    const tu = $('#inTU'); if (tu) tu.onchange = () => { S.tamung = Math.max(0, Math.min(100, +tu.value || 0)); render(); };
    const pl = $('#inPL'); if (pl) pl.onchange = () => { S.soPL = pl.value.trim(); S.plOk = false; render(); };
    const po = $('#plOk'); if (po) po.onchange = () => { S.plOk = po.checked; render(); };
    const dh = $('#dHd'); if (dh) dh.onchange = () => { S.docs.hd = dh.checked; render(); };
    const dp = $('#dPl'); if (dp) dp.onchange = () => { S.docs.pl = dp.checked; render(); };
    const c = $('#create'); if (c) c.onclick = () => { if (!c.disabled) create(); };
    const sv = document.querySelector('.save'); if (sv) sv.onclick = e => { if (e.target.closest('#create')?.disabled && !S.tried) { S.tried = true; render(); } };
    const a = $('#another'); if (a) a.onclick = () => { S.row = null; S.result = null; S.so = ''; S.soPL = CFG.mac_dinh.so_phu_luc; S.plOk = false; S.tried = false; render(); };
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
