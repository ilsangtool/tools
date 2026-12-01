/* ===== 증여세 계산기 ===== */
const G = () => ruleAt(RULES.giftTax, ymd(today()));
// 주는 사람 → 고를 수 있는 받는 사람과 공제 구분 (lin: 직계비속이 받음 → 나이에 따라 공제가 다름)
const PAIRS = {
  parent: [['child', '아들·딸', 'lin'], ['childInlaw', '사위·며느리', 'relative']],
  grand: [['grandchild', '손자·손녀 (외손 포함)', 'lin'], ['grandInlaw', '손자사위·손자며느리', 'relative']],
  spouse: [['spouse', '아내·남편', 'spouse']],
  child: [['parent', '아버지·어머니', 'ascend']],
  grandchild: [['grandparent', '할아버지·할머니', 'ascend']],
  inlaw: [['childInlaw', '사위·며느리', 'relative']],
  sibling: [['sibling', '형제자매', 'relative']],
  relative: [['kin', '조카·사촌 등 친척', 'relative']],
  other: [['other', '그 밖의 사람', 'other']]
};
const pair = () => (PAIRS[$('#giver').value] || []).find(p => p[0] === $('#taker').value);
function relOf(){
  const p = pair(); if (!p) return '';
  if (p[2] !== 'lin') return p[2];
  const a = $('#age').value; return a === 'minor' ? 'linealMinor' : a ? 'lineal' : '';
}
const skipGen = () => $('#giver').value === 'grand' && $('#taker').value === 'grandchild' && !$('#parentDead').checked;
$('#giver').addEventListener('change', () => {
  const L = PAIRS[$('#giver').value] || [], t = $('#taker');
  t.disabled = !L.length;
  t.innerHTML = (L.length > 1 ? '<option value="" selected disabled>선택하세요</option>' : '') + L.map(([v, n]) => `<option value="${v}">${n}</option>`).join('');
}, true); // 받는 사람 목록을 먼저 채운 뒤 공통 처리(onChange)가 돌게 함
tkInit({
  onChange(){
    const p = pair(), lin = !!p && p[2] === 'lin';
    show('#ageBox', lin); show('#linealBox', lin); show('#skipBox', lin && $('#giver').value === 'grand');
    if (!lin) { $('#marriage').checked = false; $('#age').value = ''; }
    if ($('#skipBox').classList.contains('hidden')) $('#parentDead').checked = false;
    const r = relOf(), d = r && G().deduct[r];
    $('#relHint').textContent = !p ? '' : lin && !r ? '받는 사람이 성인인지 미성년자인지에 따라 공제가 다릅니다 (성인 5천만 원, 미성년 2천만 원).' :
      r === 'other' ? '친척이 아닌 사람에게 받으면 증여재산 공제가 없습니다.' :
      `공제 한도: 10년 동안 ${wk(d)}${r === 'relative' ? ' (6촌 이내 혈족·4촌 이내 인척)' : ''}${skipGen() ? ' · 손자녀에게 바로 주면 세금 30% 할증' : ''}`;
  },
  required(){
    const p = pair();
    return [!$('#giver').value && ['giver', '주는 사람'], !$('#taker').value && ['taker', '받는 사람'], p && p[2] === 'lin' && !$('#age').value && ['age', '받는 사람 나이'], !mv('amount') && ['amount', '받는 재산']];
  },
  onCalc(){
    const g = G(), rel = relOf(), lin = rel === 'lineal' || rel === 'linealMinor';
    const amount = mv('amount'), debt = Math.min(mv('debt'), amount), prior = mv('prior'), priorTax = mv('priorTax'), used = mv('usedDeduct');
    const value = amount - debt + prior; // 증여세 과세가액 (10년 합산)
    const limit = g.deduct[rel] || 0, deduct = Math.min(value, Math.max(0, limit - used));
    const mb = lin && $('#marriage').checked ? Math.min(g.marriageBirth, value - deduct) : 0;
    let base = Math.max(0, value - deduct - mb); base = Math.floor(base / 1000) * 1000; // 과세표준 천원 미만 버림
    const small = base > 0 && base < g.minTax;
    if (small) base = 0;
    const calc = prog(base, g.brackets);
    const surRate = skipGen() ? (rel === 'linealMinor' && amount + prior > g.skipGenBigLimit ? g.skipGenMinorBig : g.skipGen) : 0;
    const sur = calc * surRate, credPrior = Math.min(priorTax, calc + sur);
    const credFile = $('#onTime').checked ? Math.max(0, calc + sur - credPrior) * g.filingCredit : 0;
    const pay = floor10(Math.max(0, calc + sur - credPrior - credFile));
    const marginal = base > 0 ? rateAt(base, g.brackets) : 0;
    $('#rStat').innerHTML = statBox([
      ['내야 할 증여세', pay ? wk(pay) : '0원 <small>(낼 세금 없음)</small>', 'main'],
      ['과세표준', wk(base)],
      ['적용 최고 세율', marginal ? pctS(marginal) + (surRate ? ` <small>+할증 ${pctS(surRate)}</small>` : '') : '-'],
      ['받은 재산 대비 세금', amount ? pctS(pay / amount) : '-'],
      ['공제 (10년 한도)', wk(deduct + mb)]
    ]);
    $('#rTbl').innerHTML = rowsHtml(['계산 과정', '금액'], [
      ['이번에 받는 재산', fmt(amount) + '원'],
      debt && ['떠안는 빚 빼기', '−' + fmt(debt) + '원', 'sub', '이 부분은 주는 사람에게 양도소득세가 나올 수 있습니다'],
      prior && ['10년 안에 같은 사람에게 받은 증여 더하기', '+' + fmt(prior) + '원', 'sub'],
      ['증여세 과세가액', fmt(value) + '원', 'sum'],
      ['증여재산 공제 (' + $('#giver').selectedOptions[0].text.split(' (')[0] + ' → ' + $('#taker').selectedOptions[0].text.split(' (')[0] + ($('#age').value ? ($('#age').value === 'minor' ? ', 미성년' : ', 성인') : '') + ')', '−' + fmt(deduct) + '원', 'sub', `10년 한도 ${wk(limit)}${used ? ` 중 다른 증여에 ${wk(used)} 사용` : ''}`],
      mb && ['혼인·출산 증여 공제', '−' + fmt(mb) + '원', 'sub', '평생 1억 원 한도'],
      ['과세표준', fmt(base) + '원', 'sum', small ? '50만 원 미만이라 세금을 매기지 않습니다' : '천 원 미만 버림'],
      ['산출세액', fmt(calc) + '원', '', base ? `${pctS(marginal)} 구간 · 누진 계산` : ''],
      sur && ['세대생략 할증', '+' + fmt(sur) + '원', 'sub', `산출세액의 ${pctS(surRate)}`],
      credPrior && ['10년 안에 낸 증여세 빼기', '−' + fmt(credPrior) + '원', 'sub'],
      credFile && ['신고세액공제', '−' + fmt(credFile) + '원', 'sub', '기한 안 신고 3%'],
      ['내야 할 증여세', fmt(pay) + '원', 'sum']
    ]);
    const notes = [];
    if (!pay && value > 0) notes.push(`공제 안이라 세금은 없지만, 나중에 자금 출처를 밝히기 쉽게 신고해 두는 것이 좋습니다.`);
    if (pay > 10000000) notes.push(`1천만 원이 넘으면 2개월 안에 나눠 낼 수 있습니다${pay > 20000000 ? ' (2천만 원 초과는 담보를 내고 최대 5년 연부연납 가능)' : ''}.`);
    if (rel === 'other') notes.push('친족이 아닌 사람에게 받은 증여는 공제가 없습니다.');
    notes.push(`신고·납부 기한: 받은 날이 속한 달의 말일부터 3개월 (홈택스 신고). 부동산은 시가(매매사례가액·감정가)로, 시가가 없으면 공시가격으로 평가합니다.`);
    notes.push('세율: 과세표준 1억 이하 10%, 5억 이하 20%, 10억 이하 30%, 30억 이하 40%, 30억 초과 50%. 감정평가수수료 공제·창업자금 등 특례는 반영하지 않은 참고용 계산입니다.');
    $('#rNotes').innerHTML = notes.map(x => `<p>${x}</p>`).join('');
  }
});
