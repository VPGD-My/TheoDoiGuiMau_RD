// ── HƯỚNG DẪN SỬ DỤNG ─────────────────────────────────
    //  Chip "Hướng dẫn" trên header (và link ở màn đăng nhập) mở trang hướng dẫn:
    //  thanh bên mục lục + một trang cuộn, nội dung như bản PDF (src/huong-dan/).
    function openGuide(id) {
      document.getElementById('guideModal').style.display = 'flex';
      const c = document.getElementById('gdContent');
      const s = id ? document.getElementById('gd-' + id) : null;
      if (s) s.scrollIntoView({ block: 'start' });
      gdSpy();
      c.focus({ preventScroll: true });
    }
    function closeGuide() {
      document.getElementById('guideModal').style.display = 'none';
      const v = document.getElementById('gdVideo'); if (v) v.pause();
    }
    // Xuất PDF: in trang hướng dẫn (bìa + mục lục + mỗi mục một trang) → chọn "Lưu dưới dạng PDF"
    function exportGuidePdf() {
      const title = document.title;
      const imgs = [...document.querySelectorAll('#guideModal img')];
      imgs.forEach(i => { i.loading = 'eager'; });
      const done = () => {
        document.title = title;
        document.body.classList.remove('gd-printing');
        window.removeEventListener('afterprint', done);
      };
      document.title = 'Huong_dan_Tao_hop_dong_va_phu_luc';
      document.body.classList.add('gd-printing');
      window.addEventListener('afterprint', done);
      Promise.all(imgs.map(i => i.decode().catch(() => { }))).then(() => setTimeout(() => window.print(), 100));
    }
    function gdSpy() {
      const c = document.getElementById('gdContent');
      const secs = [...c.querySelectorAll('.gd-sec')];
      const top = c.getBoundingClientRect().top;
      let cur = secs[0].id;
      secs.forEach(s => { if (s.getBoundingClientRect().top - top <= 90) cur = s.id; });
      if (c.scrollTop + c.clientHeight >= c.scrollHeight - 4) cur = secs[secs.length - 1].id;
      document.querySelectorAll('#gdNav .gd-nav-a').forEach(a => {
        const on = 'gd-' + a.dataset.gd === cur;
        a.classList.toggle('on', on);
        if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
      });
    }
    (function () {
      const c = document.getElementById('gdContent');
      c.tabIndex = -1;
      const v = document.getElementById('gdVideo');
      if (v) v.addEventListener('error', () => { v.hidden = true; document.getElementById('gdVideoMiss').hidden = false; }, true);
      c.addEventListener('scroll', gdSpy, { passive: true });
      document.getElementById('gdNav').addEventListener('click', e => {
        const a = e.target.closest('.gd-nav-a');
        if (!a) return;
        e.preventDefault();
        const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        document.getElementById('gd-' + a.dataset.gd).scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
      });
      document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && document.getElementById('guideModal').style.display === 'flex') closeGuide();
      });
    })();
    // ── END HƯỚNG DẪN ───────────────────────────────────────────
