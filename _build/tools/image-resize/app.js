let items = [], busy = false, nextRun = false;
const kb = b => b >= 1048576 ? (b / 1048576).toFixed(2) + 'MB' : Math.max(1, Math.round(b / 1024)) + 'KB';
const isHeic = f => /\.(heic|heif)$/i.test(f.name) || /hei[cf]/i.test(f.type);
const EXT = { jpeg:'jpg', webp:'webp', png:'png' };

let heicLib = null;
function loadHeic(){
  if (heicLib) return heicLib;
  heicLib = new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/heic2any@0.0.4/dist/heic2any.min.js';
    s.onload = () => ok(window.heic2any); s.onerror = () => { heicLib = null; no(new Error('HEIC 변환 도구를 불러오지 못했습니다 (인터넷 연결 확인)')); };
    document.head.appendChild(s);
  });
  return heicLib;
}
function viaImg(blob){
  return new Promise((ok, no) => { const u = URL.createObjectURL(blob), im = new Image();
    im.onload = () => { URL.revokeObjectURL(u); ok(im); }; im.onerror = () => { URL.revokeObjectURL(u); no(new Error('이 브라우저가 읽을 수 없는 형식입니다')); }; im.src = u; });
}
async function decode(file){
  try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (_) {}
  try { return await viaImg(file); } catch (e) { if (!isHeic(file)) throw e; }
  const h2a = await loadHeic();
  let out = await h2a({ blob: file, toType: 'image/jpeg', quality: 0.95 });
  if (Array.isArray(out)) out = out[0];
  return await createImageBitmap(out).catch(() => viaImg(out));
}
const toBlob = (c, type, q) => new Promise(r => c.toBlob(r, 'image/' + type, q));
/* ---- 크기 계획: 긴 변 / 용지 / 직접 입력 / 비율 ---- */
const PAPER = { A3: [297, 420], A4: [210, 297], A5: [148, 210], B4: [257, 364], B5: [182, 257], LT: [215.9, 279.4], P46: [101.6, 152.4], P57: [127, 177.8] };
const MAXPX = 16e6; // 아이폰 사파리 캔버스 한계(약 1,670만 화소)보다 조금 작게
function opts(){
  return { mode: $('#sizeMode').value, maxW: +$('#maxW').value, paper: $('#paper').value, orient: $('#orient').value, dpi: +$('#dpi').value,
    cw: +$('#cw').value || 0, ch: +$('#ch').value || 0, unit: $('#unit').value, keep: $('#keep').checked, pct: +$('#pct').value,
    fit: ($('input[name=fit]:checked') || {}).value || 'contain' };
}
// 결과: 캔버스 크기(W,H)와 그릴 자리, 고정 크기 여부, 인쇄 해상도
function plan(sw, sh, o){
  let W, H, fit = 'stretch', fixed = false, dpi = 0, tag = '';
  if (o.mode === 'paper') {
    const [a, b] = PAPER[o.paper] || PAPER.A4, land = o.orient === 'l' || (o.orient === 'auto' && sw > sh);
    dpi = o.dpi; W = Math.round((land ? b : a) / 25.4 * dpi); H = Math.round((land ? a : b) / 25.4 * dpi); fit = o.fit; fixed = true; tag = '_' + o.paper.replace('LT', '레터').replace('P46', '4x6').replace('P57', '5x7');
  } else if (o.mode === 'custom' && (o.cw || o.ch)) {
    const k = o.unit === 'px' ? 1 : (o.unit === 'cm' ? 10 : 1) / 25.4 * 300; if (o.unit !== 'px') dpi = 300;
    let w = o.cw * k, h = o.ch * k;
    if (o.keep || !w || !h) { const s = w && h ? Math.min(w / sw, h / sh) : w ? w / sw : h / sh; W = Math.round(sw * s); H = Math.round(sh * s); }
    else { W = Math.round(w); H = Math.round(h); fit = o.fit; }
    fixed = true; tag = `_${W}x${H}`;
  } else if (o.mode === 'pct') { W = Math.round(sw * o.pct / 100); H = Math.round(sh * o.pct / 100); fixed = true; tag = `_${o.pct}%`; }
  else { const s = o.maxW && Math.max(sw, sh) > o.maxW ? o.maxW / Math.max(sw, sh) : 1; W = Math.round(sw * s); H = Math.round(sh * s); }
  W = Math.max(1, W); H = Math.max(1, H);
  let shrunk = 1; if (W * H > MAXPX) { shrunk = Math.sqrt(MAXPX / (W * H)); W = Math.floor(W * shrunk); H = Math.floor(H * shrunk); if (dpi) dpi = Math.floor(dpi * shrunk); }
  return { W, H, fit, fixed, dpi, tag, shrunk };
}
function drawPlan(x, src, P, fmt){
  const sw = src.width, sh = src.height, { W, H } = P;
  if (fmt !== 'png' || P.fit === 'contain') { x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); }
  x.imageSmoothingQuality = 'high';
  if (P.fit === 'contain') { const k = Math.min(W / sw, H / sh), dw = sw * k, dh = sh * k; x.drawImage(src, (W - dw) / 2, (H - dh) / 2, dw, dh); }
  else if (P.fit === 'cover') { const k = Math.max(W / sw, H / sh), cw = W / k, ch = H / k; x.drawImage(src, (sw - cw) / 2, (sh - ch) / 2, cw, ch, 0, 0, W, H); }
  else x.drawImage(src, 0, 0, W, H);
}
// 인쇄 해상도 기록: JPG(JFIF)·PNG(pHYs)에 dpi를 적어 두면 인쇄할 때 A4 등 원래 크기로 나옴
async function withDpi(blob, dpi){
  if (!dpi) return blob;
  const u = new Uint8Array(await blob.arrayBuffer());
  if (u[0] === 0xFF && u[1] === 0xD8 && u[2] === 0xFF && u[3] === 0xE0 && String.fromCharCode(u[6], u[7], u[8], u[9]) === 'JFIF') {
    u[13] = 1; u[14] = dpi >> 8; u[15] = dpi & 255; u[16] = dpi >> 8; u[17] = dpi & 255; return new Blob([u], { type: blob.type });
  }
  if (u[0] === 0x89 && u[1] === 0x50) {
    const ppm = Math.round(dpi / 0.0254), ch = new Uint8Array(21), dv = new DataView(ch.buffer);
    dv.setUint32(0, 9); ch.set([0x70, 0x48, 0x59, 0x73], 4); dv.setUint32(8, ppm); dv.setUint32(12, ppm); ch[16] = 1; dv.setUint32(17, crc32(ch.subarray(4, 17)));
    const at = 33; return new Blob([u.subarray(0, at), ch, u.subarray(at)], { type: blob.type }); // IHDR(8+25) 바로 뒤
  }
  return blob;
}
async function encode(src, o, fmt, q, target){
  const sw = src.width, sh = src.height, P = plan(sw, sh, o);
  let scale = 1;
  const c = document.createElement('canvas'), x = c.getContext('2d');
  const render = s => { const Q = { ...P, W: Math.max(1, Math.round(P.W * s)), H: Math.max(1, Math.round(P.H * s)) }; c.width = Q.W; c.height = Q.H; drawPlan(x, src, Q, fmt); };
  render(scale);
  const fin = async (b, extra) => ({ blob: await withDpi(b, P.dpi), w: c.width, h: c.height, tag: P.tag, dpi: P.dpi, shrunk: P.shrunk < 1, ...extra });
  if (!target) return fin(await toBlob(c, fmt, q));
  const T = target * 1024;
  for (let round = 0; round < 8; round++) {
    if (fmt === 'png') { const b = await toBlob(c, fmt); if (b.size <= T) return fin(b); }
    else {
      let lo = 0.3, hi = Math.min(q, 0.95), best = null;
      const top = await toBlob(c, fmt, hi); if (top.size <= T) return fin(top);
      for (let i = 0; i < 7; i++) { const mid = (lo + hi) / 2, b = await toBlob(c, fmt, mid); if (b.size <= T) { best = b; lo = mid; } else hi = mid; }
      if (best) return fin(best);
    }
    if (P.fixed) break; // 정한 크기(용지·직접 입력)는 줄이지 않고 화질만 낮춤
    scale *= 0.8; render(scale);
  }
  return fin(await toBlob(c, fmt, 0.3), { over: true });
}

