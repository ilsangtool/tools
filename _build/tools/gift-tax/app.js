/* ===== 증여세 계산기 ===== */
const G = () => ruleAt(RULES.giftTax, ymd(today()));
const REL = { spouse: '배우자', lineal: '직계존속 → 성인 자녀', linealMinor: '직계존속 → 미성년 자녀', ascend: '직계비속 → 부모', relative: '그 밖의 친족', other: '친족 아닌 사람' };
// 주는 사람 + 받는 사람 → 증여재산 공제 구분
function relOf(){
  const g = $('#giver').value, t = $('#taker').value;
  if (!g) return '';
  if (g === 'parent' || g === 'grand') return t === 'minor' ? 'linealMinor' : t ? 'lineal' : '';
  return { spouse: 'spouse', child: 'ascend', grandchild: 'ascend', relative: 'relative', other: 'other' }[g];
}
const skipGen = () => $('#giver').value === 'grand' && !$('#parentDead').checked;
tkInit({
  onChange(){
    const g = $('#giver').value, lin = g === 'parent' || g === 'grand';
    show('#linealBox', lin); show('#skipBox', g === 'grand');
    if (!lin) $('#marriage').checked = false;
    if (g !== 'grand') $('#parentDead').checked = false;
    const r = relOf(), d = r && G().deduct[r];
    $('#relHint').textContent = !r ? '' : r === 'other' ? '친족이 아닌 사람에게 받으면 증여재산 공제가 없습니다.' :
      `공제 한도: 10년 동안 ${wk(d)}${r === 'ascend' ? ' (자녀·손자녀가 부모·조부모에게 줄 때)' : ''}${g === 'grand' ? ' · 손자녀에게 바로 주면 세금 30% 할증' : ''}`;
  },
  required(){
    const g = $('#giver').value, lin = g === 'parent' || g === 'grand';
    return [!g && ['giver', '주는 사람'], !$('#taker').value && ['taker', '받는 사람'], !mv('amount') && ['amount', '받는 재산']];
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
      ['증여재산 공제 (' + REL[rel] + ')', '−' + fmt(deduct) + '원', 'sub', `10년 한도 ${wk(limit)}${used ? ` 중 다른 증여에 ${wk(used)} 사용` : ''}`],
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
