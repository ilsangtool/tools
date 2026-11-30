/* ===== 대출 계산기 · DSR 계산기 ===== */
const KEY = 'ilsang_homeloan_v3';
store.del('ilsang_homeloan_v2'); // 예전 버전이 기기에 남긴 대출 목록 지우기 (다시 접속하면 빈칸이 원칙)
const N = s => { const v = String(s == null ? '' : s).replace(/[^\d.-]/g, ''); return v && v !== '-' ? Math.round(+v) || 0 : 0; };
const fmt = n => (Math.round(n) || 0).toLocaleString('ko-KR');
const pct = r => (Math.round(r * 1000) / 10) + '%';
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
function kor(n){ // 1,234,500,000 → 12억 3,450만원
  n = Math.round(n); if (!n) return ''; const neg = n < 0; n = Math.abs(n);
  const eok = Math.floor(n / 1e8), man = Math.floor(n % 1e8 / 1e4), won = n % 1e4;
  return (neg ? '-' : '') + [eok ? eok.toLocaleString() + '억' : '', man ? man.toLocaleString() + '만' : '', !eok && !man ? won + '' : ''].filter(Boolean).join(' ') + '원';
}
const wk = n => n >= 1e8 || n <= -1e8 ? kor(n) : fmt(n) + '원';
function moneyInput(el){
  const pos = el.value.length - el.selectionStart, n = N(el.value);
  el.value = el.value.trim() === '' ? '' : fmt(n);
  try { const p = Math.max(0, el.value.length - pos); el.setSelectionRange(p, p); } catch (_) {}
}
const M = () => ruleAt(RULES.mortgage, ymd(today()));
const statBox = L => L.map(([l, v, c]) => `<div class="${c || ''}"><small>${l}</small><b>${v}</b></div>`).join('');
const ym = m => { const y = Math.floor(m / 12), r = m % 12; return (y ? y + '년' : '') + (r ? (y ? ' ' : '') + r + '개월' : '') || '0개월'; };

/* ---- 상환액 계산 ---- */
function pmt(P, ry, n){ const r = ry / 12; return r ? P * r / (1 - Math.pow(1 + r, -n)) : P / n; }
// 체증식: 해마다 g만큼 늘어나는 납입액. 첫 납입액 = 원금 ÷ Σ (1+g)^(연차) ÷ (1+r)^k
function gradFirst(P, ry, n, g){ const r = ry / 12; let s = 0; for (let k = 1; k <= n; k++) s += Math.pow(1 + g, Math.floor((k - 1) / 12)) / Math.pow(1 + r, k); return P / s; }
// 첫 1년 상환액(원금+이자): DSR 계산용 (체증식은 원리금균등 기준)
function yearPay(P, ry, years, method){
  const n = Math.max(1, Math.round(years * 12));
  if (method === 'bullet') return P / years + P * ry;
  if (method === 'equal') { let s = 0, b = P; const p = P / n; for (let k = 0; k < Math.min(12, n); k++) { s += p + b * ry / 12; b -= p; } return s * (n < 12 ? 12 / n : 1); }
  return pmt(P, ry, n) * 12;
}
function maxBy(limitPay, ry, years, method){ // 연 상환액 limitPay 안에서 빌릴 수 있는 원금
  if (limitPay <= 0) return 0;
  let lo = 0, hi = 5e10; for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (yearPay(m, ry, years, method) <= limitPay) lo = m; else hi = m; }
  return Math.floor(lo / 1e5) * 1e5;
}
const ready = l => l.amount > 0 && l.months > 0 && !!l.method && (l.method !== 'grad' || l.grow > 0);
function schedule(L){ // 월별 상환표 [회차, 원금, 이자, 납입액, 잔액]
  const n = Math.min(600, Math.max(1, Math.round(L.months))), g = Math.min(Math.max(0, Math.round(L.grace || 0)), n - 1), r = L.rate / 100 / 12, out = [];
  let b = L.amount; const rest = n - g, annu = L.method === 'annuity' ? pmt(b, L.rate / 100, rest) : 0, eqp = b / rest, gr = (L.grow || 0) / 100, g0 = L.method === 'grad' ? gradFirst(b, L.rate / 100, rest, gr) : 0;
  for (let k = 1; k <= n; k++) {
    const it = b * r; let pr = 0;
    if (k > g) pr = L.method === 'bullet' ? (k === n ? b : 0) : L.method === 'equal' ? eqp : L.method === 'grad' ? g0 * Math.pow(1 + gr, Math.floor((k - g - 1) / 12)) - it : annu - it;
    if (k === n) pr = b;
    b = Math.max(0, b - pr); out.push([k, pr, it, pr + it, b]);
  }
  return out;
}
// 여러 대출을 같은 달부터 갚는다고 보고 회차별로 더함 (먼저 끝난 대출은 그 뒤로 0)
function combined(list){
  const S2 = list.map(schedule), n = Math.max(0, ...S2.map(s => s.length)), out = [];
  for (let k = 0; k < n; k++) {
    const row = [k + 1, 0, 0, 0, 0];
    S2.forEach(s => { const x = s[k]; if (x) { row[1] += x[1]; row[2] += x[2]; row[3] += x[3]; row[4] += x[4]; } });
    out.push(row);
  }
  return out;
}

