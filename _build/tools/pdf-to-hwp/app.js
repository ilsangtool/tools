const KEY = 'ilsang_pdf2hwp_v1';
let pdf = null, fileName = '', result = null, busy = false, stopFlag = false, ocr = null;

const OPT_IDS = ['optTables', 'optStrip', 'optBreak', 'optOcr', 'optRange', 'optDpi'];
const DOC_FMTS = ['hwpx', 'docx', 'xlsx', 'txt', 'pptx']; // 글자·표를 읽어 고칠 수 있는 파일로 만드는 형식
const fmt = () => radio('fmt'); // 바꿀 형식은 기억하지 않음: 매번 직접 고름
const isDoc = f => DOC_FMTS.includes(f);
const FMT_NAME = { hwpx: '한글', docx: '워드', xlsx: '엑셀', txt: '텍스트', jpg: 'JPG 이미지', png: 'PNG 이미지', long: '긴 이미지', pptx: '파워포인트' };
function opts(){
  return { fmt: fmt(), tables: $('#optTables').checked, strip: $('#optStrip').checked, pagebreak: $('#optBreak').checked, ocr: $('#optOcr').value, dpi: +$('#optDpi').value, range: val('optRange') };
}
function saveOpts(){ const o = opts(); delete o.range; delete o.fmt; store.set(KEY, o); }
(() => {
  const o = store.get(KEY); if (!o) return;
  $('#optTables').checked = o.tables !== false; $('#optStrip').checked = o.strip !== false; $('#optBreak').checked = !!o.pagebreak;
  if (o.ocr) $('#optOcr').value = o.ocr; if (o.dpi) $('#optDpi').value = String(o.dpi);
})();
OPT_IDS.forEach(id => $('#' + id).addEventListener('change', saveOpts));
// 형식에 따라 설정 칸 바꾸기
const FMT_HINT = {
  xlsx: '표마다 시트 하나(표1, 표2…)와 본문 시트. 열 너비·행 높이·글꼴·크기·정렬·용지를 원본과 같게 맞추고, 숫자 칸은 계산할 수 있는 숫자로 넣습니다.',
  txt: '글자만 뽑습니다. 표는 칸마다 탭으로 나눠 엑셀에 그대로 붙여 넣을 수 있습니다.',
  jpg: '보이는 그대로 쪽마다 그림 한 장. 스캔·디자인 PDF도 모두 되지만 글자를 고칠 수는 없습니다.',
  png: '보이는 그대로 쪽마다 그림 한 장. JPG보다 글자 경계가 선명하고 용량이 큽니다.',
  long: '쪽을 세로로 이어 붙인 그림 한 장. 쪽이 많으면 폭이 줄어드니 나눠서 만드세요.',
  pptx: 'PDF 한 쪽이 슬라이드 한 장. 글은 원래 자리의 글상자로, 표는 파워포인트 표로 넣어 모두 고칠 수 있습니다. 사진·도형은 넣지 않습니다.'
};
const canConvert = () => !!pdf && !!fmt() && !busy;
function fmtUi(){
  const f = fmt(), doc = isDoc(f);
  $('#docOpts').classList.toggle('hidden', !doc); $('#ocrBox').classList.toggle('hidden', !doc);
  $('#optBreak').closest('label').classList.toggle('hidden', f === 'pptx' || f === 'xlsx');
  $('#dpiBox').classList.toggle('hidden', !f || doc);
  $('#convert').disabled = !canConvert();
  if (!f) { $('#fmtHint').textContent = '위에서 바꿀 형식을 먼저 고르세요.'; $('#fmtHint').classList.remove('hidden'); $('#convert').textContent = '변환'; return; }
  $('#fmtHint').textContent = FMT_HINT[f] || ''; $('#fmtHint').classList.toggle('hidden', !FMT_HINT[f]);
  $('#convert').textContent = `${FMT_NAME[f]}로 변환`;
}
$('#fmtGroup').addEventListener('change', () => { fmtUi(); saveOpts(); resetResult(); });
fmtUi();

function setStatus(msg, pct){
  if (imgRoute) $('#iMsg').textContent = msg || '';
  $('#status').textContent = msg || '';
  $('#bar').style.width = (pct == null ? 0 : Math.max(2, Math.min(100, pct))) + '%';
  $('#progress').classList.toggle('hidden', pct == null && !msg);
}
function parseRange(s, n){
  if (!s.trim()) return Array.from({ length: n }, (_, i) => i + 1);
  const set = new Set();
  s.split(/[,\s]+/).filter(Boolean).forEach(p => {
    const m = p.match(/^(\d+)(?:[-~](\d+))?$/); if (!m) return;
    let a = +m[1], b = m[2] ? +m[2] : a; if (a > b) [a, b] = [b, a];
    for (let i = Math.max(1, a); i <= Math.min(n, b); i++) set.add(i);
  });
  return [...set].sort((x, y) => x - y);
}
const pwWait = () => new Promise(ok => {
  $('#pwBox').classList.remove('hidden'); $('#pw').value = ''; $('#pw').focus();
  const go = () => { $('#pwBox').classList.add('hidden'); $('#pwGo').removeEventListener('click', go); ok($('#pw').value); };
  $('#pwGo').addEventListener('click', go);
  $('#pw').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); go(); } };
});

async function openFile(f){
  if (!f) return;
  if (!/pdf$/i.test(f.type) && !/\.pdf$/i.test(f.name)) { toast('PDF 파일만 넣을 수 있습니다'); return; }
  if (busy) return;
  resetResult();
  fileName = f.name.replace(/\.pdf$/i, '');
  $('#fileInfo').textContent = '불러오는 중…';
  $('#fileCard').classList.remove('hidden');
  try {
    const lib = await loadPdfjs();
    const data = new Uint8Array(await f.arrayBuffer());
    const task = lib.getDocument({ data, cMapUrl: VENDOR + 'pdfjs/cmaps/', cMapPacked: true, standardFontDataUrl: VENDOR + 'pdfjs/standard_fonts/', isEvalSupported: false });
    task.onPassword = async (cb, reason) => { $('#pwMsg').textContent = reason === 2 ? '비밀번호가 틀렸습니다. 다시 입력하세요.' : '비밀번호가 걸린 PDF입니다.'; cb(await pwWait()); };
    if (pdf) pdf.destroy();
    pdf = await task.promise;
    $('#fileInfo').innerHTML = `<b>${esc(f.name)}</b> · ${pdf.numPages}쪽 · ${mb(f.size)}`;
    $('#optRange').placeholder = pdf.numPages > 1 ? `전체 (1-${pdf.numPages})` : '전체 (1쪽)';
    $('#convert').disabled = !canConvert();
  } catch (e) {
    pdf = null; $('#convert').disabled = true;
    $('#fileInfo').textContent = /Invalid PDF|InvalidPDF/i.test(String(e)) ? '손상됐거나 PDF가 아닌 파일입니다.' : ('열 수 없습니다: ' + (e.message || e));
  }
}

function resetResult(){ result = null; imgResults = []; $('#resultCard').classList.add('hidden'); $('#imgOut').classList.add('hidden'); setStatus('', null); }

async function convert(){
  if (!pdf || busy) return;
  if (!isDoc(fmt())) return convertImages();
  busy = true; stopFlag = false;
  $('#convert').disabled = true; $('#stop').classList.remove('hidden');
  resetResult();
  const o = opts(), list = parseRange(o.range, pdf.numPages);
  if (!list.length) { toast('페이지 범위를 확인해 주세요'); busy = false; $('#convert').disabled = false; $('#stop').classList.add('hidden'); return; }
  const pages = [];
  let ocrPages = 0, confSum = 0, textPages = 0;
  try {
    for (let i = 0; i < list.length; i++) {
      if (stopFlag) throw new Error('STOP');
      const n = list[i], base = i / list.length * 100;
      setStatus(`${n}쪽 읽는 중 (${i + 1}/${list.length})`, base);
      const page = await pdf.getPage(n);
      const vp = page.getViewport({ scale: 1 });
      const opList = await page.getOperatorList();
      let runs = await pageTextRuns(page, vp), segs = pageSegments(opList, vp);
      const chars = runs.reduce((a, r) => a + r.t.replace(/\s/g, '').length, 0);
      const needOcr = o.ocr === 'always' || (o.ocr === 'auto' && chars < 15 && countImages(opList) > 0);
      let kind = chars ? 'text' : 'empty', conf = 0;
      if (needOcr) {
        if (!ocr) ocr = new OCR(p => {
          if (p.stage === 'load') setStatus(`글자 인식기 준비 중 (${p.lang === 'kor' ? '한국어' : '영어'} 자료 받음)…`, base);
          else setStatus(`${n}쪽 스캔 글자 인식 중 ${Math.round(p.p)}% (${i + 1}/${list.length})`, base + (100 / list.length) * Math.min(1, p.p / 100));
        });
        setStatus(ocr.ready ? `${n}쪽 스캔 글자 인식 준비` : '처음 한 번 글자 인식기를 받는 중입니다 (약 7MB)…', base);
        const { cv, s } = await renderPage(page, 3200);
        const lineSegs = imageSegments(cv, s);
        eraseLines(cv, lineSegs, s);
        const png = await new Promise(ok => cv.toBlob(b => b.arrayBuffer().then(ok), 'image/png'));
        const png2 = png.slice(0);
        let tsv = await ocr.recognize(png);
        // 자동 쪽 나누기가 글줄을 빠뜨리면(큰 여백·표가 섞인 쪽) 한 단 방식으로 다시 읽고 더 많이 읽힌 쪽을 씀
        if (missedInk(cv, tsv) > 0.12) {
          if (stopFlag) throw new Error('STOP');
          setStatus(`${n}쪽 글자 다시 읽는 중 (${i + 1}/${list.length})`, base);
          const t4 = await ocr.recognize(png2, 4);
          if (ocrScore(t4) > ocrScore(tsv)) tsv = t4;
        }
        const r = tsvRuns(tsv, s);
        runs = r.runs; conf = r.conf; segs = o.tables ? lineSegs : [];
        kind = 'ocr'; ocrPages++; if (runs.length) { confSum += conf; textPages++; } // 글자가 없는 쪽(사진만)은 정확도 평균에서 뺌
      }
      const layout = layoutPage(runs, segs, { W: vp.width, H: vp.height }, o);
      pages.push({ n, W: vp.width, H: vp.height, layout, kind, conf });
      page.cleanup();
      await new Promise(r => setTimeout(r));
    }
    setStatus('문서로 정리하는 중…', 99);
    const removed = o.strip ? stripRepeats(pages) : 0;
    const lineH = measureLineH(pages);
    const allSz = [];
    pages.forEach(p => p.layout.lines.forEach(l => { for (let k = 0; k < Math.min(40, l.text.length); k++) allSz.push(l.sz); }));
    const bodySz = median(allSz) || 10;
    const blocks = [];
    pages.forEach((p, i) => {
      const bl = finishPage(p.layout, p, o, bodySz);
      p.blocks = bl;
      if (o.pagebreak && i > 0 && bl.length) bl[0].pb = true;
      blocks.push(...bl);
    });
    if (imgRoute && imgRoute.pics) { // 사진 + 인식한 글자: 사진마다 사진 한 쪽, 이어서 그 사진의 글자
      blocks.length = 0;
      pages.forEach((p, i) => { const pic = imgRoute.pics[list[i] - 1]; if (pic) blocks.push({ ...pic, type: 'pic', pb: i > 0 }); const bl = p.blocks.map((b, j) => j ? b : { ...b, pb: true }); blocks.push(...bl); });
    }
    result = { blocks, pages, removed, ocrPages, conf: textPages ? confSum / textPages : 0, emptyOcr: ocrPages - textPages, fmt: o.fmt, page: { ...pageSetup(pages), lineH } };
    showResult();
    setStatus('', null);
  } catch (e) {
    if (e.message === 'STOP') setStatus('변환을 멈췄습니다.', null);
    else { console.error(e); setStatus('변환 중 문제가 생겼습니다: ' + (e.message || e), null); }
  } finally {
    busy = false; $('#convert').disabled = !canConvert(); $('#stop').classList.add('hidden');
  }
}

