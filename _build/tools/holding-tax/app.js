/* ===== 재산세·종합부동산세 계산기 (주택분) ===== */
const HT = () => ruleAt(RULES.holdingTax, ymd(today()));
let seq = 0;
function addHouse(){
  const i = ++seq, d = document.createElement('div'); d.className = 'hrow'; d.dataset.i = i;
  d.innerHTML = `<div><label class="f" for="p${i}">주택 ${$$('#houses .hrow').length + 1} 공시가격</label><input type="text" id="p${i}" class="m" inputmode="numeric" placeholder="예: 800,000,000"><div class="kor" id="p${i}Kor"></div>
    <label class="chk" style="margin:4px 0 0"><input type="checkbox" class="urban" checked><span>도시지역 (도시지역분 0.14% 부과)</span></label></div>
    <button type="button" class="ghost sm del" aria-label="이 주택 지우기">지우기</button>`;
  $('#houses').appendChild(d); renumber();
}
function renumber(){
  const R = $$('#houses .hrow'); R.forEach((r, k) => { r.querySelector('label.f').textContent = `주택 ${k + 1} 공시가격`; r.querySelector('.del').classList.toggle('hidden', R.length === 1); });
  show('#oneCard', R.length === 1); tkHideResult();
}
$('#addHouse').onclick = () => { addHouse(); const r = $$('#houses .hrow').pop(); r.querySelector('input').focus(); };
$('#houses').addEventListener('click', e => { const b = e.target.closest('.del'); if (b) { b.closest('.hrow').remove(); renumber(); } });
addHouse();
const houses = () => $$('#houses .hrow').map(r => ({ id: r.querySelector('input.m').id, p: N(r.querySelector('input.m').value), urban: r.querySelector('.urban').checked }));
tkInit({
  onChange(){ show('#creditBox', $('#one').value === 'yes'); },
  required(){
    const H = houses(), miss = H.filter(h => !h.p).map(h => [h.id, '공시가격']);
    return [...miss.slice(0, 1), H.length === 1 && !$('#one').value && ['one', '1세대 1주택 여부']];
  },
  onCalc(){
    const t = HT(), P = t.property, C = t.comp, H = houses(), one = H.length === 1 && $('#one').value === 'yes';
    // 재산세 (주택별)
    const rows = H.map(h => {
      const ratio = one ? rateAt(h.p, P.fmv1) : P.fmv, base = Math.floor(h.p * ratio / 1000) * 1000;
      const special = one && h.p <= P.specialLimit, prop = floor10(prog(base, special ? P.rates1 : P.rates));
      const urban = h.urban ? floor10(base * P.urban) : 0, edu = floor10(prop * P.edu);
      return Object.assign(h, { ratio, base, special, prop, urban, edu, std: prog(base, P.rates), sum: prop + urban + edu });
    });
    const propSum = rows.reduce((a, r) => a + r.sum, 0), propOnly = rows.reduce((a, r) => a + r.prop, 0);
    // 종합부동산세
    const total = H.reduce((a, h) => a + h.p, 0), deduct = one ? C.deduct1 : C.deduct;
    const cb = Math.floor(Math.max(0, total - deduct) * C.fmv / 1000) * 1000;
    const heavy = H.length >= 3, calc = prog(cb, heavy ? C.rates3 : C.rates);
    // 재산세 중복분 공제: 재산세 × (종부세 과세표준 × 재산세 공정시장가액비율 × 표준세율) ÷ (표준세율로 계산한 재산세)
    const pr = one ? rows[0].ratio : P.fmv, den = rows.reduce((a, r) => a + r.std, 0);
    const credProp = cb && den ? Math.min(propOnly, propOnly * Math.min(1, cb * pr * C.propRateForCredit / den)) : 0;
    const afterProp = Math.max(0, calc - credProp);
    const step = (v, T) => (T.filter(([k]) => v >= k).pop() || [0, 0])[1]; // 나이·보유 연수 구간별 공제율
    const ageR = one ? step(+$('#age').value, C.age) : 0, holdR = one ? step(+$('#hold').value, C.hold) : 0;
    const crR = Math.min(C.creditMax, ageR + holdR), cred = afterProp * crR;
    const comp = floor10(afterProp - cred), farm = floor10(comp * C.farm), compSum = comp + farm;
    $('#rYear').textContent = `${today().getFullYear()}년 세법 기준`;
    $('#rStat').innerHTML = statBox([
      ['1년 보유세 합계', wk(propSum + compSum), 'main'],
      ['재산세 (도시지역분·교육세 포함)', wk(propSum)], ['종합부동산세 (농특세 포함)', compSum ? wk(compSum) : '0원 <small>(과세 대상 아님)</small>'],
      ['공시가격 합계', wk(total)], ['종부세 공제 기준', wk(deduct) + (one ? ' <small>1세대 1주택</small>' : '')]
    ]);
    const L = [];
    rows.forEach((r, k) => {
      L.push([`주택 ${k + 1} 재산세 과세표준`, fmt(r.base) + '원', '', `공시가격 ${wk(r.p)} × ${pctS(r.ratio)}`]);
      L.push(['재산세', fmt(r.prop) + '원', 'sub', r.special ? '1세대 1주택 특례세율 (0.05~0.35%)' : '표준세율 (0.1~0.4%)']);
      if (r.urban) L.push(['도시지역분', fmt(r.urban) + '원', 'sub', '과세표준의 0.14%']);
      L.push(['지방교육세', fmt(r.edu) + '원', 'sub', '재산세의 20%']);
    });
    L.push(['재산세 합계', fmt(propSum) + '원', 'sum']);
    L.push(['종부세 과세표준', fmt(cb) + '원', '', `(공시가격 합계 ${wk(total)} − 공제 ${wk(deduct)}) × ${pctS(C.fmv)}`]);
    if (cb) {
      L.push(['종부세 산출세액', fmt(calc) + '원', 'sub', heavy ? '3주택 이상 세율 (과세표준 12억 원 초과분 2~5%)' : '일반 세율 0.5~2.7%']);
      L.push(['재산세와 겹치는 부분 빼기', '−' + fmt(credProp) + '원', 'sub']);
      if (crR) L.push(['고령자·장기보유 세액공제', '−' + fmt(cred) + '원', 'sub', `나이 ${pctS(ageR)} + 보유 ${pctS(holdR)} (최대 80%)`]);
      L.push(['종합부동산세', fmt(comp) + '원', 'sub']); L.push(['농어촌특별세', fmt(farm) + '원', 'sub', '종부세의 20%']);
    }
    L.push(['종부세 합계', fmt(compSum) + '원', 'sum']);
    $('#rTbl').innerHTML = rowsHtml(['계산 과정', '금액'], L);
    const notes = [];
    notes.push('재산세는 7월(주택분 절반·건물)과 9월(나머지 절반·토지)에 나눠 내고, 연 20만 원 이하면 7월에 한 번에 냅니다. 종부세는 12월 1~15일에 냅니다.');
    notes.push('실제 고지서는 전년도 세금의 일정 비율을 넘지 못하게 하는 세부담 상한과 재산세 과세표준 상한(5%)이 적용돼 이 계산보다 적을 수 있습니다. 지역자원시설세도 따로 붙습니다.');
    if (H.length === 1 && !one) notes.push('세대원이 다른 집을 가지면 1세대 1주택 혜택(재산세 특례, 종부세 12억 원 공제·세액공제)을 받지 못합니다. 부부 공동명의는 각자 9억 원 공제와 1주택 특례 중 고를 수 있습니다.');
    notes.push('2027년분부터 실거주 1주택 공제 14억 원, 공정시장가액비율 상향, 거주기간 공제 등으로 바꾸는 종합부동산세법 개정안이 국회에서 심의 중입니다. 통과·공포되면 시행일에 맞춰 반영합니다.');
    $('#rNotes').innerHTML = notes.map(x => `<p>${x}</p>`).join('');
  }
});
renumber();