/* ---- 지역·스트레스 금리 (DSR 계산기의 새 주담대) ---- */
function regions(){
  const R = M().regulated || {}, opts = [['seoul', '서울 전 지역 (규제)']];
  (R['경기도'] || []).forEach(n => opts.push(['gg:' + n, '경기 ' + n + ' (규제)']));
  opts.push(['metro', '인천·경기 그 밖 (비규제)'], ['local', '지방 (수도권 밖)']);
  return opts;
}
function zone(code){
  code = code || $('#region').value || 'metro';
  if (code === 'seoul' || code.startsWith('gg:')) { const R = M().regulated || {}; const on = code === 'seoul' ? !!R['서울특별시'] : (R['경기도'] || []).includes(code.slice(3)); return on ? 'reg' : 'metro'; }
  return code === 'local' ? 'local' : 'metro';
}
const metroLike = z => z !== 'local';
function stressOf(z, rtype, fyears, term){
  const S = M().stress, base = metroLike(z) ? S.metroMortgage : S.localMortgage;
  const stage = metroLike(z) || S.localMortgage >= S.other ? 'stage3' : 'stage2', R = M().stressRatio[stage];
  if (rtype === 'var') return { rate: base, ratio: 1, base };
  const fy = rtype === 'fixed' ? term : Math.min(fyears, term), share = fy / term;
  const i = fy < 5 ? 0 : share < 0.3 ? 1 : share < 0.5 ? 2 : share < 0.7 ? 3 : 4;
  const ratio = (rtype === 'periodic' ? R.periodic : R.mixed)[i];
  return { rate: base * ratio, ratio, base };
}
function fillRegions(){ const cur = $('#region').value; $('#region').innerHTML = '<option value="" selected disabled>선택하세요</option>' + regions().map(([v, n]) => `<option value="${v}">${esc(n)}</option>`).join(''); if (cur && regions().some(r => r[0] === cur)) $('#region').value = cur; }

/* ---- 상태: 이 탭에서만 유지 (새로고침은 그대로, 다시 접속하면 빈칸) ---- */
const S = sstore.get(KEY) || {};
S.loans = (S.loans || []).filter(l => l.name || l.kind || l.amount || l.rate || l.months || l.method);
function saveS(){ sstore.set(KEY, { loans: S.loans }); }