// 쪽 크기·여백: PDF 첫 쪽 크기, 여백은 글자·표가 놓인 범위에서 (5~32mm 사이로)
function pageSetup(pages){
  const p0 = pages[0]; if (!p0) return null;
  let x1 = Infinity, x2 = -Infinity, y1 = Infinity;
  pages.forEach(p => {
    p.layout.lines.forEach(l => { x1 = Math.min(x1, l.x1); x2 = Math.max(x2, l.x2); y1 = Math.min(y1, l.yT); });
    p.layout.tables.forEach(t => { x1 = Math.min(x1, t.x1); x2 = Math.max(x2, t.x2); y1 = Math.min(y1, t.y1); });
  });
  const cl = v => Math.max(14, Math.min(90, Number.isFinite(v) ? v : 56));
  return { W: p0.W, H: p0.H, ml: cl(x1 - 1), mr: cl(p0.W - x2 - 1), mt: cl(y1 - 2), mb: cl(42) };
}

function showResult(){
  const r = result, tables = r.blocks.filter(b => b.type === 'table').length, paras = r.blocks.filter(b => b.type === 'p' && !b.blank).length;
  const chars = docPlainText(r.blocks).replace(/\s/g, '').length;
  const empty = r.pages.filter(p => p.kind === 'empty').length;
  $('#stats').innerHTML =
    `<div><small>변환한 쪽</small><b>${r.pages.length}쪽</b></div>` +
    `<div><small>문단</small><b>${paras.toLocaleString()}개</b></div>` +
    `<div><small>표</small><b>${tables}개</b></div>` +
    `<div><small>글자 수</small><b>${chars.toLocaleString()}자</b></div>`;
  const notes = [];
  if (r.ocrPages) notes.push(`스캔 쪽 ${r.ocrPages}개는 글자 인식으로 변환했습니다` + (r.ocrPages - r.emptyOcr ? ` (평균 정확도 ${Math.round(r.conf)}%)` : '') + (r.emptyOcr ? ` · 글자를 찾지 못한 쪽 ${r.emptyOcr}개` : '') + '. 숫자·이름은 원본과 꼭 대조해 주세요.');
  if (empty) notes.push(`글자가 없는 쪽 ${empty}개는 비어 있습니다. 스캔본이면 '스캔 글자 인식'을 '항상'으로 바꿔 다시 변환하세요.`);
  if (r.removed) notes.push(`머리말·꼬리말·쪽번호 ${r.removed}줄을 뺐습니다.`);
  if (!chars) notes.push('읽을 수 있는 글자가 없습니다. 그림으로만 된 PDF라면 스캔 글자 인식을 켜 주세요.');
  $('#notes').innerHTML = notes.map(t => `<li>${esc(t)}</li>`).join('');
  $('#notes').classList.toggle('hidden', !notes.length);
  $('#resultCard').classList.remove('hidden');
  $('#savedMsg').innerHTML = `변환을 마쳤습니다. <b>'받기'</b>를 누르면 ${FMT_NAME[r.fmt]} 파일(${esc(fileName)}.${r.fmt})로 저장됩니다.`;
  $('#saveAgain').textContent = `${FMT_NAME[r.fmt]} 받기 (.${r.fmt})`;
  $('#hwpHint').classList.toggle('hidden', r.fmt !== 'hwpx');
  $('#preview').innerHTML = previewHtml(r.blocks);
  $('#resultCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function previewHtml(blocks){
  $('#preview').style.lineHeight = String(LINE_H);
  const k = Math.min(1.33, Math.max(0.9, ($('#preview').clientWidth || 600) / 520)); // 화면 폭에 맞춘 미리보기 배율
  const fam = f => /바탕|명조|궁서/.test(f || '') ? `'${f}','Noto Serif KR','Batang',serif` : `'${f || '맑은 고딕'}','Malgun Gothic','Noto Sans KR','Pretendard',sans-serif`;
  const pHtml = p => {
    const st = [`text-align:${{ J: 'justify', L: 'left', C: 'center', R: 'right' }[p.align || 'J']}`];
    if (p.ml) st.push(`padding-left:${(p.ml * k).toFixed(0)}px`);
    if (p.mr) st.push(`padding-right:${(p.mr * k).toFixed(0)}px`);
    if (p.fi) st.push(`text-indent:${(p.fi * k).toFixed(0)}px`);
    if (p.sb) st.push(`margin-top:${(p.sb * k).toFixed(0)}px`);
    return `<p style="${st.join(';')}">${p.runs.map(r => `<span style="font-size:${(r.sz * k).toFixed(1)}px;font-family:${fam(r.ff)}${r.b ? ';font-weight:700' : ''}">${esc(r.t)}</span>`).join('') || '&nbsp;'}</p>`;
  };
  let h = '';
  for (const b of blocks) {
    if (b.pb) h += '<hr class="pg">';
    if (b.type === 'p') { h += pHtml(b); continue; }
    const tot = b.cols.reduce((a, c) => a + c, 0);
    h += `<div class="tw"${b.x1 > 3 ? ` style="padding-left:${(b.x1 * k).toFixed(0)}px"` : ''}><table style="width:${(tot * k).toFixed(0)}px;max-width:100%"><colgroup>${b.cols.map(c => `<col style="width:${(c / tot * 100).toFixed(2)}%">`).join('')}</colgroup>`;
    b.rows.forEach((rh, r) => {
      h += `<tr style="height:${(rh * k).toFixed(0)}px">` + b.cells.filter(c => c.r === r).sort((x, y) => x.c - y.c).map(c => `<td${c.rs > 1 ? ` rowspan="${c.rs}"` : ''}${c.cs > 1 ? ` colspan="${c.cs}"` : ''} style="vertical-align:${c.va === 'T' ? 'top' : 'middle'}">${c.paras.map(pHtml).join('')}</td>`).join('') + '</tr>';
    });
    h += '</table></div>';
  }
  return h || '<p class="hint">변환된 내용이 없습니다.</p>';
}

/* ---- 이미지·파워포인트 변환 ---- */
let imgResults = [];
async function convertImages(){
  const o = opts(), list = parseRange(o.range, pdf.numPages);
  if (!list.length) { toast('페이지 범위를 확인해 주세요'); return; }
  busy = true; stopFlag = false;
  $('#convert').disabled = true; $('#stop').classList.remove('hidden');
  resetResult();
  const kind = o.fmt, pad = String(pdf.numPages).length;
  const pname = n => `${fileName}_${String(n).padStart(pad, '0')}쪽`;
  try {
    if (kind === 'long') {
      // 1) 쪽 크기 재기 → 2) 한 장 캔버스 크기 정하기 (휴대폰 한도: 약 1,600만 화소, 세로 32,000px)
      const sizes = [];
      for (const n of list) { const pg = await pdf.getPage(n), v = pg.getViewport({ scale: 1 }); sizes.push({ n, w: v.width, h: v.height }); pg.cleanup(); }
      const maxW = Math.max(...sizes.map(z => z.w));
      let W = Math.min(1600, Math.round(maxW * o.dpi / 72));
      const heightAt = w => sizes.reduce((a, z) => a + Math.round(z.h * w / z.w), 0);
      while (W > 200 && (W * heightAt(W) > 16e6 || heightAt(W) > 32000)) W = Math.floor(W * 0.95);
      if (W < 600) throw new Error(`쪽이 너무 많아 한 장에 담으면 글자가 읽히지 않습니다. '변환할 쪽'을 ${Math.max(1, Math.floor(list.length * W / 600))}쪽 정도씩 나눠서 만드세요`);
      const H = heightAt(W), big = document.createElement('canvas'); big.width = W; big.height = H;
      const ctx = big.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
      let y = 0;
      for (let i = 0; i < sizes.length; i++) {
        if (stopFlag) throw new Error('STOP');
        const z = sizes[i]; setStatus(`${z.n}쪽 그리는 중 (${i + 1}/${sizes.length})`, i / sizes.length * 100);
        const pg = await pdf.getPage(z.n), s = W / z.w, vp = pg.getViewport({ scale: s }), h = Math.round(z.h * s);
        const cv = document.createElement('canvas'); cv.width = W; cv.height = h;
        const c2 = cv.getContext('2d'); c2.fillStyle = '#fff'; c2.fillRect(0, 0, W, h);
        await pg.render({ canvasContext: c2, viewport: vp }).promise;
        ctx.drawImage(cv, 0, y); y += h; cv.width = cv.height = 0; pg.cleanup();
        if (i < sizes.length - 1) { ctx.fillStyle = '#d9d9d9'; ctx.fillRect(0, y - 1, W, 1); }
      }
      setStatus('그림 파일로 저장하는 중…', 99);
      const bytes = await canvasBytes(big, 'image/jpeg', 0.88); big.width = big.height = 0;
      imgResults = [{ name: `${fileName}_${list.length > 1 ? pagesLabel(list).replace(/, /g, '_') + '쪽' : list[0] + '쪽'}_긴이미지.jpg`, bytes, type: 'image/jpeg', note: `${W}×${H}px` }];
    } else {
      for (let i = 0; i < list.length; i++) {
        if (stopFlag) throw new Error('STOP');
        const n = list[i]; setStatus(`${n}쪽 그리는 중 (${i + 1}/${list.length})`, i / list.length * 100);
        const pg = await pdf.getPage(n), { cv, w, h } = await renderAtDpi(pg, o.dpi);
        const png = kind === 'png', bytes = await canvasBytes(cv, png ? 'image/png' : 'image/jpeg', 0.9);
        imgResults.push({ name: `${pname(n)}.${png ? 'png' : 'jpg'}`, bytes, type: png ? 'image/png' : 'image/jpeg', note: `${cv.width}×${cv.height}px` });
        cv.width = cv.height = 0; pg.cleanup();
        await new Promise(r => setTimeout(r));
      }
    }
    showImages(kind, list.length);
    setStatus('', null);
  } catch (e) {
    imgResults = [];
    if (e.message === 'STOP') setStatus('변환을 멈췄습니다.', null);
    else { console.error(e); setStatus('변환 중 문제가 생겼습니다: ' + (e.message || e), null); }
  } finally {
    busy = false; $('#convert').disabled = !canConvert(); $('#stop').classList.add('hidden');
  }
}
function showImages(kind, pages){
  const tot = imgResults.reduce((a, r) => a + r.bytes.length, 0);
  $('#imgOutInfo').textContent = kind === 'long' ? `${pages}쪽을 긴 이미지 한 장으로 이어 붙였습니다 (${mb(tot)}).`
    : `이미지 ${imgResults.length}장을 만들었습니다 (합계 ${mb(tot)}).`;
  $('#imgList').innerHTML = imgResults.map((r, i) => `<li>${/^image/.test(r.type) ? `<img alt="" data-i="${i}">` : ''}<span class="nm">${esc(r.name)}<small>${r.note} · ${mb(r.bytes.length)}</small></span><button type="button" class="ghost" data-i="${i}">받기</button></li>`).join('');
  // 미리보기 그림 (처음 30장까지)
  $('#imgList').querySelectorAll('img').forEach(im => { const r = imgResults[+im.dataset.i]; if (+im.dataset.i < 30) { im.src = URL.createObjectURL(new Blob([r.bytes], { type: r.type })); im.onload = () => URL.revokeObjectURL(im.src); } else im.remove(); });
  $('#imgZip').classList.toggle('hidden', imgResults.length < 2);
  $('#imgOut').classList.remove('hidden'); $('#imgOut').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
$('#imgList').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const r = imgResults[+b.dataset.i]; download(new Blob([r.bytes], { type: r.type }), r.name); });
$('#imgZip').addEventListener('click', () => imgResults.length && download(zipStore(imgResults.map(r => [r.name, r.bytes]), 'application/zip'), `${fileName}_이미지.zip`));

/* =========================================================
   이미지 → PDF·다른 이미지 (이 기기 안에서, 서버로 보내지 않음)
   ========================================================= */