function render(){
  $('#listCard').classList.toggle('hidden', !items.length);
  $('#run').disabled = !items.length; $('#clear').disabled = !items.length;
  $('#zip').disabled = !items.some(i => i.out);
  $('#list').innerHTML = items.map((it, k) => `<li>
    <img alt="" src="${it.url || it.thumb || ''}">
    <div><div class="nm">${esc(it.outName || it.file.name)}</div>
      <div class="meta">원본 ${kb(it.file.size)}${it.w0 ? ` · ${it.w0}×${it.h0}` : ''}${it.out ? ` → <b>${kb(it.out.size)}</b> · ${it.w}×${it.h}${it.dpi ? ` · ${it.dpi}dpi` : ''} (${it.out.size <= it.file.size ? Math.round((1 - it.out.size / it.file.size) * 100) + '% 줄임' : Math.round((it.out.size / it.file.size - 1) * 100) + '% 늘어남'})` : ''}
      ${it.status ? `<span class="${it.err ? 'err' : ''}">${it.status}</span>` : ''}</div></div>
    <button type="button" class="ghost sm" data-dl="${k}" ${it.out ? '' : 'disabled'}>저장</button></li>`).join('');
  const done = items.filter(i => i.out), a = done.reduce((s, i) => s + i.file.size, 0), b = done.reduce((s, i) => s + i.out.size, 0);
  $('#sum').textContent = done.length ? `${done.length}장 완료 · ${kb(a)} → ${kb(b)} (${Math.round((1 - b / a) * 100)}% 줄임)` : '';
}

