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
  let ocrPages = 0, confSum = 0;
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
        const tsv = await ocr.recognize(png);
        const r = tsvRuns(tsv, s);
        runs = r.runs; conf = r.conf; segs = o.tables ? lineSegs : [];
        kind = 'ocr'; ocrPages++; confSum += conf;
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
    result = { blocks, pages, removed, ocrPages, conf: ocrPages ? confSum / ocrPages : 0, fmt: o.fmt, page: { ...pageSetup(pages), lineH } };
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
  if (r.ocrPages) notes.push(`스캔 쪽 ${r.ocrPages}개는 글자 인식으로 변환했습니다 (평균 정확도 ${Math.round(r.conf)}%). 숫자·이름은 원본과 꼭 대조해 주세요.`);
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

/* ---- 이벤트 ---- */
const drop = $('#drop');
$('#file').addEventListener('change', e => { openFile(e.target.files[0]); e.target.value = ''; });
['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', e => openFile(e.dataTransfer.files[0]));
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
   PDF 편집: 쪽 회전·순서·삭제 + 글자·가리기·형광펜·도장·서명 (이 기기 안에서)
   넣은 것의 위치는 PDF 좌표로 기억 → 쪽을 돌려도 종이에 붙은 것처럼 함께 돈다
   ========================================================= */