const isImg = f => /^image\//i.test(f.type) || /\.(jpe?g|png|webp|gif|bmp|heic|heif|avif)$/i.test(f.name);
let iFiles = [], iResults = [], iBusy = false, imgRoute = null;
function routeFiles(list){
  const all = [...(list || [])]; if (!all.length) return;
  const imgs = all.filter(isImg), pdfs = all.filter(isPdf);
  if (imgs.length) { if (pdfs.length) toast('PDF와 이미지는 따로 넣어 주세요. 이미지만 넣었습니다'); addImages(imgs); return; }
  if (pdfs.length) { iFiles = []; iShow(false); openFile(pdfs[0]); if (pdfs.length > 1) toast('PDF는 한 번에 한 개씩 바꿉니다. 여러 PDF를 하나로 만들려면 「PDF 합치기」를 쓰세요'); return; }
  toast('PDF나 이미지 파일만 넣을 수 있습니다');
}
function iShow(on){
  $('#iCard').classList.toggle('hidden', !on); if (!on) $('#iOut').classList.add('hidden');
  if (on) ['#fileCard', '#resultCard', '#imgOut'].forEach(id => { const e = $(id); if (e) e.classList.add('hidden'); });
}
function imgFrom(blob){
  return new Promise((ok, no) => { const url = URL.createObjectURL(blob), im = new Image();
    im.onload = () => ok({ im, url }); im.onerror = () => { URL.revokeObjectURL(url); no(new Error('이미지를 열지 못했습니다')); }; im.src = url; });
}
let heicP = null;
function loadHeic(){ // 아이폰 HEIC 사진: 브라우저가 못 열면 이 기기 안에서 JPG로 바꿔 씀 (사진은 서버로 가지 않음)
  return heicP || (heicP = new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/heic2any@0.0.4/dist/heic2any.min.js';
    s.onload = () => ok(window.heic2any); s.onerror = () => { heicP = null; no(new Error('HEIC 변환 도구를 불러오지 못했습니다 (인터넷 연결 확인)')); }; document.head.appendChild(s); }));
}
async function decodeImg(f){
  try { return await imgFrom(f); }
  catch (e) {
    if (!/heic|heif/i.test(f.name + f.type)) throw e;
    const h2a = await loadHeic(); let out = await h2a({ blob: f, toType: 'image/jpeg', quality: 0.95 }); if (Array.isArray(out)) out = out[0];
    return imgFrom(out);
  }
}
async function addImages(list){
  if (busy || iBusy) return;
  iShow(true);
  for (const f of list) {
    try { const { im, url } = await decodeImg(f); iFiles.push({ id: Math.random().toString(36).slice(2), f, name: f.name, size: f.size, w: im.naturalWidth, h: im.naturalHeight, im, url }); }
    catch (e) { toast(`${f.name}: ${e.message}`); }
  }
  if (!iFiles.length) iShow(false);
  iRender();
}
function iRender(){
  $('#iOut').classList.add('hidden'); iResults = [];
  $('#iCount').textContent = iFiles.length ? `${iFiles.length}장` : '';
  $('#iList').innerHTML = iFiles.map((m, i) => `<li><b>${i + 1}</b><img src="${m.url}" alt=""><span class="nm">${esc(m.name)}<small>${m.w}×${m.h} · ${mb(m.size)}</small></span>
    <button type="button" class="ghost" data-a="up" data-i="${i}" aria-label="위로" ${i ? '' : 'disabled'}>위</button><button type="button" class="ghost" data-a="dn" data-i="${i}" aria-label="아래로" ${i < iFiles.length - 1 ? '' : 'disabled'}>아래</button><button type="button" class="ghost" data-a="del" data-i="${i}">빼기</button></li>`).join('');
  if (!iFiles.length) iShow(false);
  iOpts();
}
function iFmt(){ const r = $('input[name=ifmt]:checked'); return r ? r.value : ''; }
const DOCF = ['hwpx', 'docx', 'xlsx', 'pptx', 'txt'];
function iOpts(){
  const f = iFmt(), doc = DOCF.includes(f);
  $('#iPdfOpts').classList.toggle('hidden', !/^pdf/.test(f)); $('#iImgOpts').classList.toggle('hidden', !f || /^pdf/.test(f) || doc);
  $('#iDocOpts').classList.toggle('hidden', !doc);
  if (doc) {
    const sel = $('#iDocMode'), both = sel.querySelector('[value=both]'), pic = sel.querySelector('[value=pic]');
    both.disabled = !['hwpx', 'docx'].includes(f); pic.disabled = f === 'txt';
    if (sel.selectedOptions[0].disabled) sel.value = f === 'txt' ? 'ocr' : 'pic';
    if (iOpts.last !== f) { sel.value = f === 'txt' ? 'ocr' : ['hwpx', 'docx'].includes(f) ? 'both' : 'pic'; iOpts.last = f; }
    $('#iDocHint').textContent = sel.value === 'pic' ? (f === 'pptx' ? '사진마다 슬라이드 한 장에 꽉 차게 넣습니다.' : f === 'xlsx' ? '사진마다 시트 한 개에 넣습니다.' : '사진마다 한 쪽(A4)에 맞춰 넣습니다.')
      : '처음 한 번 글자 인식기(약 7MB)를 받습니다. 인쇄된 글자는 잘 읽고, 손글씨·작은 글자·지도·그림 속 글자는 틀릴 수 있습니다. 사진 한 장에 수십 초 걸릴 수 있습니다.';
  }
  $('#iGo').disabled = !iFiles.length || !f;
  $('#iMsg').textContent = !f ? '바꿀 형식을 먼저 고르세요.' : '';
}
$('#iFmtGroup').addEventListener('change', () => { iOpts(); $('#iOut').classList.add('hidden'); if (!busy && !iBusy) resetResult(); });
$('#iDocMode').addEventListener('change', () => { iOpts(); $('#iOut').classList.add('hidden'); });
$('#iCard').addEventListener('change', e => { if (e.target.tagName === 'SELECT') $('#iOut').classList.add('hidden'); });
$('#iList').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const i = +b.dataset.i;
  if (b.dataset.a === 'del') { URL.revokeObjectURL(iFiles[i].url); iFiles.splice(i, 1); }
  else { const j = b.dataset.a === 'up' ? i - 1 : i + 1; [iFiles[i], iFiles[j]] = [iFiles[j], iFiles[i]]; }
  iRender();
});
$('#iSort').addEventListener('click', () => { iFiles.sort((a, b) => a.name.localeCompare(b.name, 'ko', { numeric: true })); iRender(); });
$('#iClear').addEventListener('click', () => { iFiles.forEach(m => URL.revokeObjectURL(m.url)); iFiles = []; iRender(); });
// 이미지를 캔버스에 그려 원하는 형식으로 (사진 방향 정보는 브라우저가 그릴 때 반영)
function drawTo(m, max, mime, q, white){
  let w = m.w, h = m.h; if (max && Math.max(w, h) > max) { const k = max / Math.max(w, h); w = Math.round(w * k); h = Math.round(h * k); }
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  if (white) { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); }
  g.imageSmoothingQuality = 'high'; g.drawImage(m.im, 0, 0, w, h);
  return new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('이미지를 만들지 못했습니다')), mime, q));
}
const baseName = n => n.replace(/\.[^.]+$/, '');
async function imgPdf(Lib, items){
  const doc = await Lib.PDFDocument.create(), mm = 72 / 25.4;
  const qual = $('#iQual').value, max = { hi: 0, mid: 2400, lo: 1600 }[qual], q = { hi: 0.92, mid: 0.82, lo: 0.7 }[qual];
  const size = $('#iPage').value, orient = $('#iOrient').value, mar = (+$('#iMargin').value) * mm;
  for (const m of items) {
    const png = /png|gif/i.test(m.f.type) && qual === 'hi'; // 그림·투명 배경은 PNG로 선명하게, 사진은 JPG로 작게
    const blob = await drawTo(m, max, png ? 'image/png' : 'image/jpeg', q, !png);
    const bytes = new Uint8Array(await blob.arrayBuffer()), img = png ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
    let pw, ph;
    if (size === 'fit') { pw = m.w * 0.75 + mar * 2; ph = m.h * 0.75 + mar * 2; } // 96dpi 기준 원래 크기
    else { const [a, b] = size === 'letter' ? [612, 792] : [595.28, 841.89]; const land = orient === 'l' || (orient === 'auto' && m.w > m.h); pw = land ? b : a; ph = land ? a : b; }
    const page = doc.addPage([pw, ph]), aw = pw - mar * 2, ah = ph - mar * 2, k = Math.min(aw / m.w, ah / m.h), dw = m.w * k, dh = m.h * k;
    page.drawImage(img, { x: (pw - dw) / 2, y: (ph - dh) / 2, width: dw, height: dh });
  }
  doc.setTitle(baseName(items[0].name)); doc.setProducer('일상툴'); doc.setCreator('일상툴 PDF 도구');
  return new Blob([await doc.save()], { type: 'application/pdf' });
}
// 문서에 넣을 사진: 사진은 JPG, 그림·투명 배경은 PNG (긴 쪽 최대 3000px)
async function picBytes(m){
  const png = /png|gif/i.test(m.f.type), b = await drawTo(m, 3000, png ? 'image/png' : 'image/jpeg', 0.9, !png);
  const k = Math.min(1, 3000 / Math.max(m.w, m.h));
  return { bytes: new Uint8Array(await b.arrayBuffer()), ext: png ? 'png' : 'jpg', w: Math.round(m.w * k), h: Math.round(m.h * k) };
}
async function iDoc(f){
  const mode = f === 'txt' ? 'ocr' : $('#iDocMode').value, title = baseName(iFiles[0].name), nm = iFiles.length > 1 ? title + `_외${iFiles.length - 1}장` : title;
  if (mode === 'pic') {
    const pics = []; for (const [k, m] of iFiles.entries()) { $('#iMsg').textContent = `사진 넣는 중… ${k + 1}/${iFiles.length}`; pics.push(await picBytes(m)); }
    const land = pics.filter(p => p.w > p.h).length > pics.length / 2, A = [595.28, 841.89], page = { W: land ? A[1] : A[0], H: land ? A[0] : A[1], ml: 42.5, mr: 42.5, mt: 42.5, mb: 42.5, lineH: 1.6 };
    const blocks = pics.map((p, i) => ({ type: 'pic', ...p, pb: i > 0 }));
    const blob = f === 'hwpx' ? makeHwpx(blocks, title, page) : f === 'docx' ? makeDocx(blocks, title, page) : f === 'pptx' ? makePicPptx(pics, title) : makePicXlsx(pics, title);
    iResults.push({ name: nm + '.' + f, blob, pages: pics.length });
    return true;
  }
  // 글자 인식: 사진을 PDF로 묶어 PDF 변환과 같은 과정으로 (스캔 글자 인식 → 문서)
  $('#iMsg').textContent = '사진을 묶는 중…';
  const Lib = await loadPdfLib(), keep = { page: $('#iPage').value, orient: $('#iOrient').value, mar: $('#iMargin').value, q: $('#iQual').value };
  $('#iPage').value = 'a4'; $('#iOrient').value = 'auto'; $('#iMargin').value = '0'; $('#iQual').value = 'hi';
  let pdfBlob; try { pdfBlob = await imgPdf(Lib, iFiles); } finally { $('#iPage').value = keep.page; $('#iOrient').value = keep.orient; $('#iMargin').value = keep.mar; $('#iQual').value = keep.q; }
  const pics = []; if (mode === 'both') for (const m of iFiles) pics.push(await picBytes(m));
  imgRoute = { pics: mode === 'both' ? pics : null };
  await openFile(new File([pdfBlob], nm + '.pdf', { type: 'application/pdf' }));
  $('#fileCard').classList.add('hidden');
  if (!pdf) throw new Error('사진을 읽지 못했습니다');
  const r = $(`#fmtGroup input[value="${f}"]`); r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true }));
  const prev = { ocr: $('#optOcr').value, strip: $('#optStrip').checked, br: $('#optBreak').checked };
  $('#optOcr').value = 'always'; $('#optRange').value = ''; $('#optStrip').checked = false; $('#optBreak').checked = true; // 사진마다 새 쪽, 머리말 지우기 끔
  $('#iStop').classList.remove('hidden');
  try { await convert(); }
  finally { $('#optOcr').value = prev.ocr; $('#optStrip').checked = prev.strip; $('#optBreak').checked = prev.br; $('#iStop').classList.add('hidden'); $('#fileCard').classList.add('hidden'); imgRoute = null; }
  if (!result) throw new Error($('#status').textContent || '변환하지 못했습니다');
  $('#iMsg').textContent = `다 됐습니다. 아래 결과에서 받기를 누르세요.` + (result.ocrPages - result.emptyOcr ? ` (글자 인식 정확도 약 ${Math.round(result.conf)}%)` : '') + (result.emptyOcr ? ` · 글자가 없는 사진 ${result.emptyOcr}장` : '');
  $('#resultCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
  return false;
}
$('#iStop').addEventListener('click', () => { stopFlag = true; if (ocr) { ocr.stop(); ocr = null; } $('#iMsg').textContent = '멈추는 중…'; });
$('#iGo').addEventListener('click', async () => {
  const f = iFmt(); if (!f || !iFiles.length || iBusy || busy) return;
  iBusy = true; $('#iGo').disabled = true; iResults = []; $('#iOut').classList.add('hidden'); resetResult();
  try {
    if (DOCF.includes(f)) {
      if (!(await iDoc(f))) { iBusy = false; $('#iGo').disabled = false; return; }
    } else if (/^pdf/.test(f)) {
      $('#iMsg').textContent = 'PDF 만드는 중…';
      const Lib = await loadPdfLib();
      if (f === 'pdf') iResults.push({ name: (iFiles.length > 1 ? baseName(iFiles[0].name) + `_외${iFiles.length - 1}장` : baseName(iFiles[0].name)) + '.pdf', blob: await imgPdf(Lib, iFiles), pages: iFiles.length });
      else for (const [k, m] of iFiles.entries()) { $('#iMsg').textContent = `PDF 만드는 중… ${k + 1}/${iFiles.length}`; iResults.push({ name: baseName(m.name) + '.pdf', blob: await imgPdf(Lib, [m]), pages: 1 }); }
    } else {
      const mime = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }[f], max = +$('#iMax').value, q = +$('#iJq').value;
      for (const [k, m] of iFiles.entries()) {
        $('#iMsg').textContent = `바꾸는 중… ${k + 1}/${iFiles.length}`;
        const b = await drawTo(m, max, mime, q, f === 'jpg');
        if (f === 'webp' && b.type !== 'image/webp') throw new Error('이 브라우저는 WEBP 저장을 지원하지 않습니다. JPG나 PNG를 고르세요');
        iResults.push({ name: baseName(m.name) + '.' + f, blob: b });
      }
    }
    $('#iResult').innerHTML = iResults.map((r, i) => `<li><span class="nm">${esc(r.name)}<small>${r.pages ? r.pages + '쪽 · ' : ''}${mb(r.blob.size)}</small></span><button type="button" data-i="${i}">받기</button></li>`).join('');
    $('#iZip').classList.toggle('hidden', iResults.length < 2);
    $('#iOut').classList.remove('hidden'); $('#iMsg').textContent = '다 됐습니다. 받기를 누르세요.';
    $('#iOut').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (e) { console.error(e); imgRoute = null; $('#iStop').classList.add('hidden'); $('#iMsg').textContent = ''; toast(e.message || '변환하지 못했습니다'); }
  iBusy = false; $('#iGo').disabled = false;
});
$('#iResult').addEventListener('click', e => { const b = e.target.closest('button[data-i]'); if (b) { const r = iResults[+b.dataset.i]; download(r.blob, r.name); } });
$('#iZip').addEventListener('click', async () => { if (iResults.length < 2) return; const ent = []; for (const r of iResults) ent.push([r.name, new Uint8Array(await r.blob.arrayBuffer())]); download(zipStore(ent, 'application/zip'), baseName(iFiles[0].name) + '_변환.zip'); });