async function run(){
  if (busy) { nextRun = true; return; }
  busy = true;
  const o = opts(), fmt = $('#fmt').value, q = +$('#q').value / 100, target = +$('#target').value;
  for (const it of items) {
    try {
      it.status = isHeic(it.file) && !it.src ? ' · HEIC 변환 중…' : ' · 처리 중…'; it.err = false; render();
      if (!it.src) { it.src = await decode(it.file); it.w0 = it.src.width; it.h0 = it.src.height; }
      const r = await encode(it.src, o, fmt, q, target);
      if (it.url) URL.revokeObjectURL(it.url);
      it.out = r.blob; it.w = r.w; it.h = r.h; it.url = URL.createObjectURL(r.blob);
      it.outName = it.file.name.replace(/\.[^.]+$/, '') + (r.tag || '') + '.' + EXT[fmt]; it.dpi = r.dpi;
      it.status = (r.over ? ' · 목표 용량까지 못 줄였습니다' + (o.mode === 'long' ? '' : ' (정한 크기는 그대로 두고 화질만 낮춤)') : '') + (r.shrunk ? ' · 휴대폰 처리 한계로 해상도를 조금 낮췄습니다' : ''); it.err = !!r.over;
    } catch (e) { it.status = ' · ' + e.message; it.err = true; }
    render();
  }
  busy = false;
  if (nextRun) { nextRun = false; run(); }
}

function addFiles(list){
  const fs = Array.from(list).filter(f => f.type.startsWith('image/') || isHeic(f));
  if (!fs.length) { toast('사진 파일만 넣을 수 있습니다'); return; }
  fs.forEach(f => items.push({ file: f, thumb: isHeic(f) ? '' : URL.createObjectURL(f) }));
  render(); run();
}