/* ---- 대출 계산기 ---- */
const KIND = { mortgage: '주택담보대출', policy: '정책 주담대 (디딤돌·보금자리론 등)', credit: '신용대출', minus: '마이너스통장', jeonse: '전세자금대출', policyJeonse: '정책 전세대출 (버팀목 등)', car: '자동차 할부·대출', student: '학자금대출', biz: '사업자대출', secured: '예적금·기타 담보대출', etc: '기타' };
const MET = { annuity: '원리금균등', equal: '원금균등', grad: '체증식', bullet: '만기일시' };
let view = 'all'; // 상환표 대상: 'all'(전체 합산) 또는 대출 id
$('#lkind').innerHTML += Object.entries(KIND).map(([k, n]) => `<option value="${k}">${n}</option>`).join('');
const nameOf = (l, i) => `대출 ${i + 1}${l.name ? ' · ' + l.name : l.kind ? ' · ' + KIND[l.kind] : ''}`;
// 대출 하나 = 이름표가 붙은 입력 카드 (휴대폰에서도 칸이 다 보이게)
function loanRow(l, n){
  const opt = (o, v, ph) => `<option value="" disabled${v ? '' : ' selected'}>${ph}</option>` + Object.entries(o).map(([k, x]) => `<option value="${k}"${v === k ? ' selected' : ''}>${x}</option>`).join('');
  return `<div class="loan${l.id === view ? ' sel' : ''}" data-id="${l.id}">
  <div class="loan-h"><b>대출 ${n}</b><span><button type="button" class="ghost sm" data-act="view">이 대출만 상환표</button> <button type="button" class="ghost sm" data-act="del" aria-label="이 대출 지우기">지우기</button></span></div>
  <div class="loan-g">
    <div><label class="f">이름 <span class="opt">선택</span></label><input type="text" data-k="name" value="${esc(l.name)}" placeholder="예: 주담대"></div>
    <div><label class="f">종류</label><select data-k="kind">${opt(KIND, l.kind, '종류 선택')}</select></div>
    <div><label class="f">대출 금액 (원)</label><input type="text" class="n" data-k="amount" inputmode="numeric" value="${l.amount ? fmt(l.amount) : ''}" placeholder="예: 300,000,000"><div class="kor">${l.amount ? wk(l.amount) : ''}</div></div>
    <div><label class="f">금리 (연 %)</label><input type="number" class="n" data-k="rate" step="0.01" min="0" max="100" inputmode="decimal" value="${l.rate || ''}" placeholder="예: 4.2"></div>
    <div><label class="f">기간 (개월)</label><input type="number" class="n" data-k="months" inputmode="numeric" min="1" max="600" value="${l.months || ''}" placeholder="예: 360 (30년)"><div class="quick">${[[12, '1년'], [60, '5년'], [120, '10년'], [240, '20년'], [360, '30년'], [480, '40년']].map(([m, t]) => `<button type="button" class="ghost" data-months="${m}">${t}</button>`).join('')}</div></div>
    <div><label class="f">상환 방식</label><select data-k="method">${opt(MET, l.method, '상환 방식 선택')}</select>${l.method === 'grad' ? `<input type="number" data-k="grow" step="0.1" value="${l.grow || ''}" placeholder="체증률(연 %) 예: 2" style="margin-top:6px">` : ''}</div>
    <div><label class="f">거치 기간 (개월) <span class="opt">선택</span></label><input type="number" class="n" data-k="grace" inputmode="numeric" value="${l.grace || ''}" placeholder="없으면 비움"></div>
    <div class="loan-c"><label class="chk"><input type="checkbox" data-k="fixed"${l.fixed ? ' checked' : ''}><span>고정금리</span></label></div>
  </div></div>`;
}
// 숫자 칸 한도: 벗어나면 칸 값을 한도로 고치고 알려 줌 (아주 큰 기간을 넣으면 상환표가 끝없이 길어져 화면이 멈추는 것을 막음)
function clampIn(t, lo, hi, int){
  let v = +t.value || 0; if (int) v = Math.round(v);
  const c = Math.min(hi, Math.max(lo, v));
  if (t.value !== '' && c !== v) { t.value = c; toast(`${lo}~${hi.toLocaleString()} 사이로 넣어 주세요`); }
  return c;
}
const blankLoan = () => ({ id: uid(), name: '', kind: '', amount: 0, rate: 0, months: 0, method: '', grace: 0, fixed: false, noDsr: false });
function renderLoans(){
  const q = val('lq').toLowerCase(), kd = $('#lkind').value;
  if (!S.loans.length) S.loans.push(blankLoan()); // 처음부터 입력칸이 보이게 빈 대출 하나
  $('#lFilters').classList.toggle('hidden', S.loans.length < 4); // 대출이 많을 때만 찾기 칸
  const list = S.loans.map((l, i) => [l, i + 1]).filter(([l]) => (!q || (l.name + (KIND[l.kind] || '')).toLowerCase().includes(q)) && (!kd || l.kind === kd));
  const hid = S.loans.length - list.length;
  $('#loanTbl').innerHTML = list.map(([l, n]) => loanRow(l, n)).join('') +
    (hid ? `<p class="hint">찾기·종류 조건 때문에 대출 ${hid}개가 숨겨져 있습니다. <button type="button" class="ghost sm" id="lReset">모두 보기</button></p>` : '');
  renderSum(); renderSched(); renderDsrLoans();
}
function renderSum(){
  const T = S.loans.filter(ready).reduce((t, l) => { const s = schedule(l); t.m += s[Math.min(l.grace || 0, s.length - 1)][3]; t.i += s.reduce((a, x) => a + x[2], 0); t.b += l.amount; return t; }, { m: 0, i: 0, b: 0 });
  $('#sumStat').innerHTML = statBox([['대출 잔액 합계', wk(T.b)], ['이번 달 상환액 합계', fmt(T.m) + '원', 'main'], ['남은 이자 합계', wk(T.i)]]);
}
function schedRows(s, yr){
  if (!yr) return s;
  const R = []; for (let i = 0; i < s.length; i += 12) { const c = s.slice(i, i + 12); R.push([Math.floor(i / 12) + 1, c.reduce((a, x) => a + x[1], 0), c.reduce((a, x) => a + x[2], 0), c.reduce((a, x) => a + x[3], 0), c[c.length - 1][4]]); }
  return R;
}
function fillWho(ok){
  const opts = [['all', `전체 합산 (대출 ${ok.length}개)`]].concat(ok.map(l => [l.id, nameOf(l, S.loans.indexOf(l))]));
  if (view !== 'all' && !ok.some(l => l.id === view)) view = 'all';
  $('#schedWho').innerHTML = opts.map(([v, t]) => `<option value="${v}"${v === view ? ' selected' : ''}>${esc(t)}</option>`).join('');
}
function renderSched(){
  const ok = S.loans.filter(ready), skip = S.loans.length - ok.length;
  $$('#schedPick, #schedCard .actions').forEach(e => e.classList.toggle('hidden', !ok.length)); // 상환표가 생기기 전엔 보기·저장 숨김
  $$('#loanTbl .loan').forEach(x => x.classList.toggle('sel', x.dataset.id === view));
  if (!ok.length) {
    const L = S.loans[0];
    $('#schedName').textContent = ''; $('#schedNote').textContent = '';
    $('#schedStat').innerHTML = '<div><small>안내</small><b style="font-size:16px">금액·금리·기간(월)·상환 방식' + (L && L.method === 'grad' ? '·체증률' : '') + '을 넣으면 상환표가 나옵니다</b></div>';
    $('#cmpTbl').innerHTML = $('#schedTbl').innerHTML = ''; return;
  }
  fillWho(ok);
  const yr = $('#schedView').value === 'y', unit = yr ? '연차' : '회차';
  let s;
  if (view === 'all') {
    s = combined(ok);
    const tot = s.reduce((t, x) => [t[0] + x[1], t[1] + x[2]], [0, 0]);
    $('#schedName').textContent = ok.length > 1 ? `대출 ${ok.length}개 합산 · 원금 ${wk(ok.reduce((a, l) => a + l.amount, 0))}` : nameOf(ok[0], S.loans.indexOf(ok[0]));
    $('#schedStat').innerHTML = statBox([['첫 달 납입 합계', fmt(s[0][3]) + '원'], ['모두 갚는 시점', ym(s.length) + ' 뒤'], ['총이자 합계', wk(tot[1]), 'main'], ['총 상환액', wk(tot[0] + tot[1])]]);
    // 대출별 요약 (합산이 어떤 대출로 이뤄졌는지)
    const per = ok.map(l => { const x = schedule(l); return [l, x[0][3], x.reduce((a, y) => a + y[2], 0), x.length]; });
    $('#cmpTbl').innerHTML = '<thead><tr><th>대출별 요약</th><th class="n">첫 납입</th><th class="n">총이자</th><th class="n">기간</th></tr></thead><tbody>' +
      per.map(([l, f, i, n]) => `<tr><td><button type="button" class="link" data-who="${l.id}">${esc(nameOf(l, S.loans.indexOf(l)))}</button><br><small>${wk(l.amount)} · 연 ${l.rate}% · ${MET[l.method]}</small></td><td class="n">${fmt(f)}원</td><td class="n">${fmt(i)}원</td><td class="n">${ym(n)}</td></tr>`).join('') +
      (per.length > 1 ? `<tr class="sum"><td>합계</td><td class="n">${fmt(per.reduce((a, p) => a + p[1], 0))}원</td><td class="n">${fmt(per.reduce((a, p) => a + p[2], 0))}원</td><td class="n">${ym(s.length)}</td></tr>` : '') + '</tbody>';
    $('#schedNote').textContent = (ok.length > 1 ? '모든 대출을 이번 달부터 함께 갚는다고 보고 회차별로 더했습니다. 대출 이름을 누르면 그 대출만 따로 봅니다.' : '') + (skip ? ` 칸이 덜 채워진 대출 ${skip}개는 합산에서 빠졌습니다.` : '');
  } else {
    const L = ok.find(l => l.id === view);
    s = schedule(L);
    const tot = s.reduce((t, x) => [t[0] + x[1], t[1] + x[2]], [0, 0]);
    $('#schedName').textContent = `${KIND[L.kind] || ''} ${wk(L.amount)} · 연 ${L.rate}% · ${L.months}개월 · ${MET[L.method]}${L.grace ? ` · 거치 ${L.grace}개월` : ''}`;
    $('#schedStat').innerHTML = statBox([['첫 달 납입', fmt(s[0][3]) + '원'], [L.grace ? '거치 후 첫 납입' : '마지막 달 납입', fmt(L.grace ? s[Math.min(L.grace, s.length - 1)][3] : s[s.length - 1][3]) + '원'], ['총이자', wk(tot[1]), 'main'], ['총 상환액', wk(tot[0] + tot[1])]]);
    // 상환 방식 비교
    const cmp = Object.keys(MET).filter(m => m !== 'grad' || L.grow).map(m => { const x = schedule(Object.assign({}, L, { method: m })); return [m, x[Math.min(L.grace || 0, x.length - 1)][3], x.reduce((a, y) => a + y[2], 0)]; });
    const best = Math.min(...cmp.map(c => c[2]));
    $('#cmpTbl').innerHTML = '<thead><tr><th>상환 방식 비교</th><th class="n">첫 납입</th><th class="n">총이자</th></tr></thead><tbody>' + cmp.map(([m, f, i]) => `<tr class="${i === best ? 'best' : ''}"><td>${MET[m]}${m === L.method ? ' (지금)' : ''}</td><td class="n">${fmt(f)}원</td><td class="n">${fmt(i)}원</td></tr>`).join('') + '</tbody>';
    $('#schedNote').innerHTML = ok.length > 1 ? `이 대출만 보는 중입니다. <button type="button" class="link" data-who="all">전체 합산으로 돌아가기</button>` : '';
  }
  const R = schedRows(s, yr), tot = s.reduce((t, x) => [t[0] + x[1], t[1] + x[2]], [0, 0]);
  $('#schedTbl').innerHTML = `<thead><tr><th>${unit}</th><th class="n">원금</th><th class="n">이자</th><th class="n">납입액</th><th class="n">잔액</th></tr></thead><tbody>${R.map(x => `<tr><td>${x[0]}${yr ? '년' : ''}</td><td class="n">${fmt(x[1])}</td><td class="n">${fmt(x[2])}</td><td class="n">${fmt(x[3])}</td><td class="n">${fmt(x[4])}</td></tr>`).join('')}<tr class="sum"><td>합계</td><td class="n">${fmt(tot[0])}</td><td class="n">${fmt(tot[1])}</td><td class="n">${fmt(tot[0] + tot[1])}</td><td></td></tr></tbody>`;
}
function setView(v, scroll){ view = v; renderSched(); if (scroll) $('#schedCard').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
$('#loanTbl').addEventListener('input', ev => {
  const tr = ev.target.closest('.loan'), l = tr && S.loans.find(x => x.id === tr.dataset.id); if (!l) return;
  const k = ev.target.dataset.k, t = ev.target;
  if (k === 'name') l.name = t.value; else if (k === 'amount') { moneyInput(t); l.amount = Math.min(1e12, N(t.value)); const kr = t.parentNode.querySelector('.kor'); if (kr) kr.textContent = l.amount ? wk(l.amount) : ''; }
  else if (k === 'rate') l.rate = clampIn(t, 0, 100); else if (k === 'months') l.months = clampIn(t, 0, 600, true); else if (k === 'grace') l.grace = clampIn(t, 0, Math.max(0, (l.months || 600) - 1), true);
  else if (k === 'grow') l.grow = clampIn(t, 0, 20); else if (k === 'kind') l[k] = t.value; else if (k === 'method') { l.method = t.value; saveS(); renderLoans(); return; } else if (k === 'fixed') l[k] = t.checked;
  saveS(); renderSum(); renderSched(); renderDsrLoans();
});
$('#loanTbl').addEventListener('change', ev => { if (ev.target.tagName === 'SELECT' || ev.target.type === 'checkbox') ev.target.dispatchEvent(new Event('input', { bubbles: true })); });
$('#loanTbl').addEventListener('click', ev => {
  const b = ev.target.closest('button'); if (!b) return;
  if (b.id === 'lReset') { clearLoanFilter(); renderLoans(); return; }
  const id = b.closest('.loan').dataset.id;
  if (b.dataset.months) { const inp = b.closest('.loan').querySelector('[data-k=months]'); inp.value = b.dataset.months; inp.dispatchEvent(new Event('input', { bubbles: true })); return; }
  if (b.dataset.act === 'del') { S.loans = S.loans.filter(x => x.id !== id); if (view === id) view = 'all'; saveS(); renderLoans(); return; }
  const L = S.loans.find(x => x.id === id);
  if (!ready(L)) { calc('loans'); return; } // 칸이 덜 찼으면 빠진 칸으로 안내
  setView(id, true);
});
$('#schedCard').addEventListener('click', ev => { const b = ev.target.closest('[data-who]'); if (b) setView(b.dataset.who, b.dataset.who !== 'all'); });
$('#schedWho').addEventListener('change', () => setView($('#schedWho').value));
$('#schedView').addEventListener('change', renderSched);
function clearLoanFilter(){ $('#lq').value = ''; $('#lkind').value = ''; }
$('#loanAdd').onclick = () => { clearLoanFilter(); const l = blankLoan(); S.loans.push(l); saveS(); renderLoans(); const el = $(`#loanTbl .loan[data-id="${l.id}"]`); if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); el.querySelector('[data-k=kind]').focus({ preventScroll: true }); } };
$('#schedCsv').onclick = () => {
  const ok = S.loans.filter(ready); if (!ok.length) return;
  const L = view === 'all' ? null : ok.find(l => l.id === view), yr = $('#schedView').value === 'y';
  const rows = schedRows(L ? schedule(L) : combined(ok), yr);
  const body = [[yr ? '연차' : '회차', '원금', '이자', '납입액', '잔액']].concat(rows.map(x => x.map(Math.round))).map(r => r.join(',')).join('\r\n');
  download(new Blob(['﻿' + body], { type: 'text/csv;charset=utf-8' }), `상환표_${L ? (L.name || '대출' + (S.loans.indexOf(L) + 1)) : '전체합산'}.csv`);
};