/* ---- 이벤트 ---- */
const drop = $('#drop');
$('#file').addEventListener('change', e => { routeFiles(e.target.files); e.target.value = ''; });
['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', e => routeFiles(e.dataTransfer.files));
drop.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#file').click(); } });
$('#convert').addEventListener('click', convert);
$('#stop').addEventListener('click', () => { stopFlag = true; if (ocr) { ocr.stop(); ocr = null; } setStatus('멈추는 중…', 0); });
function saveAs(f){
  if (!result) return;
  if (f === 'hwpx') download(makeHwpx(result.blocks, fileName, result.page), fileName + '.hwpx');
  else if (f === 'docx') download(makeDocx(result.blocks, fileName, result.page), fileName + '.docx');
  else if (f === 'pptx') download(makePptx(result.pages.map(p => ({ W: p.W, H: p.H, blocks: p.blocks })), fileName, result.page && result.page.lineH), fileName + '.pptx');
  else if (f === 'xlsx') { const x = makeXlsx(result.blocks, fileName, result.page); download(x.blob, fileName + '.xlsx'); if (x.sheets.length > 1) toast(`엑셀 시트 ${x.sheets.length}개: ${x.sheets.join(', ')}`); }
  else if (f === 'txt') download(new Blob(['\ufeff' + docPlainText(result.blocks)], { type: 'text/plain;charset=utf-8' }), fileName + '.txt');
}
$('#saveAgain').addEventListener('click', () => result && saveAs(result.fmt));
$('#copyTxt').addEventListener('click', () => result && copy(docPlainText(result.blocks)));

/* =========================================================
   PDF 나누기·합치기 (pdf-lib, 이 기기 안에서)
   ========================================================= */
bindTabs($('#modes'));
let pdfLibP = null;
function loadPdfLib(){
  return pdfLibP || (pdfLibP = new Promise((ok, no) => {
    if (window.PDFLib) return ok(window.PDFLib);
    const s = document.createElement('script'); s.src = VENDOR + 'pdf-lib/pdf-lib.min.js';
    s.onload = () => ok(window.PDFLib); s.onerror = () => { pdfLibP = null; no(new Error('PDF 도구를 불러오지 못했습니다')); };
    document.head.appendChild(s);
  }));
}
// 적은 순서 그대로 (같은 쪽을 두 번 적어도 그대로)
function parseOrder(s, n){
  const out = [];
  String(s || '').split(/[,\s]+/).filter(Boolean).forEach(p => {
    const m = p.match(/^(\d+)(?:[-~](\d+))?$/); if (!m) return;
    const a = +m[1], b = m[2] ? +m[2] : a, step = a <= b ? 1 : -1;
    for (let i = a; step > 0 ? i <= b : i >= b; i += step) if (i >= 1 && i <= n) out.push(i);
  });
  return out;
}
const isPdf = f => /pdf$/i.test(f.type) || /\.pdf$/i.test(f.name);
const mb = b => b < 102400 ? Math.max(1, Math.round(b / 1024)) + 'KB' : (b / 1048576).toFixed(1) + 'MB';
const pagesLabel = list => { // [1,2,3,5] → "1-3, 5"
  const out = []; let a = list[0], prev = list[0];
  for (let i = 1; i <= list.length; i++) { const c = list[i]; if (c === prev + 1) { prev = c; continue; } out.push(a === prev ? `${a}` : `${a}-${prev}`); a = prev = c; }
  return out.join(', ');
};
async function loadForEdit(f){
  const L = await loadPdfLib(), bytes = new Uint8Array(await f.arrayBuffer());
  let doc;
  try { doc = await PdfUnlock.load(L, bytes, t => askPw(f.name, t)); }
  catch (e) { console.error(e); throw new Error(e.message === 'UNSUPPORTED' ? '표준이 아닌 보안 방식(인증서·DRM)이라 풀 수 없습니다' : '손상됐거나 PDF가 아닌 파일입니다'); }
  if (!doc) throw new Error('암호를 넣지 않아 열지 않았습니다');
  return doc;
}
/* 여는 암호 묻기 (틀리면 다시) */
function askPw(name, tries){
  return new Promise(ok => {
    const box = $('#pwAsk'), inp = $('#pwAskIn');
    $('#pwAskMsg').textContent = tries ? '암호가 맞지 않습니다. 다시 넣어 주세요.' : `${name} 은(는) 여는 암호가 걸려 있습니다.`;
    inp.value = ''; box.classList.remove('hidden'); setTimeout(() => inp.focus(), 50);
    const done = v => { box.classList.add('hidden'); $('#pwAskOk').onclick = $('#pwAskNo').onclick = inp.onkeydown = null; ok(v); };
    $('#pwAskOk').onclick = () => done(inp.value);
    $('#pwAskNo').onclick = () => done(null);
    inp.onkeydown = e => { if (e.key === 'Enter') done(inp.value); if (e.key === 'Escape') done(null); };
  });
}
async function buildPdf(parts){ // parts: [[doc, [쪽번호…]]]
  const { PDFDocument } = await loadPdfLib(), out = await PDFDocument.create();
  for (const [doc, list] of parts) (await out.copyPages(doc, list.map(n => n - 1))).forEach(p => out.addPage(p));
  return out.save();
}

/* ---- 나누기 ---- */
let sDoc = null, sName = '', sResults = [];
async function sOpen(f){
  if (!f) return; if (!isPdf(f)) { toast('PDF 파일만 넣을 수 있습니다'); return; }
  $('#sCard').classList.remove('hidden'); $('#sOut').classList.add('hidden'); $('#sInfo').textContent = '불러오는 중…'; $('#sGo').disabled = true;
  try {
    sDoc = await loadForEdit(f); sName = f.name.replace(/\.pdf$/i, '');
    $('#sInfo').innerHTML = `<b>${esc(f.name)}</b> · ${sDoc.getPageCount()}쪽 · ${mb(f.size)}` + (sDoc.unlocked ? ' · <b>보안을 풀었습니다</b> (나눈 파일에는 보안이 없습니다)' : '');
    $('#sGo').disabled = false; sPlan();
  } catch (e) { sDoc = null; $('#sInfo').textContent = e.message; }
}
function sGroups(){
  if (!sDoc) return [];
  const n = sDoc.getPageCount(), way = radio('sway');
  if (way === 'each') return Array.from({ length: n }, (_, i) => [i + 1]);
  if (way === 'every') { const k = Math.max(1, Math.floor(+val('sEvery') || 1)), g = []; for (let i = 1; i <= n; i += k) g.push(Array.from({ length: Math.min(k, n - i + 1) }, (_, j) => i + j)); return g; }
  if (way === 'ranges') return val('sRanges').split(',').map(p => parseOrder(p, n)).filter(g => g.length);
  const g = parseOrder(val('sPick'), n); return g.length ? [g] : [];
}
function sPlan(){
  const way = radio('sway');
  $('#sRangesBox').classList.toggle('hidden', way !== 'ranges'); $('#sEveryBox').classList.toggle('hidden', way !== 'every'); $('#sPickBox').classList.toggle('hidden', way !== 'pick');
  if (!sDoc) return;
  const g = sGroups();
  $('#sPlan').textContent = !g.length ? '쪽 번호를 적어 주세요.' : `PDF ${g.length}개가 만들어집니다: ` + g.slice(0, 6).map(x => pagesLabel(x) + '쪽').join(' / ') + (g.length > 6 ? ` 외 ${g.length - 6}개` : '');
  $('#sGo').disabled = !g.length;
}
$('#sWay').addEventListener('change', sPlan); ['sRanges', 'sEvery', 'sPick'].forEach(id => $('#' + id).addEventListener('input', sPlan));
$('#sGo').addEventListener('click', async () => {
  const g = sGroups(); if (!g.length) return;
  const btn = $('#sGo'); btn.disabled = true; sResults = [];
  try {
    for (let i = 0; i < g.length; i++) {
      btn.textContent = `나누는 중 ${i + 1}/${g.length}`;
      const bytes = await buildPdf([[sDoc, g[i]]]);
      sResults.push({ name: `${sName}_${pagesLabel(g[i]).replace(/, /g, '_')}쪽.pdf`, bytes, pages: g[i].length });
      await new Promise(r => setTimeout(r));
    }
    $('#sOutInfo').textContent = `PDF ${sResults.length}개를 만들었습니다 (합계 ${mb(sResults.reduce((a, r) => a + r.bytes.length, 0))}).`;
    $('#sList').innerHTML = sResults.map((r, i) => `<li><span class="nm">${esc(r.name)}<small>${r.pages}쪽 · ${mb(r.bytes.length)}</small></span><button type="button" class="ghost" data-i="${i}">받기</button></li>`).join('');
    $('#sZip').classList.toggle('hidden', sResults.length < 2);
    $('#sOut').classList.remove('hidden'); $('#sOut').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (e) { console.error(e); toast('나누는 중 문제가 생겼습니다: ' + (e.message || e)); }
  btn.textContent = '나누기'; btn.disabled = false;
});
$('#sList').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const r = sResults[+b.dataset.i]; download(new Blob([r.bytes], { type: 'application/pdf' }), r.name); });
$('#sZip').addEventListener('click', () => sResults.length && download(zipStore(sResults.map(r => [r.name, r.bytes]), 'application/zip'), sName + '_나눔.zip'));
$('#sFile').addEventListener('change', e => { sOpen(e.target.files[0]); e.target.value = ''; });