// ZIP (무압축) — 외부 라이브러리 없이 저장
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = u => { let c = 0xFFFFFFFF; for (let i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
async function makeZip(files){
  const enc = new TextEncoder(), parts = [], central = []; let off = 0;
  const used = {};
  for (const f of files) {
    let name = f.name; if (used[name]) { name = name.replace(/(\.[^.]+)$/, `_${used[name]}$1`); } used[f.name] = (used[f.name] || 0) + 1;
    const data = new Uint8Array(await f.blob.arrayBuffer()), nb = enc.encode(name), crc = crc32(data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(12, 0x21, true);
    lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, nb.length, true);
    parts.push(lh.buffer, nb, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(14, 0x21, true);
    ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, nb.length, true); ch.setUint32(42, off, true);
    central.push(ch.buffer, nb);
    off += 30 + nb.length + data.length;
  }
  const csize = central.reduce((s, p) => s + (p.byteLength || p.length), 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, csize, true); end.setUint32(16, off, true);
  return new Blob([...parts, ...central, end.buffer], { type: 'application/zip' });
}

const drop = $('#drop');
$('#file').addEventListener('change', e => { addFiles(e.target.files); e.target.value = ''; });
['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', e => addFiles(e.dataTransfer.files));
drop.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#file').click(); } });
document.addEventListener('paste', e => { const fs = Array.from(e.clipboardData.files || []); if (fs.length) addFiles(fs); });
$('#q').addEventListener('input', () => $('#qv').textContent = $('#q').value);
const SET = ['sizeMode', 'maxW', 'paper', 'orient', 'dpi', 'cw', 'ch', 'unit', 'pct', 'fmt', 'target', 'q'];
function szUI(){
  const m = $('#sizeMode').value;
  $('#szLong').classList.toggle('hidden', m !== 'long'); $('#szPaper').classList.toggle('hidden', m !== 'paper');
  $('#szCustom').classList.toggle('hidden', m !== 'custom'); $('#szPct').classList.toggle('hidden', m !== 'pct');
  const both = m === 'custom' && !$('#keep').checked && +$('#cw').value && +$('#ch').value;
  $('#fitWrap').classList.toggle('hidden', !(m === 'paper' || both));
  let h = '';
  if (m === 'paper') { const [a, b] = PAPER[$('#paper').value], d = +$('#dpi').value; const pw = Math.round(a / 25.4 * d), ph = Math.round(b / 25.4 * d), o = $('#orient').value; h = `${$('#paper').selectedOptions[0].text.split(' ')[0]} ${d}dpi = ${o === 'l' ? `가로 ${ph}×${pw}px` : o === 'p' ? `세로 ${pw}×${ph}px` : `세로 ${pw}×${ph}px · 가로 ${ph}×${pw}px`} · 인쇄하면 용지 크기 그대로 나옵니다. 작은 사진은 키우므로 흐려질 수 있습니다.`; }
  else if (m === 'custom') h = $('#unit').value === 'px' ? '예: 가로 1920만 넣으면 세로는 비율대로 정해집니다.' : `mm·cm는 300dpi 기준으로 픽셀로 바꿉니다 (예: 가로 35mm → ${Math.round(35 / 25.4 * 300)}px).`;
  else if (m === 'pct') h = '100%보다 크게 하면 사진을 키웁니다 (선명해지지는 않음).';
  $('#szHint').textContent = h;
  $('#qWrap').style.opacity = $('#fmt').value === 'png' ? .4 : 1;
}
let t; SET.concat(['keep']).forEach(id => $('#' + id).addEventListener(id === 'cw' || id === 'ch' ? 'input' : 'change', () => {
  szUI();
  const v = {}; SET.forEach(k => v[k] = $('#' + k).value); v.keep = $('#keep').checked; v.fit = ($('input[name=fit]:checked') || {}).value; store.set('ilsang_imgresize_v1', v);
  clearTimeout(t); if (items.length) t = setTimeout(run, id === 'cw' || id === 'ch' ? 500 : 150);
}));
$('#fitGroup').addEventListener('change', () => { const st = store.get('ilsang_imgresize_v1') || {}; st.fit = $('input[name=fit]:checked').value; store.set('ilsang_imgresize_v1', st); clearTimeout(t); if (items.length) t = setTimeout(run, 150); });
$('#run').addEventListener('click', run);
$('#list').addEventListener('click', e => { const k = e.target.dataset.dl; if (k != null && items[k].out) download(items[k].out, items[k].outName); });
$('#zip').addEventListener('click', async () => {
  const done = items.filter(i => i.out); if (!done.length) return;
  if (done.length === 1) { download(done[0].out, done[0].outName); return; }
  toast('ZIP 만드는 중…');
  download(await makeZip(done.map(i => ({ name: i.outName, blob: i.out }))), '사진_용량줄이기.zip');
});
$('#clear').addEventListener('click', () => { items.forEach(i => { if (i.url) URL.revokeObjectURL(i.url); if (i.thumb) URL.revokeObjectURL(i.thumb); }); items = []; render(); });
const st = store.get('ilsang_imgresize_v1');
if (st) { SET.forEach(id => { if (st[id] != null) $('#' + id).value = st[id]; }); if (st.keep != null) $('#keep').checked = st.keep; if (st.fit) { const r = $(`input[name=fit][value="${st.fit}"]`); if (r) r.checked = true; } $('#qv').textContent = $('#q').value; }
szUI(); render();