/* ---- DSR 계산기 ---- */
// 감독규정의 DSR 산정 방식: 주담대·할부 등은 실제 상환액, 신용·마이너스는 원금 ÷ 5년 + 이자, 기타 담보는 원금 ÷ 8년 + 이자, 전세대출은 원칙적으로 제외
function dsrPay(l){
  const D = M(), ry = l.rate / 100;
  if (l.kind === 'credit' || l.kind === 'minus') return [l.amount / D.creditYears + l.amount * ry, `원금 ÷ ${D.creditYears}년 + 이자`];
  if (l.kind === 'jeonse' || l.kind === 'policyJeonse') return $('#jeonseDsr').checked ? [l.amount * ry, '이자만'] : [0, '전세대출은 제외'];
  if (l.kind === 'secured') return [l.amount / D.otherSecuredYears + l.amount * ry, `원금 ÷ ${D.otherSecuredYears}년 + 이자`];
  return [yearPay(l.amount, ry, l.months / 12, l.method === 'grad' ? 'annuity' : l.method), '첫 1년 실제 상환액'];
}
const dsrReady = l => l.amount > 0 && l.kind && (l.kind === 'credit' || l.kind === 'minus' || l.kind === 'secured' || l.kind === 'jeonse' || l.kind === 'policyJeonse' ? true : ready(l));
function renderDsrLoans(){
  const L = S.loans.filter(l => l.amount > 0);
  if (!L.length) { $('#dsrLoans').innerHTML = '<p class="hint" style="margin:4px 0 8px">「대출 계산기」 탭에 넣은 대출이 없습니다. 지금 대출이 없다면 그대로 두면 됩니다.</p>'; return; }
  $('#dsrLoans').innerHTML = '<div class="dl">' + L.map(l => {
    const i = S.loans.indexOf(l), okd = dsrReady(l), p = okd ? dsrPay(l) : null;
    return `<label class="chk dl-row"><input type="checkbox" data-dsr="${l.id}"${l.noDsr ? '' : ' checked'}${okd ? '' : ' disabled'}><span><b>${esc(nameOf(l, i))}</b> <small>${wk(l.amount)}${l.rate ? ' · 연 ' + l.rate + '%' : ''}</small><br><small>${okd ? (l.noDsr ? 'DSR에서 뺌' : `연 ${fmt(p[0])}원 · ${p[1]}`) : '종류·금리·기간·상환 방식을 채우면 넣을 수 있습니다'}</small></span></label>`;
  }).join('') + '</div>';
}
$('#dsrLoans').addEventListener('change', ev => { const id = ev.target.dataset.dsr; const l = id && S.loans.find(x => x.id === id); if (!l) return; l.noDsr = !ev.target.checked; saveS(); renderDsrLoans(); });
$('#jeonseDsr').addEventListener('change', renderDsrLoans);
$('#goLoans').onclick = () => $('#tabs button[data-tab="loans"]').click();
function newLoan(){
  return { kind: $('#nkind').value, amount: N(val('namount')), rate: val('nrate') === '' ? null : +val('nrate'), years: +$('#nyears').value || 0, method: $('#nmethod').value,
    region: $('#region').value, rtype: $('#rtype').value || 'var', fyears: +$('#fyears').value || 0 };
}
function nkindUi(){
  const k = $('#nkind').value;
  $('#mortBox').classList.toggle('hidden', k !== 'mortgage');
  ['nyears', 'nmethod'].forEach(id => $('#' + id).parentNode.classList.toggle('hidden', k === 'credit')); // 신용대출은 5년 분할로 보므로 만기·상환 방식이 필요 없음
  $('#fyBox').classList.toggle('hidden', !['mixed', 'periodic'].includes($('#rtype').value));
  $('#nkindHint').textContent = k === 'credit' ? '신용대출·마이너스통장은 실제 만기와 상관없이 원금을 5년에 나눠 갚는다고 보고 계산합니다. 신용대출 합계가 1억 원을 넘으면 스트레스 금리가 더해집니다.'
    : k === 'mortgage' ? '새 주택담보대출은 실제 금리에 스트레스 금리를 더해 계산합니다 (변동금리일수록 많이 더함).' : k === 'etc' ? '자동차·기타 대출은 첫 1년 실제 상환액으로 계산합니다.' : '';
}
// 새 대출의 DSR 연간 상환액 (스트레스 금리 포함)
function newPay(n, P, credOld){
  const D = M();
  if (n.kind === 'credit') { const st = credOld + P > D.stress.creditThreshold ? D.stress.other : 0; return { pay: P / D.creditYears + P * (n.rate / 100 + st), st }; }
  if (n.kind === 'mortgage') { const st = stressOf(zone(n.region), n.rtype, n.fyears || 5, n.years).rate; return { pay: yearPay(P, n.rate / 100 + st, n.years, n.method), st }; }
  return { pay: yearPay(P, n.rate / 100, n.years, n.method), st: 0 };
}
function newMax(n, room, credOld){ // 남은 여유(연간 상환액) 안에서 새로 빌릴 수 있는 최대 금액
  if (room <= 0) return 0;
  let lo = 0, hi = 5e10; for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (newPay(n, m, credOld).pay <= room) lo = m; else hi = m; }
  return Math.floor(lo / 1e5) * 1e5;
}
let lastDsr = null;
function dsrMissing(){
  const m = [], n = newLoan();
  if (!N(val('income'))) m.push(['income', '연소득']);
  if (!$('#sector').value) m.push(['sector', '대출 받을 곳']);
  const any = n.kind || n.amount || n.rate != null || n.years || n.method;
  if (any) {
    if (!n.kind) m.push(['nkind', '대출 종류']);
    if (n.rate == null) m.push(['nrate', '금리']);
    if (n.kind !== 'credit' && !n.years) m.push(['nyears', '만기']);
    if (n.kind !== 'credit' && !n.method) m.push(['nmethod', '상환 방식']);
    if (n.kind === 'mortgage' && !n.region) m.push(['region', '주택 소재지']);
    if (n.kind === 'mortgage' && ['mixed', 'periodic'].includes(n.rtype) && !n.fyears) m.push(['fyears', '고정 기간·변동 주기']);
  }
  return m;
}
function renderDsr(){
  const D = M(), inc = N(val('income')), lim = D.dsr[$('#sector').value || 'bank'], n = newLoan();
  const cur = S.loans.filter(l => !l.noDsr && dsrReady(l)).map(l => { const p = dsrPay(l); return { l, pay: p[0], note: p[1] }; });
  const credOld = S.loans.filter(l => !l.noDsr && (l.kind === 'credit' || l.kind === 'minus')).reduce((a, l) => a + l.amount, 0);
  const oldPay = cur.reduce((a, x) => a + x.pay, 0), oldBal = cur.filter(x => x.pay > 0).reduce((a, x) => a + x.l.amount, 0);
  const has = n.kind && n.rate != null && (n.kind === 'credit' || (n.years && n.method));
  if (n.kind === 'credit' && !n.years) { n.years = D.creditYears; n.method = n.method || 'annuity'; }
  const room = inc * lim - oldPay, max = has ? newMax(n, room, credOld) : 0;
  const np = has && n.amount ? newPay(n, n.amount, credOld) : null;
  const nowR = inc ? oldPay / inc : 0, newR = inc && np ? (oldPay + np.pay) / inc : null;
  const totBal = oldBal + (np ? n.amount : 0), applies = totBal > D.dsr.threshold;
  lastDsr = { inc, lim, nowR, newR, max, room };
  const fits = newR == null ? nowR <= lim : newR <= lim;
  $('#dStat').innerHTML = statBox([
    [np ? '새 대출 포함 DSR' : '지금 내 DSR', `<span class="${fits ? '' : 'bad'}">${pct(np ? newR : nowR)}</span>`, 'main'],
    ['한도 (' + ($('#sector').value === 'nonbank' ? '2금융' : '은행') + ')', pct(lim)],
    [np ? '지금 DSR (새 대출 전)' : '연간 원리금 합계', np ? pct(nowR) : fmt(oldPay) + '원'],
    ['남은 여유 (연간 원리금)', room > 0 ? fmt(room) + '원' : '<span class="bad">없음</span>'],
    has ? ['이 조건으로 더 빌릴 수 있는 최대', max ? wk(max) : '<span class="bad">0원</span>'] : null,
    np ? ['이 대출에 필요한 최소 연봉', wk(Math.ceil((oldPay + np.pay) / lim / 1e4) * 1e4)] : null
  ].filter(Boolean));
  // 게이지: 0~ 한도의 1.5배까지
  const top = Math.max(lim * 1.5, (newR || nowR) * 1.05), w = r => Math.min(100, r / top * 100);
  $('#dGauge').classList.remove('hidden');
  $('#dNow').style.width = w(nowR) + '%'; $('#dNew').style.left = w(nowR) + '%'; $('#dNew').style.width = (newR != null ? Math.max(0, w(newR) - w(nowR)) : 0) + '%';
  $('#dLimit').style.left = w(lim) + '%'; $('#dLimit').setAttribute('data-l', '한도 ' + pct(lim));
  $('#dGaugeK').innerHTML = `<span><i class="k1"></i>갖고 있는 대출 ${pct(nowR)}</span>` + (newR != null ? `<span><i class="k2"></i>새 대출 +${pct(newR - nowR)}</span>` : '');
  // 내역
  const rows = cur.map(x => `<tr><td>${esc(nameOf(x.l, S.loans.indexOf(x.l)))}<br><small>${x.note}</small></td><td class="n">${fmt(x.pay)}원</td></tr>`);
  if (np) rows.push(`<tr><td>새 ${n.kind === 'mortgage' ? '주택담보대출' : n.kind === 'credit' ? '신용대출' : '대출'} ${wk(n.amount)}<br><small>${n.kind === 'credit' ? `원금 ÷ ${D.creditYears}년 + 이자` : '첫 1년 상환액'}${np.st ? ` · 금리 ${n.rate}% + 스트레스 ${pct(np.st)}` : ''}</small></td><td class="n">${fmt(np.pay)}원</td></tr>`);
  $('#dTbl').innerHTML = rows.length ? `<thead><tr><th>DSR에 들어가는 대출</th><th class="n">연간 원리금</th></tr></thead><tbody>${rows.join('')}<tr class="sum"><td>합계 ÷ 연소득 ${wk(inc)}</td><td class="n">${fmt(oldPay + (np ? np.pay : 0))}원</td></tr></tbody>` : '';
  const notes = [];
  if (!fits) notes.push(`한도 ${pct(lim)}를 넘습니다. 금액을 줄이거나, 만기를 늘리거나, 기존 대출을 줄이면 낮아집니다.`);
  if (!applies) notes.push(`대출 합계가 ${wk(D.dsr.threshold)} 이하라 개인별 DSR 규제 대상은 아닙니다. 다만 금융회사가 자체 기준으로 소득 대비 상환 능력을 봅니다.`);
  if (has && n.kind === 'mortgage') notes.push('스트레스 금리는 한도 계산에만 쓰이고, 실제로 내는 이자에는 붙지 않습니다.');
  notes.push('금융회사가 인정하는 소득(증빙 방식)과 심사에 따라 실제 결과는 달라질 수 있는 참고용 계산입니다.');
  $('#dNotes').innerHTML = notes.map(x => `<p>${x}</p>`).join('');
}