/* ---- 합치기 ---- */
const mFiles = [];
let mDone = null;
$('#mResult').addEventListener('click', e => { if (e.target.closest('button') && mDone) download(new Blob([mDone.bytes], { type: 'application/pdf' }), mDone.name); });
async function mAdd(files){
  const list = [...files].filter(isPdf); if (!list.length) { toast('PDF 파일만 넣을 수 있습니다'); return; }
  $('#mCard').classList.remove('hidden');
  for (const f of list) {
    try { const doc = await loadForEdit(f); mFiles.push({ name: f.name, size: f.size, doc, n: doc.getPageCount(), range: '', unlocked: doc.unlocked }); }
    catch (e) { toast(`${f.name}: ${e.message}`); }
  }
  mRender();
}
function mRender(){
  $('#mOut').classList.add('hidden'); mDone = null;
  $('#mList').innerHTML = mFiles.map((m, i) => `<li><b>${i + 1}</b><span class="nm">${esc(m.name)}<small>${m.n}쪽 · ${mb(m.size)}${m.unlocked ? ' · 보안 풂' : ''}</small></span>
    <input type="text" data-i="${i}" value="${esc(m.range)}" placeholder="전체" aria-label="${i + 1}번 파일에서 넣을 쪽" inputmode="numeric">
    <button type="button" class="ghost" data-a="up" data-i="${i}" aria-label="위로" ${i ? '' : 'disabled'}>위</button><button type="button" class="ghost" data-a="dn" data-i="${i}" aria-label="아래로" ${i < mFiles.length - 1 ? '' : 'disabled'}>아래</button><button type="button" class="ghost" data-a="del" data-i="${i}">빼기</button></li>`).join('');
  mInfo();
  $('#mCard').classList.toggle('hidden', !mFiles.length);
}
function mPages(m){ return m.range.trim() ? parseOrder(m.range, m.n) : Array.from({ length: m.n }, (_, i) => i + 1); }
function mInfo(){
  const tot = mFiles.reduce((a, m) => a + mPages(m).length, 0), bad = mFiles.filter(m => m.range.trim() && !mPages(m).length).length;
  $('#mInfo').textContent = mFiles.length < 2 ? 'PDF를 2개 이상 넣어 주세요. (1개만 넣으면 고른 쪽만 뽑아 새 파일로 만듭니다)' : `PDF ${mFiles.length}개, 모두 ${tot}쪽을 합칩니다.` + (bad ? ` 쪽 번호가 맞지 않는 파일 ${bad}개는 빠집니다.` : '');
  $('#mGo').disabled = !tot;
}
$('#mList').addEventListener('input', e => { if (e.target.dataset.i != null) { mFiles[+e.target.dataset.i].range = e.target.value; mInfo(); } });
$('#mList').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const i = +b.dataset.i;
  if (b.dataset.a === 'del') mFiles.splice(i, 1);
  else { const j = b.dataset.a === 'up' ? i - 1 : i + 1; [mFiles[i], mFiles[j]] = [mFiles[j], mFiles[i]]; }
  mRender();
});
$('#mGo').addEventListener('click', async () => {
  const parts = mFiles.map(m => [m.doc, mPages(m)]).filter(p => p[1].length); if (!parts.length) return;
  const btn = $('#mGo'); btn.disabled = true; btn.textContent = '합치는 중…';
  try {
    const bytes = await buildPdf(parts), name = (val('mName').trim() || '합친문서').replace(/[\\/:*?"<>|]/g, '_');
    mDone = { bytes, name: name + '.pdf' };
    $('#mResult').innerHTML = `<li><span class="nm">${esc(mDone.name)}<small>${parts.reduce((a, p) => a + p[1].length, 0)}쪽 · ${mb(bytes.length)}</small></span><button type="button">받기</button></li>`;
    $('#mOut').classList.remove('hidden'); $('#mOut').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (e) { console.error(e); toast('합치는 중 문제가 생겼습니다: ' + (e.message || e)); }
  btn.textContent = '합치기'; btn.disabled = false;
});
$('#mClear').addEventListener('click', () => { mFiles.length = 0; mRender(); });
$('#mFile').addEventListener('change', e => { mAdd(e.target.files); e.target.value = ''; });
[['sDrop', 'sFile', f => sOpen(f[0])], ['mDrop', 'mFile', f => mAdd(f)]].forEach(([d, inp, fn]) => {
  const el = $('#' + d);
  ['dragenter', 'dragover'].forEach(ev => el.addEventListener(ev, e => { e.preventDefault(); el.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(ev => el.addEventListener(ev, e => { e.preventDefault(); el.classList.remove('over'); }));
  el.addEventListener('drop', e => fn(e.dataTransfer.files));
  el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#' + inp).click(); } });
});

/* =========================================================
   PDF 편집: 쪽 회전·순서·삭제 + 원본 글자 고치기·영역 옮기기·글자·가리기·형광펜·도장·서명 (이 기기 안에서)
   - 넣은 것의 위치는 PDF 좌표로 기억 → 쪽을 돌려도 종이에 붙은 것처럼 함께 돈다
   - 원본에서 나온 것(고친 글자·옮긴 영역)은 cover(원래 자리를 덮는 흰 상자)를 함께 가진다
   ========================================================= */
const E = { doc: null, js: null, name: '', pages: [], cur: -1, tool: 'select', sel: null, view: null, lines: [], orig: null, picking: false, hist: [], boxColor: '#ffffff', boxPick: false };
const effRot = p => (p.orig + p.rot) % 360;
const FALLBACK = '"Malgun Gothic","Apple SD Gothic Neo","Noto Sans KR",sans-serif';
// 무료(오픈 폰트 라이선스) 한글 글씨체: Google Fonts에서 고른 것만 그때그때 받음
const FONTS = [
  ['기본 고딕', [['sys-sans', '기기 기본 고딕 (맑은 고딕 등)', null], ['Noto Sans KR', '본고딕 (Noto Sans KR)'], ['Nanum Gothic', '나눔고딕'], ['Gothic A1', '고딕 A1'], ['IBM Plex Sans KR', 'IBM Plex Sans KR'], ['Gowun Dodum', '고운돋움'], ['Sunflower', '해바라기'], ['Orbit', '오르빗'], ['Nanum Gothic Coding', '나눔고딕코딩']]],
  ['명조·바탕', [['sys-serif', '기기 기본 바탕 (바탕 등)', null], ['Noto Serif KR', '본명조 (Noto Serif KR)'], ['Nanum Myeongjo', '나눔명조'], ['Gowun Batang', '고운바탕'], ['Hahmlet', '함렛'], ['Song Myung', '송명'], ['Diphylleia', '디필레이아']]],
  ['제목용', [['Black Han Sans', '검은고딕'], ['Do Hyeon', '도현'], ['Jua', '주아'], ['Dongle', '동글'], ['Gugi', '구기'], ['Bagel Fat One', '베이글'], ['Gasoek One', '가석'], ['Black And White Picture', '흑백사진'], ['Moirai One', '모이라이'], ['Grandiflora One', '그랜디플로라'], ['Kirang Haerang', '기랑해랑'], ['Yeon Sung', '연성'], ['Stylish', '스타일리시']]],
  ['손글씨', [['Nanum Pen Script', '나눔손글씨 펜'], ['Nanum Brush Script', '나눔손글씨 붓'], ['Gaegu', '개구'], ['Hi Melody', '하이멜로디'], ['Gamja Flower', '감자꽃'], ['Poor Story', '푸어스토리'], ['Cute Font', '귀여운'], ['Single Day', '싱글데이'], ['Dokdo', '독도'], ['East Sea Dokdo', '동해독도']]]
];
const fontCss = id => id === 'sys-sans' ? FALLBACK : id === 'sys-serif' ? '"Batang","AppleMyungjo","Noto Serif KR",serif' : `"${id}",${FALLBACK}`;
$('#eFont').innerHTML = FONTS.map(([g, L]) => `<optgroup label="${g}">` + L.map(([v, n]) => `<option value="${v}">${n}</option>`).join('') + '</optgroup>').join('');
const fontLoaded = {};
async function ensureFont(id, weight){
  if (id.startsWith('sys-')) return true;
  if (!fontLoaded[id]) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=' + id.replace(/ /g, '+') + ':wght@400;700&display=swap'; document.head.appendChild(l); fontLoaded[id] = new Promise(ok => { l.onload = ok; l.onerror = ok; }); }
  await fontLoaded[id];
  try { await Promise.race([document.fonts.load(`${weight} 40px "${id}"`, '가나다Ag'), new Promise(r => setTimeout(r, 5000))]); } catch (_) {}
  return document.fonts.check(`${weight} 40px "${id}"`, '가');
}
const SW = ['#111111', '#555555', '#999999', '#ffffff', '#c8102e', '#e8590c', '#f2b705', '#2b8a3e', '#0b7285', '#1f4fbf', '#5f3dc4', '#a61e4d', '#7a4b2a', '#0a3d62'];
$('#eSw').innerHTML = SW.map(c => `<button type="button" data-c="${c}" style="background:${c}" aria-label="색 ${c}" title="${c}"></button>`).join('');
const BSW = ['#ffffff', '#000000', '#808080', '#d9d9d9', '#fff7e0', '#e8f0fe', '#c00000', '#1f4e9a'];
$('#eBoxSw').innerHTML = BSW.map(c => `<button type="button" data-c="${c}" style="background:${c}" aria-label="가리기 색 ${c}" title="${c}"></button>`).join('');
function setBoxColor(c){ E.boxColor = c; $('#eBoxColor').value = c; $('#eBoxHex').textContent = c; $$('#eBoxSw button').forEach(b => b.classList.toggle('on', b.dataset.c === c)); }
// 「원본 고치기」로 고른 가리기 상자가 있으면 그 상자 색을 바꿈 (가리기 도구에서는 다음에 그릴 상자 색만 정함)
function eApplyBox(){ const p = E.pages[E.cur]; if (!p || E.sel == null || E.tool === 'white') return; const o = p.ov[E.sel]; if (!o || o.t !== 'white' || o.kind === 'erase' || (o.color || '#ffffff') === E.boxColor) return; ePush(); o.color = E.boxColor; eChanged(); }
// 바탕색 뽑기: 누른 자리 둘레 점들의 가장 흔한 색 (글자 색이 아니라 바탕)
function eBgAt(px, py){
  const c = $('#eCanvas').getContext('2d'), r = 4, d = c.getImageData(Math.max(0, Math.round(px * E.dpr) - r), Math.max(0, Math.round(py * E.dpr) - r), r * 2 + 1, r * 2 + 1).data, cnt = {};
  let best = '#ffffff', n = 0;
  for (let i = 0; i < d.length; i += 4) { const k = '#' + [d[i], d[i + 1], d[i + 2]].map(v => (v & 0xF8).toString(16).padStart(2, '0')).join(''); cnt[k] = (cnt[k] || 0) + 1; if (cnt[k] > n) { n = cnt[k]; best = '#' + [d[i], d[i + 1], d[i + 2]].map(v => v.toString(16).padStart(2, '0')).join(''); } }
  return best;
}
function setColor(c){ $('#eColor').value = c; $('#eHex').textContent = c; $$('#eSw button').forEach(b => b.classList.toggle('on', b.dataset.c === c)); }
setColor('#111111');

async function eOpen(f){
  if (!f) return; if (!isPdf(f)) { toast('PDF 파일만 넣을 수 있습니다'); return; }
  $('#eCard').classList.remove('hidden'); $('#eEditor').classList.add('hidden'); $('#eSave').classList.add('hidden');
  $('#eInfo').textContent = '불러오는 중…'; $('#eThumbs').innerHTML = '';
  try {
    E.doc = await loadForEdit(f);
    const lib = await loadPdfjs(), bytes = await E.doc.save();
    if (E.js) E.js.destroy();
    E.js = await lib.getDocument({ data: bytes, cMapUrl: VENDOR + 'pdfjs/cmaps/', cMapPacked: true, standardFontDataUrl: VENDOR + 'pdfjs/standard_fonts/', isEvalSupported: false }).promise;
    E.name = f.name.replace(/\.pdf$/i, ''); $('#eName').value = E.name + '_편집';
    E.pages = E.doc.getPages().map((pg, i) => ({ id: i, src: i, orig: (pg.getRotation().angle % 360 + 360) % 360, rot: 0, del: false, ov: [], hist: [] }));
    $('#eInfo').textContent = `${f.name} · ${E.pages.length}쪽` + (E.doc.unlocked ? ' · 보안을 풀었습니다' : '');
    eThumbs(); $('#eSave').classList.remove('hidden'); eSummary();
  } catch (e) { E.doc = null; $('#eInfo').textContent = e.message || String(e); }
}
/* ---- 쪽 목록 (작은 그림은 화면에 보일 때 그림) ---- */
let eIO = null, eQueue = Promise.resolve();
function eThumbs(){
  if (eIO) eIO.disconnect();
  eIO = new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting) { eIO.unobserve(en.target); eDrawThumb(en.target); } }), { rootMargin: '300px' });
  const live = E.pages.filter(p => !p.del);
  $('#eThumbs').innerHTML = E.pages.map((p, i) => {
    const n = live.indexOf(p) + 1;
    return `<li data-i="${i}" class="${p.del ? 'del' : ''}"><div class="tw"><canvas></canvas>${p.ov.length ? `<span class="badge">편집 ${p.ov.length}</span>` : ''}</div>
      <div class="pn"><b>${p.del ? '지움' : n + '쪽'}</b><span>원본 ${p.src + 1}쪽${p.rot ? ` · ${p.rot}° 돌림` : ''}</span></div>
      <div class="eb"><button type="button" data-a="l" title="왼쪽으로 돌리기" aria-label="왼쪽으로 돌리기"${p.del ? ' disabled' : ''}>⟲</button><button type="button" data-a="r" title="오른쪽으로 돌리기" aria-label="오른쪽으로 돌리기"${p.del ? ' disabled' : ''}>⟳</button><button type="button" data-a="up" title="앞으로" aria-label="앞으로 옮기기"${i === 0 ? ' disabled' : ''}>◀</button><button type="button" data-a="dn" title="뒤로" aria-label="뒤로 옮기기"${i === E.pages.length - 1 ? ' disabled' : ''}>▶</button><button type="button" data-a="del" title="${p.del ? '되살리기' : '지우기'}" aria-label="${p.del ? '되살리기' : '지우기'}">${p.del ? '↺' : '🗑'}</button></div>
      <button type="button" class="ghost ed" data-a="edit"${p.del ? ' disabled' : ''}>내용 편집</button></li>`;
  }).join('');
  $$('#eThumbs li').forEach(li => eIO.observe(li));
}
// 넣은 것을 캔버스에 그림: 덮개(흰 상자)를 먼저, 나머지를 그 위에
async function ePaint(ctx, p, vp){
  for (const o of p.ov) if (o.cover) eFill(ctx, eRectV({ r: o.cover }, vp), '#fff');
  for (const o of p.ov) { if (o.src) eImgCache[o.src].done = await (eImgCache[o.src] || eImg(o.src)); eDrawOv(ctx, o, vp); }
}
function eDrawThumb(li){
  const p = E.pages[+li.dataset.i]; if (!p) return;
  eQueue = eQueue.then(async () => {
    const pg = await E.js.getPage(p.src + 1), v1 = pg.getViewport({ scale: 1, rotation: effRot(p) }), dpr = Math.min(2, window.devicePixelRatio || 1);
    const sc = Math.min(150 / v1.width, 170 / v1.height) * dpr, vp = pg.getViewport({ scale: sc, rotation: effRot(p) });
    const c = li.querySelector('canvas'); c.width = vp.width; c.height = vp.height; c.style.width = vp.width / dpr + 'px';
    await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    await ePaint(c.getContext('2d'), p, vp); // 넣은 것도 작은 그림에 보이게
  }).catch(e => console.error(e));
}
$('#eThumbs').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const i = +b.closest('li').dataset.i, p = E.pages[i], a = b.dataset.a;
  if (a === 'l' || a === 'r') { p.rot = (p.rot + (a === 'r' ? 90 : 270)) % 360; eRedrawOne(i); if (E.cur === i) eEdit(i); }
  else if (a === 'up' || a === 'dn') { const j = a === 'up' ? i - 1 : i + 1; [E.pages[i], E.pages[j]] = [E.pages[j], E.pages[i]]; if (E.cur === i) E.cur = j; else if (E.cur === j) E.cur = i; eThumbs(); }
  else if (a === 'del') { p.del = !p.del; if (p.del && E.cur === i) eCloseEditor(); eThumbs(); }
  else if (a === 'edit') { eEdit(i); $('#eEditor').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  eSummary();
});
function eRedrawOne(i){ const li = $(`#eThumbs li[data-i="${i}"]`); if (!li) return eThumbs(); const p = E.pages[i];
  li.querySelector('.pn span').textContent = `원본 ${p.src + 1}쪽${p.rot ? ` · ${p.rot}° 돌림` : ''}`; const bd = li.querySelector('.badge');
  if (p.ov.length) { if (bd) bd.textContent = '편집 ' + p.ov.length; else li.querySelector('.tw').insertAdjacentHTML('beforeend', `<span class="badge">편집 ${p.ov.length}</span>`); } else if (bd) bd.remove();
  eDrawThumb(li); }
$('#eRotAllL').onclick = () => { E.pages.forEach(p => { if (!p.del) p.rot = (p.rot + 270) % 360; }); eThumbs(); if (E.cur >= 0) eEdit(E.cur); eSummary(); };
$('#eRotAllR').onclick = () => { E.pages.forEach(p => { if (!p.del) p.rot = (p.rot + 90) % 360; }); eThumbs(); if (E.cur >= 0) eEdit(E.cur); eSummary(); };
$('#eUndoDel').onclick = () => { const n = E.pages.filter(p => p.del).length; if (!n) { toast('지운 쪽이 없습니다'); return; } E.pages.forEach(p => p.del = false); eThumbs(); eSummary(); toast(`${n}쪽을 되살렸습니다`); };
function eSummary(){
  const live = E.pages.filter(p => !p.del), rot = live.filter(p => p.rot).length, ed = live.filter(p => p.ov.length).length, moved = live.some((p, i) => p.src !== i);
  $('#eSummary').textContent = `${E.pages.length}쪽 → ${live.length}쪽으로 저장` + [E.pages.length - live.length ? ` · 지운 쪽 ${E.pages.length - live.length}` : '', rot ? ` · 돌린 쪽 ${rot}` : '', moved ? ' · 순서 바뀜' : '', ed ? ` · 내용 편집 ${ed}쪽` : ''].join('');
  $('#eGo').disabled = !live.length;
}

/* ---- 그리기 도우미 ---- */
const eImgCache = {};
const eImg = src => eImgCache[src] || (eImgCache[src] = new Promise(ok => { const im = new Image(); im.onload = () => ok(im); im.src = src; }));
function eRectV(o, vp){ const r = vp.convertToViewportRectangle(o.r); return [Math.min(r[0], r[2]), Math.min(r[1], r[3]), Math.abs(r[2] - r[0]), Math.abs(r[3] - r[1])]; }
const eFill = (ctx, [x, y, w, h], c) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
function eDrawOv(ctx, o, vp){
  const R = eRectV(o, vp), [x, y, w, h] = R;
  if (o.t === 'white') { eFill(ctx, R, o.color || '#fff'); return; }
  if (o.t === 'mark') { ctx.save(); ctx.globalCompositeOperation = 'multiply'; eFill(ctx, R, 'rgba(255,226,0,.38)'); ctx.restore(); return; }
  const im = eImgCache[o.src] && eImgCache[o.src].done; if (!im) return;
  const turn = ((vp.rotation - o.rot) % 360 + 360) % 360, sw = turn % 180 ? h : w, sh = turn % 180 ? w : h;
  ctx.save(); ctx.translate(x + w / 2, y + h / 2); ctx.rotate(turn * Math.PI / 180); ctx.drawImage(im, -sw / 2, -sh / 2, sw, sh); ctx.restore();
}
const eToPdf = (x, y, w, h) => { const a = E.view.convertToPdfPoint(x, y), b = E.view.convertToPdfPoint(x + w, y + h); return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])]; };

