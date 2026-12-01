/* ===== 세금 계산기 공통 (증여세·상속세·양도세·취득세·보유세) ===== */
const N = s => { const v = String(s == null ? '' : s).replace(/[^\d.-]/g, ''); return v && v !== '-' ? Math.round(+v) || 0 : 0; };
const fmt = n => (Math.round(n) || 0).toLocaleString('ko-KR');
const pctS = r => (Math.round(r * 10000) / 100) + '%';
function kor(n){ // 1,234,500,000 → 12억 3,450만원
  n = Math.round(n); if (!n) return ''; const neg = n < 0; n = Math.abs(n);
  const eok = Math.floor(n / 1e8), man = Math.floor(n % 1e8 / 1e4), w = n % 1e4;
  return (neg ? '-' : '') + [eok ? eok.toLocaleString() + '억' : '', man ? man.toLocaleString() + '만' : '', !eok && !man ? w + '' : ''].filter(Boolean).join(' ') + '원';
}
const wk = n => Math.abs(n) >= 1e8 ? kor(n) : fmt(n) + '원';
const mv = id => N(val(id)); // 금액 칸 값
const floor10 = n => Math.floor(n / 10) * 10; // 세액은 원 단위 이하 버림(10원 미만 절사)
function moneyInput(el){
  const pos = el.value.length - el.selectionStart, n = N(el.value);
  el.value = el.value.trim() === '' ? '' : fmt(n);
  try { const p = Math.max(0, el.value.length - pos); el.setSelectionRange(p, p); } catch (_) {}
}
// 누진세율표 [[상한, 세율], ..., [null, 세율]] 로 세액 계산
function prog(base, B){
  let t = 0, lo = 0;
  for (const [hi, r] of B) { const top = hi == null ? Infinity : hi; if (base > lo) t += (Math.min(base, top) - lo) * r; if (base <= top) break; lo = top; }
  return t;
}
const rateAt = (base, B) => (B.find(([hi]) => hi == null || base <= hi) || B[B.length - 1])[1];
const statBox = L => L.filter(Boolean).map(([l, v, c]) => `<div class="${c || ''}"><small>${l}</small><b>${v}</b></div>`).join('');
const rowsHtml = (head, L) => `<thead><tr><th>${head[0]}</th><th class="n">${head[1]}</th></tr></thead><tbody>` +
  L.filter(Boolean).map(([l, v, c, note]) => `<tr class="${c || ''}"><td>${l}${note ? `<br><small>${note}</small>` : ''}</td><td class="n">${v}</td></tr>`).join('') + '</tbody>';
// 두 날짜 사이 만 보유 연수 (취득일 다음 날부터 기산하는 세법 방식에 맞춰 기념일 기준)
function fullYears(a, b){ if (!a || !b || b < a) return 0; let y = b.getFullYear() - a.getFullYear(); const m = b.getMonth() - a.getMonth(); if (m < 0 || (m === 0 && b.getDate() < a.getDate())) y--; return Math.max(0, y); }

/* ---- 화면 공통: 금액 칸 콤마·한글, 입력을 바꾸면 결과 숨김, 계산하기 버튼 ---- */
const TK = { onCalc: null, required: () => [] };
function tkHideResult(){ const r = $('#result'); if (r && !r.classList.contains('hidden')) { r.classList.add('hidden'); $('#staleHint').classList.remove('hidden'); } }
function tkInit(opts){
  Object.assign(TK, opts);
  const main = $('#main');
  main.addEventListener('input', ev => {
    const t = ev.target; t.classList.remove('need');
    if (t.classList.contains('m')) { moneyInput(t); const k = $('#' + t.id + 'Kor'); if (k) k.textContent = kor(N(t.value)); }
    tkHideResult();
  }, true);
  main.addEventListener('change', ev => { ev.target.classList.remove('need'); if (TK.onChange) TK.onChange(ev.target); tkHideResult(); }, true);
  $('#calcBtn').addEventListener('click', () => {
    $$('.need').forEach(e => e.classList.remove('need'));
    const miss = TK.required().filter(Boolean);
    if (miss.length) {
      miss.forEach(([id]) => { const e = $('#' + id); if (e) e.classList.add('need'); });
      const f = $('#' + miss[0][0]); if (f) { f.scrollIntoView({ behavior: 'smooth', block: 'center' }); setTimeout(() => f.focus({ preventScroll: true }), 350); }
      toast(miss.map(x => x[1]).join(', ') + ' 칸을 채워 주세요'); return;
    }
    TK.onCalc();
    $('#result').classList.remove('hidden'); $('#staleHint').classList.add('hidden');
    $('#result').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  const cp = $('#copyBtn');
  if (cp) cp.onclick = () => copy(document.title.split('|')[0].trim() + '\n' + $('#rStat').innerText.replace(/\n(?=\S)/g, ' ').replace(/ {2,}/g, ' ') + '\n\n' + $('#rTbl').innerText);
  if (TK.onChange) TK.onChange({});
}
const show = (sel, on) => $$(sel).forEach(e => e.classList.toggle('hidden', !on));