/* ---- 계산하기 버튼: 빠진 칸이 있으면 그 칸으로 데려가고, 다 채웠으면 결과로 이동 ---- */
function goField(el){
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  setTimeout(() => { const f = el.matches('input,select') ? el : el.querySelector('input,select'); if (f) f.focus({ preventScroll: true }); }, 400);
}
function calc(t){
  $$('.need').forEach(e => e.classList.remove('need'));
  if (t === 'loans') {
    renderLoans();
    const bad = S.loans.find(l => !ready(l));
    if (bad) {
      if (!$(`.loan[data-id="${bad.id}"]`)) { clearLoanFilter(); renderLoans(); }
      const r = $(`.loan[data-id="${bad.id}"]`), keys = [['amount', !(bad.amount > 0), '대출 금액'], ['months', !(bad.months > 0), '기간'], ['method', !bad.method, '상환 방식'], ['grow', bad.method === 'grad' && !(bad.grow > 0), '체증률']].filter(k => k[1]);
      keys.forEach(([k]) => { const e = r && r.querySelector(`[data-k="${k}"]`); if (e) e.classList.add('need'); });
      const first = r && r.querySelector('.need'); if (first) goField(first);
      toast(`대출 ${S.loans.indexOf(bad) + 1}: ${keys.map(k => k[2]).join(', ')} 칸을 채워 주세요`); return;
    }
    renderSched(); $('#schedCard').scrollIntoView({ behavior: 'smooth', block: 'start' }); return;
  }
  if (t === 'dsr') {
    const m = dsrMissing();
    if (m.length) { m.forEach(([id]) => $('#' + id).classList.add('need')); goField($('#' + m[0][0])); toast(m.map(x => x[1]).join(', ') + ' 칸을 채워 주세요'); return; }
    renderDsr(); $('#dsrCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}
document.addEventListener('click', ev => { const b = ev.target.closest('button.calc'); if (b) calc(b.dataset.calc); });
$('#main').addEventListener('input', ev => { ev.target.classList.remove('need'); if (ev.target.closest('#loanTbl')) return; if (ev.target.classList.contains('m')) { moneyInput(ev.target); const k = $('#' + ev.target.id + 'Kor'); if (k) k.textContent = kor(N(ev.target.value)); } }, true);
$('#main').addEventListener('change', ev => { ev.target.classList.remove('need'); if (['nkind', 'rtype'].includes(ev.target.id)) nkindUi(); }, true);
$('#dCopy').onclick = () => { if (!lastDsr) { toast('먼저 DSR을 계산하세요'); return; } copy('DSR 계산\n' + $('#dStat').innerText.replace(/\n/g, ' ') + '\n' + $('#dTbl').innerText); };
bindTabs();
$('#tabs').onTab = t => { if (t === 'dsr') renderDsrLoans(); window.scrollTo({ top: Math.max(0, $('#tabs').getBoundingClientRect().top + window.scrollY - 60), behavior: 'smooth' }); };
$('#dsrCard').classList.remove('hidden');
$('#dStat').innerHTML = statBox([['안내', '<span style="font-size:16px">소득을 넣고 「DSR 계산하기」를 누르세요</span>', 'main']]);
fillRegions(); nkindUi(); clearLoanFilter(); renderLoans();
onRulesLoaded(() => { fillRegions(); renderLoans(); if (lastDsr) renderDsr(); });
window.addEventListener('pageshow', e => { if (e.persisted || $('#lkind').value || val('lq')) { clearLoanFilter(); renderLoans(); } }); // 뒤로 가기·새로고침으로 되살아난 거르기 값 지우기