/* ---- 원본 글자 줄 찾기 (pdf.js 글자 위치 → 같은 줄끼리 묶기) ---- */
async function eLines(pg){
  const tc = await pg.getTextContent(), items = [];
  tc.items.forEach(it => {
    if (!it.str || !it.str.trim()) return; const [a, b, c, d, e, f] = it.transform;
    if (Math.abs(b) > 0.01 || Math.abs(c) > 0.01 || a <= 0) return; // 기울거나 돌아간 글자는 제외
    const size = Math.hypot(a, b) || it.height, st = tc.styles[it.fontName] || {};
    items.push({ str: it.str, x: e, y: f, w: it.width, size, serif: /serif/i.test(st.fontFamily || '') && !/sans/i.test(st.fontFamily || ''), bold: /bold|black|heavy/i.test(it.fontName + (st.fontFamily || '')) });
  });
  items.sort((p, q) => q.y - p.y || p.x - q.x);
  const lines = [];
  for (const it of items) {
    const L = lines.find(l => Math.abs(l.y - it.y) < l.size * 0.35 && it.x >= l.x1 - l.size * 0.3 && it.x - l.x1 < l.size * 1.2 && Math.abs(l.size - it.size) < l.size * 0.25);
    if (L) { L.str += (it.x - L.x1 > L.size * 0.2 && !/\s$/.test(L.str) ? ' ' : '') + it.str; L.x1 = Math.max(L.x1, it.x + it.w); }
    else lines.push({ str: it.str, x0: it.x, x1: it.x + it.w, y: it.y, size: it.size, serif: it.serif, bold: it.bold });
  }
  return lines.map(l => ({ ...l, str: l.str.replace(/\s+$/, ''), r: [l.x0 - l.size * 0.05, l.y - l.size * 0.28, l.x1 + l.size * 0.05, l.y + l.size * 0.92] }));
}

/* ---- 내용 편집 화면 ---- */
async function eEdit(i){
  E.cur = i; E.sel = null; E.orig = null; const p = E.pages[i];
  $('#eEditor').classList.remove('hidden');
  const live = E.pages.filter(x => !x.del); $('#ePageNo').textContent = `${live.indexOf(p) + 1}쪽 / ${live.length}쪽`;
  $('#ePrev').disabled = !E.pages.slice(0, i).some(x => !x.del); $('#eNext').disabled = !E.pages.slice(i + 1).some(x => !x.del);
  const pg = await E.js.getPage(p.src + 1), v1 = pg.getViewport({ scale: 1, rotation: effRot(p) });
  const wrapW = Math.max(260, $('.estage-wrap').clientWidth - 24), sc = Math.min(1.8, wrapW / v1.width), dpr = Math.min(2, window.devicePixelRatio || 1);
  E.view = pg.getViewport({ scale: sc, rotation: effRot(p) }); E.dpr = dpr; E.pg = pg;
  const big = pg.getViewport({ scale: sc * dpr, rotation: effRot(p) }), c = $('#eCanvas');
  c.width = big.width; c.height = big.height; c.style.width = E.view.width + 'px'; c.style.height = E.view.height + 'px';
  $('#eStage').style.width = E.view.width + 'px'; $('#eStage').style.height = E.view.height + 'px';
  await pg.render({ canvasContext: c.getContext('2d'), viewport: big }).promise;
  E.lines = await eLines(pg);
  for (const o of p.ov) if (o.src) eImgCache[o.src] = eImgCache[o.src] || eImg(o.src);
  eLayer(); eHint();
}
function eCloseEditor(){ E.cur = -1; E.sel = null; E.orig = null; $('#eEditor').classList.add('hidden'); }
const covered = (L, p) => p.ov.some(o => o.cover && o.cover[0] <= L.r[0] + 1 && o.cover[2] >= L.r[2] - 1 && o.cover[1] <= L.r[1] + 1 && o.cover[3] >= L.r[3] - 1);
function eLayer(){
  const p = E.pages[E.cur]; if (!p) return;
  const L = $('#eLayer'); L.className = 'elayer tool-' + E.tool + (E.picking || E.boxPick ? ' pick' : '');
  const selO = E.sel != null && p.ov[E.sel], boxOn = E.tool === 'white' || (selO && selO.t === 'white' && selO.kind !== 'erase');
  $('#eBoxOpts').classList.toggle('hidden', !boxOn); $('#eTextOpts').classList.toggle('hidden', E.tool === 'white');
  let h = p.ov.filter(o => o.cover).map(o => { const [x, y, w, hh] = eRectV({ r: o.cover }, E.view); return `<div class="ecover" style="left:${x}px;top:${y}px;width:${w}px;height:${hh}px"></div>`; }).join('');
  if (E.tool === 'select') h += E.lines.map((l, k) => covered(l, p) ? '' : (() => { const [x, y, w, hh] = eRectV(l, E.view); return `<div class="oline${E.orig === k ? ' on' : ''}" data-l="${k}" style="left:${x}px;top:${y}px;width:${w}px;height:${hh}px" title="${esc(l.str)}"></div>`; })()).join('');
  h += p.ov.map((o, k) => {
    const [x, y, w, hh] = eRectV(o, E.view); let inner = '';
    if (o.src) { const turn = ((E.view.rotation - o.rot) % 360 + 360) % 360, sw = turn % 180 ? hh : w, sh = turn % 180 ? w : hh;
      inner = `<img src="${o.src}" alt="" style="position:absolute;left:${(w - sw) / 2}px;top:${(hh - sh) / 2}px;width:${sw}px;height:${sh}px;transform:rotate(${turn}deg)">`; }
    const bg = o.t === 'white' && o.color ? `;background:${o.color}` : '';
    return `<div class="eo ${o.kind || o.t}${E.sel === k ? ' sel' : ''}" data-k="${k}" style="left:${x}px;top:${y}px;width:${w}px;height:${hh}px${bg}">${inner}<span class="h"></span></div>`;
  }).join('');
  L.innerHTML = h;
  $('#eDelSel').disabled = E.sel == null && E.orig == null; $('#eUndo').disabled = !p.hist.length;
}
const HINTS = {
  select: '<b>원본 PDF의 글자 줄</b>(점선 상자)을 누르면 위 칸에 내용이 나옵니다. 고치면 그 자리에 바로 바뀌고, 글씨체·크기·색도 바꿀 수 있습니다. 「선택한 것 지우기」를 누르면 그 줄을 지웁니다. 넣은 상자는 끌어 옮기고 모서리 점으로 크기를 바꿉니다.',
  area: '<b>도형·표·그림 등 원본의 한 부분</b>을 끌어서 고르세요. 고른 부분이 떨어져 나와 옮기거나 크기를 바꿀 수 있고, 「선택한 것 지우기」로 지울 수 있습니다.',
  text: '위 칸에 글자를 적고, 넣을 곳을 누르세요.',
  white: '가릴 색을 고르고 가릴 곳을 끌어서 덮으세요. 바탕이 흰색이 아니면 「바탕색 뽑기」로 같은 색을 뽑으면 티가 나지 않습니다. 이미 넣은 상자는 「원본 고치기」에서 누른 뒤 색을 고르면 바뀝니다.',
  mark: '강조할 곳을 끌어서 칠하세요.',
  image: '넣을 곳을 누른 뒤 도장·서명 그림 파일(PNG·JPG)을 고르세요. 배경이 투명한 PNG가 가장 깔끔합니다.',
  sign: '넣을 곳을 누르면 서명을 그리는 창이 열립니다.'
};
function eHint(){ $('#eToolHint').innerHTML = E.boxPick ? '💧 <b>바탕색을 뽑을 곳을 누르세요.</b> 그 자리 바탕색으로 가립니다.' : E.picking ? '💧 <b>색을 뽑을 곳을 누르세요.</b> 그 자리 색이 글자 색이 됩니다.' : HINTS[E.tool]; }
function ePush(){ const p = E.pages[E.cur]; p.hist.push(JSON.stringify(p.ov)); if (p.hist.length > 50) p.hist.shift(); }
function eChanged(){ eLayer(); eRedrawOne(E.cur); eSummary(); }
function eAdd(o){ ePush(); const p = E.pages[E.cur]; p.ov.push(o); E.sel = p.ov.length - 1; E.orig = null; eChanged(); }
$('#eUndo').onclick = () => { const p = E.pages[E.cur]; if (!p || !p.hist.length) return; p.ov = JSON.parse(p.hist.pop()); E.sel = null; E.orig = null; eChanged(); };

