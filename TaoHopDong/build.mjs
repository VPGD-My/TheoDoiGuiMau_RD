// Đóng gói toàn bộ app thành MỘT file dist/index.html (mẫu Word, file Excel mẫu, font, thư viện nhúng sẵn).
// Chạy: node build.mjs   (cần Node.js 18+, không cần cài thêm gói nào)
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const rd = p => readFileSync(join(root, p), 'utf8');
const cfg = JSON.parse(rd('mau/cau-hinh.json'));

// Danh sách file cần nhúng: file Excel mẫu + mọi mẫu Word khai báo trong cau-hinh.json
const files = new Set([cfg.file_excel_mau]);
Object.values(cfg.hop_dong).forEach(h => files.add(h.file));
cfg.mat_hang.forEach(m => files.add(m.phu_luc.file));
const assets = {};
for (const f of files) {
  const p = join(root, 'mau', f);
  if (!existsSync(p)) { console.error(`Thiếu file mẫu: mau/${f}`); process.exit(1); }
  assets[f] = readFileSync(p).toString('base64');
}
const js = s => s.replace(/<\/script/gi, '<\\/script');
const html = rd('src/index.html')
  .replace('/*__FONTS__*/', () => rd('src/fonts.css'))
  .replace('/*__STYLES__*/', () => rd('src/styles.css'))
  .replace('/*__JSZIP__*/', () => js(rd('vendor/jszip.min.js')))
  .replace('/*__ASSETS__*/', () => `window.CAU_HINH=${js(JSON.stringify(cfg))};\nwindow.ASSETS=${JSON.stringify(assets)};`)
  .replace('/*__ENGINE__*/', () => js(rd('src/engine.js')))
  .replace('/*__APP__*/', () => js(rd('src/app.js')));
mkdirSync(join(root, 'dist'), { recursive: true });
writeFileSync(join(root, 'dist', 'index.html'), html);
writeFileSync(join(root, 'dist', '.nojekyll'), '');
console.log(`Đã tạo dist/index.html (${(html.length / 1024 / 1024).toFixed(1)} MB) – ${files.size} file mẫu nhúng sẵn.`);