const E = { doc: null, js: null, name: '', pages: [], cur: -1, tool: 'move', sel: null, view: null, deleted: [] };
const effRot = p => (p.orig + p.rot) % 360;
const FONT = '"Malgun Gothic","Apple SD Gothic Neo","Noto Sans KR",sans-serif';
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
    E.pages = E.doc.getPages().map((pg, i) => ({ id: i, src: i, orig: (pg.getRotation().angle % 360 + 360) % 360, rot: 0, del: false, ov: [] }));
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
function eDrawThumb(li){
  const p = E.pages[+li.dataset.i]; if (!p) return;
  eQueue = eQueue.then(async () => {
    const pg = await E.js.getPage(p.src + 1), v1 = pg.getViewport({ scale: 1, rotation: effRot(p) });
    const sc = Math.min(150 / v1.width, 170 / v1.height) * Math.min(2, window.devicePixelRatio || 1), vp = pg.getViewport({ scale: sc, rotation: effRot(p) });
    const c = li.querySelector('canvas'); c.width = vp.width; c.height = vp.height; c.style.width = vp.width / Math.min(2, window.devicePixelRatio || 1) + 'px';
    await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    const ctx = c.getContext('2d'); for (const o of p.ov) { if (o.src) eImgCache[o.src].done = await (eImgCache[o.src] || eImg(o.src)); eDrawOv(ctx, o, vp, p); } // 넣은 것도 작은 그림에 보이게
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
function eRedrawOne(i){ const li = $(`#eThumbs li[data-i="${i}"]`); if (!li) return eThumbs(); const live = E.pages.filter(p => !p.del), p = E.pages[i];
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

/* ---- 넣은 것 그리기 (작은 그림·완전 지우기 저장에 공통) ---- */
const eImgCache = {};
const eImg = src => eImgCache[src] || (eImgCache[src] = new Promise(ok => { const im = new Image(); im.onload = () => ok(im); im.src = src; }));
function eRectV(o, vp){ const r = vp.convertToViewportRectangle(o.r); return [Math.min(r[0], r[2]), Math.min(r[1], r[3]), Math.abs(r[2] - r[0]), Math.abs(r[3] - r[1])]; }
function eDrawOv(ctx, o, vp, p){
  const [x, y, w, h] = eRectV(o, vp);
  if (o.t === 'white') { ctx.fillStyle = '#fff'; ctx.fillRect(x, y, w, h); return; }
  if (o.t === 'mark') { ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = 'rgba(255,226,0,.38)'; ctx.fillRect(x, y, w, h); ctx.restore(); return; }
  const im = eImgCache[o.src] && eImgCache[o.src].done; if (!im) { eImg(o.src).then(i => { eImgCache[o.src].done = i; }); return; }
  const turn = ((vp.rotation - o.rot) % 360 + 360) % 360, sw = turn % 180 ? h : w, sh = turn % 180 ? w : h;
  ctx.save(); ctx.translate(x + w / 2, y + h / 2); ctx.rotate(turn * Math.PI / 180); ctx.drawImage(im, -sw / 2, -sh / 2, sw, sh); ctx.restore();
}

/* ---- 내용 편집 화면 ---- */
async function eEdit(i){
  E.cur = i; E.sel = null; const p = E.pages[i];
  $('#eEditor').classList.remove('hidden');
  const live = E.pages.filter(x => !x.del); $('#ePageNo').textContent = `${live.indexOf(p) + 1}쪽 / ${live.length}쪽`;
  $('#ePrev').disabled = !E.pages.slice(0, i).some(x => !x.del); $('#eNext').disabled = !E.pages.slice(i + 1).some(x => !x.del);
  const pg = await E.js.getPage(p.src + 1), v1 = pg.getViewport({ scale: 1, rotation: effRot(p) });
  const wrapW = Math.max(260, $('.estage-wrap').clientWidth - 24), sc = Math.min(1.8, wrapW / v1.width), dpr = Math.min(2, window.devicePixelRatio || 1);
  E.view = pg.getViewport({ scale: sc, rotation: effRot(p) });
  const big = pg.getViewport({ scale: sc * dpr, rotation: effRot(p) }), c = $('#eCanvas');
  c.width = big.width; c.height = big.height; c.style.width = E.view.width + 'px'; c.style.height = E.view.height + 'px';
  $('#eStage').style.width = E.view.width + 'px'; $('#eStage').style.height = E.view.height + 'px';
  await pg.render({ canvasContext: c.getContext('2d'), viewport: big }).promise;
  for (const o of p.ov) if (o.src) eImgCache[o.src] = eImgCache[o.src] || eImg(o.src);
  eLayer();
}
function eCloseEditor(){ E.cur = -1; E.sel = null; $('#eEditor').classList.add('hidden'); }
function eLayer(){
  const p = E.pages[E.cur]; if (!p) return;
  const L = $('#eLayer'); L.className = 'elayer tool-' + E.tool;
  L.innerHTML = p.ov.map((o, k) => {
    const [x, y, w, h] = eRectV(o, E.view);
    let inner = '';
    if (o.src) { const turn = ((E.view.rotation - o.rot) % 360 + 360) % 360, sw = turn % 180 ? h : w, sh = turn % 180 ? w : h;
      inner = `<img src="${o.src}" alt="" style="position:absolute;left:${(w - sw) / 2}px;top:${(h - sh) / 2}px;width:${sw}px;height:${sh}px;transform:rotate(${turn}deg)">`; }
    return `<div class="eo ${o.kind || o.t}${E.sel === k ? ' sel' : ''}" data-k="${k}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px">${inner}<span class="h"></span></div>`;
  }).join('');
  $('#eDelSel').disabled = E.sel == null;
}
const eToPdf = (x, y, w, h) => { const a = E.view.convertToPdfPoint(x, y), b = E.view.convertToPdfPoint(x + w, y + h); return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])]; };
function eAdd(o){ const p = E.pages[E.cur]; p.ov.push(o); E.sel = p.ov.length - 1; eLayer(); eRedrawOne(E.cur); eSummary(); }
// 글자는 한글이 깨지지 않게 고해상도 그림으로 만든다 (1pt = 4px)
function eTextImg(text, size, color, bold){
  const k = 4, c = document.createElement('canvas'), ctx = c.getContext('2d'), font = `${bold ? 700 : 400} ${size * k}px ${FONT}`;
  ctx.font = font; const lines = String(text).split('\n'), w = Math.ceil(Math.max(...lines.map(l => ctx.measureText(l).width)) + size * k * 0.2), lh = size * k * 1.25;
  c.width = Math.max(4, w); c.height = Math.ceil(lh * lines.length);
  ctx.font = font; ctx.fillStyle = color; ctx.textBaseline = 'top'; lines.forEach((l, i) => ctx.fillText(l, size * k * 0.1, i * lh + size * k * 0.1));
  return { src: c.toDataURL('image/png'), wPt: c.width / k, hPt: c.height / k };
}
function eTextOv(x, y, props, old){
  const t = eTextImg(props.text, props.size, props.color, props.bold), s = E.view.scale;
  const p = E.pages[E.cur], rot = old ? old.rot : effRot(p);
  const turn = ((E.view.rotation - rot) % 360 + 360) % 360, w = (turn % 180 ? t.hPt : t.wPt) * s, h = (turn % 180 ? t.wPt : t.hPt) * s;
  eImgCache[t.src] = eImg(t.src);
  return { t: 'img', kind: 'text', src: t.src, rot, r: eToPdf(x, y, w, h), text: props.text, size: props.size, color: props.color, bold: props.bold };
}
const eProps = () => ({ text: $('#eText').value, size: +$('#eSize').value, color: $('#eColor').value, bold: $('#eBold').checked });
// 고른 글자 상자는 위 칸을 바꾸면 바로 고쳐짐
['eText', 'eSize', 'eColor', 'eBold'].forEach(id => $('#' + id).addEventListener(id === 'eText' ? 'input' : 'change', () => {
  const p = E.pages[E.cur], o = p && E.sel != null && p.ov[E.sel]; if (!o || o.kind !== 'text' || !$('#eText').value.trim()) return;
  const [x, y] = eRectV(o, E.view); p.ov[E.sel] = eTextOv(x, y, eProps(), o); eLayer(); eRedrawOne(E.cur);
}));
const TOOL_HINT = { move: '상자를 끌어 옮기고, 오른쪽 아래 동그라미를 끌어 크기를 바꿉니다. 글자 상자를 고르면 위 칸에서 내용·크기·색을 고칠 수 있습니다.', text: '위 칸에 글자를 적고, 넣을 곳을 누르세요.', white: '가릴 곳을 끌어서 흰 상자로 덮으세요. 그 위에 「글자」를 넣으면 내용을 고친 것처럼 보입니다.', mark: '강조할 곳을 끌어서 칠하세요.', image: '넣을 곳을 누른 뒤 도장·서명 그림 파일(PNG·JPG)을 고르세요. 배경이 투명한 PNG가 가장 깔끔합니다.', sign: '넣을 곳을 누르면 서명을 그리는 창이 열립니다.' };
$('#eTools').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  E.tool = b.dataset.tool; $$('#eTools button').forEach(x => x.classList.toggle('on', x === b));
  $('#eTextOpts').style.opacity = E.tool === 'text' || E.tool === 'move' ? '' : '.5'; // 숨기면 쪽 그림이 위로 밀려 누를 곳이 어긋나므로 흐리게만 $('#eToolHint').textContent = TOOL_HINT[E.tool]; eLayer();
  if (E.tool === 'text') $('#eText').focus();
});
// 끌기: 새 상자 그리기 / 옮기기 / 크기 바꾸기
let eDrag = null, ePlaceAt = null;
const ePt = e => { const r = $('#eStage').getBoundingClientRect(); return [Math.max(0, Math.min(r.width, e.clientX - r.left)), Math.max(0, Math.min(r.height, e.clientY - r.top))]; };
$('#eLayer').addEventListener('pointerdown', e => {
  if (E.cur < 0) return; const [px, py] = ePt(e), box = e.target.closest('.eo'), p = E.pages[E.cur];
  if (box && E.tool === 'move' || box && e.target.classList.contains('h')) {
    const k = +box.dataset.k, o = p.ov[k]; E.sel = k;
    if (o.kind === 'text') { $('#eText').value = o.text; $('#eSize').value = o.size; $('#eColor').value = o.color; $('#eBold').checked = o.bold; }
    const [x, y, w, h] = eRectV(o, E.view);
    eDrag = { mode: e.target.classList.contains('h') ? 'size' : 'move', k, sx: px, sy: py, x, y, w, h, keep: !!o.src };
    eLayer(); $('#eLayer').setPointerCapture(e.pointerId); e.preventDefault(); return;
  }
  if (E.tool === 'move') { E.sel = null; eLayer(); return; }
  if (E.tool === 'white' || E.tool === 'mark') { eDrag = { mode: 'new', sx: px, sy: py }; const d = document.createElement('div'); d.className = 'eo ' + E.tool; d.id = 'eNew'; $('#eLayer').appendChild(d); $('#eLayer').setPointerCapture(e.pointerId); e.preventDefault(); return; }
  if (E.tool === 'text') { const pr = eProps(); if (!pr.text.trim()) { toast('넣을 글자를 먼저 적어 주세요'); $('#eText').focus(); return; } eAdd(eTextOv(px, py, pr)); return; }
  if (E.tool === 'image') { ePlaceAt = [px, py]; $('#eImgFile').click(); return; }
  if (E.tool === 'sign') { ePlaceAt = [px, py]; signOpen(); }
});
$('#eLayer').addEventListener('pointermove', e => {
  if (!eDrag) return; const [px, py] = ePt(e), dx = px - eDrag.sx, dy = py - eDrag.sy;
  if (eDrag.mode === 'new') { const d = $('#eNew'); Object.assign(d.style, { left: Math.min(px, eDrag.sx) + 'px', top: Math.min(py, eDrag.sy) + 'px', width: Math.abs(dx) + 'px', height: Math.abs(dy) + 'px' }); return; }
  const el = $(`#eLayer .eo[data-k="${eDrag.k}"]`); if (!el) return;
  if (eDrag.mode === 'move') { el.style.left = eDrag.x + dx + 'px'; el.style.top = eDrag.y + dy + 'px'; }
  else { let w = Math.max(12, eDrag.w + dx), h = Math.max(8, eDrag.h + dy); if (eDrag.keep) h = w * eDrag.h / eDrag.w; el.style.width = w + 'px'; el.style.height = h + 'px';
    const im = el.querySelector('img'); if (im) { const o = E.pages[E.cur].ov[eDrag.k], turn = ((E.view.rotation - o.rot) % 360 + 360) % 360, sw = turn % 180 ? h : w, sh = turn % 180 ? w : h; Object.assign(im.style, { left: (w - sw) / 2 + 'px', top: (h - sh) / 2 + 'px', width: sw + 'px', height: sh + 'px' }); } }
});
$('#eLayer').addEventListener('pointerup', e => {
  if (!eDrag) return; const [px, py] = ePt(e), d = eDrag; eDrag = null; const p = E.pages[E.cur];
  if (d.mode === 'new') { $('#eNew') && $('#eNew').remove(); const w = Math.abs(px - d.sx), h = Math.abs(py - d.sy); if (w < 4 || h < 4) return; eAdd({ t: E.tool, r: eToPdf(Math.min(px, d.sx), Math.min(py, d.sy), w, h) }); return; }
  const el = $(`#eLayer .eo[data-k="${d.k}"]`); p.ov[d.k].r = eToPdf(parseFloat(el.style.left), parseFloat(el.style.top), parseFloat(el.style.width), parseFloat(el.style.height));
  eLayer(); eRedrawOne(E.cur);
});
function eDelSel(){ const p = E.pages[E.cur]; if (!p || E.sel == null) return; p.ov.splice(E.sel, 1); E.sel = null; eLayer(); eRedrawOne(E.cur); eSummary(); }
$('#eDelSel').onclick = eDelSel;
document.addEventListener('keydown', e => { if ((e.key === 'Delete' || e.key === 'Backspace') && E.sel != null && !$('#eEditor').classList.contains('hidden') && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); eDelSel(); } });
$('#ePrev').onclick = () => { for (let i = E.cur - 1; i >= 0; i--) if (!E.pages[i].del) return eEdit(i); };
$('#eNext').onclick = () => { for (let i = E.cur + 1; i < E.pages.length; i++) if (!E.pages[i].del) return eEdit(i); };
$('#eClose').onclick = () => { eCloseEditor(); $('#eCard').scrollIntoView({ behavior: 'smooth', block: 'start' }); };
// 그림(도장) 넣기: PNG로 바꿔 크기를 줄여 둔다
function ePlaceImg(src, ratioW){
  const [px, py] = ePlaceAt || [E.view.width / 2, E.view.height / 2]; ePlaceAt = null;
  eImg(src).then(im => { const w = E.view.width * ratioW, h = w * im.height / im.width;
    eAdd({ t: 'img', kind: 'image', src, rot: effRot(E.pages[E.cur]), r: eToPdf(Math.max(0, px - w / 2), Math.max(0, py - h / 2), w, h) }); });
}
$('#eImgFile').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const url = URL.createObjectURL(f), im = await eImg(url), k = Math.min(1, 1200 / Math.max(im.width, im.height)), c = document.createElement('canvas');
  c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url); delete eImgCache[url];
  const src = c.toDataURL('image/png'); eImgCache[src] = Promise.resolve(c); ePlaceImg(src, 0.22);
});
/* 서명 그리기 */
const pad = $('#signPad'), pctx = pad.getContext('2d'); let pDown = false, pInk = false;
function signOpen(){ pctx.clearRect(0, 0, pad.width, pad.height); pInk = false; $('#signAsk').classList.remove('hidden'); }
const padPt = e => { const r = pad.getBoundingClientRect(); return [(e.clientX - r.left) * pad.width / r.width, (e.clientY - r.top) * pad.height / r.height]; };
pad.addEventListener('pointerdown', e => { pDown = true; pad.setPointerCapture(e.pointerId); const [x, y] = padPt(e); pctx.beginPath(); pctx.moveTo(x, y); pctx.lineWidth = 5; pctx.lineCap = pctx.lineJoin = 'round'; pctx.strokeStyle = '#111'; });
pad.addEventListener('pointermove', e => { if (!pDown) return; const [x, y] = padPt(e); pctx.lineTo(x, y); pctx.stroke(); pInk = true; });
pad.addEventListener('pointerup', () => { pDown = false; });
$('#signClear').onclick = () => { pctx.clearRect(0, 0, pad.width, pad.height); pInk = false; };
$('#signNo').onclick = () => { $('#signAsk').classList.add('hidden'); ePlaceAt = null; };
$('#signOk').onclick = () => {
  if (!pInk) { toast('서명을 그려 주세요'); return; }
  const d = pctx.getImageData(0, 0, pad.width, pad.height).data; let x0 = pad.width, y0 = pad.height, x1 = 0, y1 = 0;
  for (let y = 0; y < pad.height; y++) for (let x = 0; x < pad.width; x++) if (d[(y * pad.width + x) * 4 + 3] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const m = 6, c = document.createElement('canvas'); c.width = x1 - x0 + m * 2; c.height = y1 - y0 + m * 2; c.getContext('2d').drawImage(pad, x0 - m, y0 - m, c.width, c.height, 0, 0, c.width, c.height);
  $('#signAsk').classList.add('hidden'); const src = c.toDataURL('image/png'); eImgCache[src] = Promise.resolve(c); ePlaceImg(src, 0.25);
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
      if (flat && p.ov.some(o => o.t === 'white')) { // 가린 쪽을 그림으로 바꿔 원래 글자를 없앰
        const pg = await E.js.getPage(p.src + 1), vp = pg.getViewport({ scale: 2.5, rotation: effRot(p) }), c = document.createElement('canvas');
        c.width = vp.width; c.height = vp.height; const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
        await pg.render({ canvasContext: ctx, viewport: vp }).promise;
        for (const o of p.ov) { if (o.src) eImgCache[o.src].done = await (eImgCache[o.src] || eImg(o.src)); eDrawOv(ctx, o, vp, p); }
        const jpg = await out.embedJpg(c.toDataURL('image/jpeg', 0.92)), np = out.addPage([vp.width / 2.5, vp.height / 2.5]);
        np.drawImage(jpg, { x: 0, y: 0, width: vp.width / 2.5, height: vp.height / 2.5 }); continue;
      }
      const cp = copied[i]; cp.setRotation(degrees(effRot(p)));
      for (const o of p.ov) {
        const [x0, y0, x1, y1] = o.r;
        if (o.t === 'white') cp.drawRectangle({ x: x0, y: y0, width: x1 - x0, height: y1 - y0, color: rgb(1, 1, 1) });
        else if (o.t === 'mark') cp.drawRectangle({ x: x0, y: y0, width: x1 - x0, height: y1 - y0, color: rgb(1, 0.886, 0), opacity: 0.38, blendMode: BlendMode.Multiply });
        else { // 쪽 회전에 맞춰 그림을 세워 넣음 (pdf-lib 회전은 반시계, 기준점은 그림의 왼쪽 아래)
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