/* ---- 글자 그림 만들기 (1pt = 4px, 고른 글씨체를 그대로) ---- */
const K = 4, PAD = 0.1, ASC = 0.9, LH = 1.3;
async function eTextImg(pr){
  const ok = await ensureFont(pr.font, pr.bold ? 700 : 400);
  if (!ok) toast('글씨체를 불러오지 못해 기본 글씨체로 넣었습니다 (인터넷 연결 확인)');
  const c = document.createElement('canvas'), ctx = c.getContext('2d'), sz = pr.size * K;
  const font = `${pr.italic ? 'italic ' : ''}${pr.bold ? 700 : 400} ${sz}px ${fontCss(pr.font)}`;
  ctx.font = font; const lines = String(pr.text).split('\n');
  const w = Math.ceil(Math.max(1, ...lines.map(l => ctx.measureText(l).width)) + sz * PAD * 2 + (pr.italic ? sz * 0.15 : 0));
  c.width = Math.max(4, w); c.height = Math.ceil(sz * (PAD * 2 + LH * (lines.length - 1) + ASC + 0.32));
  ctx.font = font; ctx.fillStyle = pr.color; ctx.textBaseline = 'alphabetic';
  lines.forEach((l, i) => ctx.fillText(l, sz * PAD, sz * (PAD + ASC + LH * i)));
  return { src: c.toDataURL('image/png'), wPt: c.width / K, hPt: c.height / K };
}
const eProps = () => ({ text: $('#eText').value, size: Math.min(200, Math.max(4, +$('#eSize').value || 11)), color: $('#eColor').value, bold: $('#eBold').checked, italic: $('#eItalic').checked, font: $('#eFont').value });
function eFillProps(o){ $('#eText').value = o.text; $('#eSize').value = o.size; setColor(o.color); $('#eBold').checked = !!o.bold; $('#eItalic').checked = !!o.italic; $('#eFont').value = o.font || 'sys-sans'; }
// 화면 위치(왼쪽 위)에 새 글자 상자
async function eTextAt(x, y, pr, old){
  const t = await eTextImg(pr), s = E.view.scale, rot = old ? old.rot : effRot(E.pages[E.cur]);
  const turn = ((E.view.rotation - rot) % 360 + 360) % 360, w = (turn % 180 ? t.hPt : t.wPt) * s, h = (turn % 180 ? t.wPt : t.hPt) * s;
  eImgCache[t.src] = eImg(t.src);
  return Object.assign({}, old || {}, { t: 'img', kind: 'text', src: t.src, rot, r: eToPdf(x, y, w, h), ...pr });
}
// 원본 줄을 고친 글자: PDF 좌표에서 원래 글자의 기준선에 맞춰 둠 (rot 0 = PDF 원래 방향)
async function eTextOnLine(L, pr, old){
  const t = await eTextImg(pr), x0 = old ? old.r[0] : L.x0 - pr.size * PAD, top = old ? old.r[3] : L.y + pr.size * (PAD + ASC);
  eImgCache[t.src] = eImg(t.src);
  return Object.assign({}, old || {}, { t: 'img', kind: 'text', src: t.src, rot: 0, r: [x0, top - t.hPt, x0 + t.wPt, top], cover: old ? old.cover : L.r, ...pr });
}
let eBusy = Promise.resolve();
// 위 칸을 바꾸면: 고른 원본 줄은 그 자리에서 고쳐지고, 고른 글자 상자는 바로 바뀜
function eApplyProps(){
  eBusy = eBusy.then(async () => {
    const p = E.pages[E.cur]; if (!p) return; const pr = eProps();
    if (E.orig != null) { if (!pr.text.trim()) return; const L = E.lines[E.orig]; ePush(); p.ov.push(await eTextOnLine(L, pr)); E.sel = p.ov.length - 1; E.orig = null; eChanged(); return; }
    const o = E.sel != null && p.ov[E.sel]; if (!o || o.kind !== 'text' || !pr.text.trim()) return;
    ePush();
    if (o.cover) p.ov[E.sel] = await eTextOnLine(null, pr, o);
    else { const [x, y] = eRectV(o, E.view); p.ov[E.sel] = await eTextAt(x, y, pr, o); }
    eChanged();
  });
}
let eTyping = null;
$('#eText').addEventListener('input', () => { clearTimeout(eTyping); eTyping = setTimeout(eApplyProps, 250); });
['eSize', 'eFont', 'eBold', 'eItalic', 'eColor'].forEach(id => $('#' + id).addEventListener('change', () => { if (id === 'eColor') setColor($('#eColor').value); eApplyProps(); }));
$('#eColor').addEventListener('input', () => setColor($('#eColor').value));
$('#eSizeDn').onclick = () => { $('#eSize').value = Math.max(4, (+$('#eSize').value || 11) - 1); eApplyProps(); };
$('#eSizeUp').onclick = () => { $('#eSize').value = Math.min(200, (+$('#eSize').value || 11) + 1); eApplyProps(); };
$('#eSw').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; setColor(b.dataset.c); eApplyProps(); });
$('#eBoxSw').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; setBoxColor(b.dataset.c); eApplyBox(); });
$('#eBoxColor').addEventListener('input', () => { setBoxColor($('#eBoxColor').value); eApplyBox(); });
$('#eBoxPick').onclick = () => { E.boxPick = !E.boxPick; E.picking = false; $('#ePick').classList.remove('on'); $('#eBoxPick').classList.toggle('on', E.boxPick); eLayer(); eHint(); };
$('#ePick').onclick = () => { E.picking = !E.picking; $('#ePick').classList.toggle('on', E.picking); eLayer(); eHint(); };
// 캔버스 픽셀 색 (스포이드·원본 글자 색 알아내기)
function eColorAt(x, y){ const d = $('#eCanvas').getContext('2d').getImageData(Math.round(x * E.dpr), Math.round(y * E.dpr), 1, 1).data; return '#' + [d[0], d[1], d[2]].map(v => v.toString(16).padStart(2, '0')).join(''); }
function eInkColor(L){ // 줄 안에서 가장 진한 점의 색
  const [x, y, w, h] = eRectV(L, E.view), c = $('#eCanvas').getContext('2d'), d = c.getImageData(Math.round(x * E.dpr), Math.round(y * E.dpr), Math.max(1, Math.round(w * E.dpr)), Math.max(1, Math.round(h * E.dpr))).data;
  let best = 766, col = [17, 17, 17];
  for (let i = 0; i < d.length; i += 4) { const s = d[i] + d[i + 1] + d[i + 2]; if (d[i + 3] > 200 && s < best) { best = s; col = [d[i], d[i + 1], d[i + 2]]; } }
  return '#' + col.map(v => v.toString(16).padStart(2, '0')).join('');
}
$('#eTools').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  E.tool = b.dataset.tool; E.orig = null; if (E.picking) { E.picking = false; $('#ePick').classList.remove('on'); } if (E.boxPick) { E.boxPick = false; $('#eBoxPick').classList.remove('on'); }
  $$('#eTools button').forEach(x => x.classList.toggle('on', x === b)); eLayer(); eHint();
  if (E.tool === 'text') $('#eText').focus();
});
// 영역 오려 내기: 원본을 높은 해상도로 그려 그 부분만 PNG로
async function eCutArea(x, y, w, h){
  const p = E.pages[E.cur], k = 3, vp = E.pg.getViewport({ scale: E.view.scale * k, rotation: effRot(p) }), c = document.createElement('canvas');
  c.width = vp.width; c.height = vp.height; await E.pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
  const o = document.createElement('canvas'); o.width = Math.max(1, Math.round(w * k)); o.height = Math.max(1, Math.round(h * k));
  o.getContext('2d').drawImage(c, x * k, y * k, w * k, h * k, 0, 0, o.width, o.height);
  const src = o.toDataURL('image/png'), r = eToPdf(x, y, w, h); eImgCache[src] = eImg(src);
  eAdd({ t: 'img', kind: 'piece', src, rot: effRot(p), r, cover: r.slice() });
  toast('고른 부분을 떼어 냈습니다. 끌어 옮기거나 지울 수 있습니다');
}

/* ---- 누르기·끌기 ---- */
let eDrag = null, ePlaceAt = null;
const ePt = e => { const r = $('#eStage').getBoundingClientRect(); return [Math.max(0, Math.min(r.width, e.clientX - r.left)), Math.max(0, Math.min(r.height, e.clientY - r.top))]; };
$('#eLayer').addEventListener('pointerdown', e => {
  if (E.cur < 0) return; const [px, py] = ePt(e), p = E.pages[E.cur];
  if (E.picking) { setColor(eColorAt(px, py)); E.picking = false; $('#ePick').classList.remove('on'); eLayer(); eHint(); eApplyProps(); toast('색을 뽑았습니다: ' + $('#eColor').value); return; }
  if (E.boxPick) { setBoxColor(eBgAt(px, py)); E.boxPick = false; $('#eBoxPick').classList.remove('on'); eLayer(); eHint(); eApplyBox(); toast('가리기 색을 뽑았습니다: ' + E.boxColor); return; }
  const box = e.target.closest('.eo');
  if (box && (E.tool === 'select' || E.tool === 'area' || e.target.classList.contains('h'))) {
    const k = +box.dataset.k, o = p.ov[k]; E.sel = k; E.orig = null;
    if (o.kind === 'text') eFillProps(o);
    if (o.t === 'white' && o.kind !== 'erase') setBoxColor(o.color || '#ffffff');
    const [x, y, w, h] = eRectV(o, E.view);
    eDrag = { mode: e.target.classList.contains('h') ? 'size' : 'move', k, sx: px, sy: py, x, y, w, h, keep: !!o.src, moved: false };
    eLayer(); $('#eLayer').setPointerCapture(e.pointerId); e.preventDefault(); return;
  }
  const ol = e.target.closest('.oline');
  if (E.tool === 'select') {
    if (ol) { const L = E.lines[+ol.dataset.l]; E.orig = +ol.dataset.l; E.sel = null;
      eFillProps({ text: L.str, size: Math.round(L.size * 2) / 2, color: eInkColor(L), bold: L.bold, italic: false, font: L.serif ? 'sys-serif' : 'sys-sans' });
      eLayer(); $('#eText').focus({ preventScroll: true }); return; }
    E.sel = null; E.orig = null; eLayer(); return;
  }
  if (['white', 'mark', 'area'].includes(E.tool)) { eDrag = { mode: 'new', sx: px, sy: py }; const d = document.createElement('div'); d.className = 'eo ' + (E.tool === 'area' ? 'piece' : E.tool); d.id = 'eNew'; $('#eLayer').appendChild(d); $('#eLayer').setPointerCapture(e.pointerId); e.preventDefault(); return; }
  if (E.tool === 'text') { const pr = eProps(); if (!pr.text.trim()) { toast('넣을 글자를 먼저 적어 주세요'); $('#eText').focus(); return; } eBusy = eBusy.then(async () => eAdd(await eTextAt(px, py, pr))); return; }
  if (E.tool === 'image') { ePlaceAt = [px, py]; $('#eImgFile').click(); return; }
  if (E.tool === 'sign') { ePlaceAt = [px, py]; signOpen(); }
});
$('#eLayer').addEventListener('pointermove', e => {
  if (!eDrag) return; const [px, py] = ePt(e), dx = px - eDrag.sx, dy = py - eDrag.sy;
  if (eDrag.mode === 'new') { const d = $('#eNew'); Object.assign(d.style, { left: Math.min(px, eDrag.sx) + 'px', top: Math.min(py, eDrag.sy) + 'px', width: Math.abs(dx) + 'px', height: Math.abs(dy) + 'px' }); return; }
  const el = $(`#eLayer .eo[data-k="${eDrag.k}"]`); if (!el) return; if (Math.abs(dx) + Math.abs(dy) > 2) eDrag.moved = true;
  if (eDrag.mode === 'move') { el.style.left = eDrag.x + dx + 'px'; el.style.top = eDrag.y + dy + 'px'; }
  else { let w = Math.max(12, eDrag.w + dx), h = Math.max(8, eDrag.h + dy); if (eDrag.keep) h = w * eDrag.h / eDrag.w; el.style.width = w + 'px'; el.style.height = h + 'px';
    const im = el.querySelector('img'); if (im) { const o = E.pages[E.cur].ov[eDrag.k], turn = ((E.view.rotation - o.rot) % 360 + 360) % 360, sw = turn % 180 ? h : w, sh = turn % 180 ? w : h; Object.assign(im.style, { left: (w - sw) / 2 + 'px', top: (h - sh) / 2 + 'px', width: sw + 'px', height: sh + 'px' }); } }
});
$('#eLayer').addEventListener('pointerup', e => {
  if (!eDrag) return; const [px, py] = ePt(e), d = eDrag; eDrag = null; const p = E.pages[E.cur];
  if (d.mode === 'new') { $('#eNew') && $('#eNew').remove(); const w = Math.abs(px - d.sx), h = Math.abs(py - d.sy), x = Math.min(px, d.sx), y = Math.min(py, d.sy); if (w < 4 || h < 4) return;
    if (E.tool === 'area') { eCutArea(x, y, w, h); return; } eAdd(E.tool === 'white' ? { t: 'white', r: eToPdf(x, y, w, h), color: E.boxColor } : { t: E.tool, r: eToPdf(x, y, w, h) }); return; }
  if (!d.moved) return;
  const el = $(`#eLayer .eo[data-k="${d.k}"]`); ePush(); p.ov[d.k].r = eToPdf(parseFloat(el.style.left), parseFloat(el.style.top), parseFloat(el.style.width), parseFloat(el.style.height));
  eChanged();
});
// 지우기: 넣은 것은 빼고, 원본에서 나온 것(고친 글자·떼어 낸 영역·고른 원본 줄)은 그 자리를 빈칸으로
function eDelSel(){
  const p = E.pages[E.cur]; if (!p) return;
  if (E.orig != null) { ePush(); p.ov.push({ t: 'white', kind: 'erase', r: E.lines[E.orig].r, cover: E.lines[E.orig].r }); E.orig = null; eChanged(); toast('원본 글자를 지웠습니다 (되돌리기 가능)'); return; }
  if (E.sel == null) return; ePush(); const o = p.ov[E.sel];
  if (o.cover) p.ov[E.sel] = { t: 'white', kind: 'erase', r: o.cover, cover: o.cover }; else p.ov.splice(E.sel, 1);
  E.sel = null; eChanged();
}
$('#eDelSel').onclick = eDelSel;
document.addEventListener('keydown', e => { if ((e.key === 'Delete' || e.key === 'Backspace') && (E.sel != null || E.orig != null) && !$('#eEditor').classList.contains('hidden') && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); eDelSel(); }
  if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !$('#eEditor').classList.contains('hidden') && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); $('#eUndo').click(); } });
$('#ePrev').onclick = () => { for (let i = E.cur - 1; i >= 0; i--) if (!E.pages[i].del) return eEdit(i); };
$('#eNext').onclick = () => { for (let i = E.cur + 1; i < E.pages.length; i++) if (!E.pages[i].del) return eEdit(i); };
$('#eClose').onclick = () => { eCloseEditor(); $('#eCard').scrollIntoView({ behavior: 'smooth', block: 'start' }); };
// 그림(도장) 넣기
function ePlaceImg(src, ratioW){
  const [px, py] = ePlaceAt || [E.view.width / 2, E.view.height / 2]; ePlaceAt = null;
  eImg(src).then(im => { const w = E.view.width * ratioW, h = w * im.height / im.width;
    eAdd({ t: 'img', kind: 'image', src, rot: effRot(E.pages[E.cur]), r: eToPdf(Math.max(0, px - w / 2), Math.max(0, py - h / 2), w, h) }); });
}
$('#eImgFile').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const url = URL.createObjectURL(f), im = await eImg(url), k = Math.min(1, 1200 / Math.max(im.width, im.height)), c = document.createElement('canvas');
  c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url); delete eImgCache[url];
  const src = c.toDataURL('image/png'); eImgCache[src] = eImg(src); ePlaceImg(src, 0.22);
});
/* 서명 그리기 */
const pad = $('#signPad'), pctx = pad.getContext('2d'); let pDown = false, pInk = false;
function signOpen(){ pctx.clearRect(0, 0, pad.width, pad.height); pInk = false; $('#signAsk').classList.remove('hidden'); }
const padPt = e => { const r = pad.getBoundingClientRect(); return [(e.clientX - r.left) * pad.width / r.width, (e.clientY - r.top) * pad.height / r.height]; };
pad.addEventListener('pointerdown', e => { pDown = true; pad.setPointerCapture(e.pointerId); const [x, y] = padPt(e); pctx.beginPath(); pctx.moveTo(x, y); pctx.lineWidth = 5; pctx.lineCap = pctx.lineJoin = 'round'; pctx.strokeStyle = $('#eColor').value; });
pad.addEventListener('pointermove', e => { if (!pDown) return; const [x, y] = padPt(e); pctx.lineTo(x, y); pctx.stroke(); pInk = true; });
pad.addEventListener('pointerup', () => { pDown = false; });
$('#signClear').onclick = () => { pctx.clearRect(0, 0, pad.width, pad.height); pInk = false; };
$('#signNo').onclick = () => { $('#signAsk').classList.add('hidden'); ePlaceAt = null; };
$('#signOk').onclick = () => {
  if (!pInk) { toast('서명을 그려 주세요'); return; }
  const d = pctx.getImageData(0, 0, pad.width, pad.height).data; let x0 = pad.width, y0 = pad.height, x1 = 0, y1 = 0;
  for (let y = 0; y < pad.height; y++) for (let x = 0; x < pad.width; x++) if (d[(y * pad.width + x) * 4 + 3] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const m = 6, c = document.createElement('canvas'); c.width = x1 - x0 + m * 2; c.height = y1 - y0 + m * 2; c.getContext('2d').drawImage(pad, x0 - m, y0 - m, c.width, c.height, 0, 0, c.width, c.height);
  $('#signAsk').classList.add('hidden'); const src = c.toDataURL('image/png'); eImgCache[src] = eImg(src); ePlaceImg(src, 0.25);
};

/* ---- 저장 ---- */
$('#eGo').addEventListener('click', async () => {
  const live = E.pages.filter(p => !p.del); if (!live.length) return;
  const btn = $('#eGo'); btn.disabled = true; btn.textContent = '저장하는 중…';
  try {
    const L = await loadPdfLib(), { PDFDocument, degrees, rgb, BlendMode } = L, out = await PDFDocument.create();
    const copied = await out.copyPages(E.doc, live.map(p => p.src)), emb = {}, flat = $('#eFlatten').checked;
    const embed = async src => emb[src] || (emb[src] = out.embedPng(src));
    for (let i = 0; i < live.length; i++) {
      const p = live[i]; btn.textContent = `저장하는 중 ${i + 1}/${live.length}`;
      if (flat && p.ov.some(o => o.t === 'white' || o.cover)) { // 가리거나 고친 쪽을 그림으로 바꿔 원래 글자를 없앰
        const pg = await E.js.getPage(p.src + 1), vp = pg.getViewport({ scale: 2.5, rotation: effRot(p) }), c = document.createElement('canvas');
        c.width = vp.width; c.height = vp.height; const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
        await pg.render({ canvasContext: ctx, viewport: vp }).promise; await ePaint(ctx, p, vp);
        const jpg = await out.embedJpg(c.toDataURL('image/jpeg', 0.92)), np = out.addPage([vp.width / 2.5, vp.height / 2.5]);
        np.drawImage(jpg, { x: 0, y: 0, width: vp.width / 2.5, height: vp.height / 2.5 }); continue;
      }
      const cp = copied[i]; cp.setRotation(degrees(effRot(p)));
      const box = ([x0, y0, x1, y1], o) => cp.drawRectangle({ x: x0, y: y0, width: x1 - x0, height: y1 - y0, ...o });
      for (const o of p.ov) if (o.cover) box(o.cover, { color: rgb(1, 1, 1) }); // 원래 자리 덮기 먼저
      for (const o of p.ov) {
        const [x0, y0, x1, y1] = o.r;
        if (o.t === 'white') { const h = (o.color || '#ffffff').replace('#', ''); box(o.r, { color: rgb(parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255) }); }
        else if (o.t === 'mark') box(o.r, { color: rgb(1, 0.886, 0), opacity: 0.38, blendMode: BlendMode.Multiply });
        else { // 그림을 쪽 방향에 맞춰 세워 넣음 (pdf-lib 회전은 반시계, 기준점은 그림의 왼쪽 아래)
          const im = await embed(o.src), r = o.rot, side = r % 180 === 0, w = side ? x1 - x0 : y1 - y0, h = side ? y1 - y0 : x1 - x0;
          const [ax, ay] = r === 0 ? [x0, y0] : r === 90 ? [x1, y0] : r === 180 ? [x1, y1] : [x0, y1];
          cp.drawImage(im, { x: ax, y: ay, width: w, height: h, rotate: degrees(r) });
        }
      }
      out.addPage(cp);
    }
    const bytes = await out.save(), name = (val('eName') || E.name + '_편집').replace(/\.pdf$/i, '') + '.pdf';
    download(new Blob([bytes], { type: 'application/pdf' }), name); toast(`${name} 저장 (${live.length}쪽 · ${mb(bytes.length)})`);
  } catch (e) { console.error(e); toast('저장 중 문제가 생겼습니다: ' + (e.message || e)); }
  btn.textContent = '편집한 PDF 저장'; btn.disabled = false;
});
$('#eFile').addEventListener('change', e => { eOpen(e.target.files[0]); e.target.value = ''; });
(() => { const el = $('#eDrop');
  ['dragenter', 'dragover'].forEach(ev => el.addEventListener(ev, e => { e.preventDefault(); el.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(ev => el.addEventListener(ev, e => { e.preventDefault(); el.classList.remove('over'); }));
  el.addEventListener('drop', e => eOpen(e.dataTransfer.files[0]));
  el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#eFile').click(); } });
})();
