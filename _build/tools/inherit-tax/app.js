/* ===== 상속세 계산기 ===== */
const H = () => ruleAt(RULES.inheritTax, ymd(today()));
tkInit({
  onChange(){
    const sp = $('#spouse').value === 'yes', kids = $('#kids').value;
    show('#spouseBox', sp); show('#parentBox', kids === '0'); show('#cohabitBox', $('#cohabit').checked);
    const non = $('#resident').value === 'no';
    $('#resHint').textContent = non ? '비거주자가 돌아가시면 국내 재산에만 상속세를 매기고, 공제는 기초공제 2억 원만 받습니다 (배우자·일괄·금융재산 공제 없음). 국내 재산만 넣으세요.' : '';
  },
  required(){
    return [!$('#resident').value && ['resident', '돌아가신 분이 사는 곳'], !mv('assets') && ['assets', '상속재산 총액'], !$('#spouse').value && ['spouse', '배우자'], !$('#kids').value && ['kids', '자녀 수'],
      $('#cohabit').checked && !mv('house') && ['house', '동거주택 가격']];
  },
  onCalc(){
    const h = H(), A = mv('assets'), F = Math.min(mv('fin'), A), D = mv('debt'), prior = mv('prior'), priorTax = mv('priorTax');
    const sp = $('#spouse').value === 'yes', kids = +$('#kids').value || 0, parents = kids ? 0 : +$('#parents').value || 0;
    // 장례비: 증빙이 없어도 500만 원, 많아도 1,000만 원까지 + 봉안시설 500만 원
    const fIn = mv('funeral'), funeral = Math.min(h.funeral.max, Math.max(h.funeral.min, fIn)) + ($('#columbarium').checked ? h.funeral.columbarium : 0);
    const V = Math.max(0, A - D - funeral) + prior; // 상속세 과세가액
    // 인적공제: 기초 2억 + 그 밖의 인적공제 vs 일괄 5억
    const ages = val('minorAges').split(/[,\s]+/).map(Number).filter(x => x >= 0 && x < h.minorAge);
    const minorY = ages.reduce((a, x) => a + (h.minorAge - x), 0), disY = Math.max(0, +val('disabledYears') || 0), elders = +$('#elders').value || 0;
    const otherP = kids * h.child + minorY * h.minorPerYear + elders * h.elder + disY * h.disabledPerYear;
    const non = $('#resident').value === 'no', spouseOnly = sp && !kids && !parents;
    const useLump = !non && !spouseOnly && h.lump > h.basic + otherP, personal = non ? h.basic : spouseOnly ? h.basic + otherP : Math.max(h.lump, h.basic + otherP);
    // 배우자 상속공제: 실제 받은 금액 (법정상속분·30억 한도), 적어도 5억
    const share = !sp ? 0 : kids ? 1.5 / (1.5 + kids) : parents ? 1.5 / (1.5 + parents) : 1;
    const legal = Math.max(0, (A + prior - D) * share), actual = val('spouseGet') === '' ? legal : mv('spouseGet');
    const spD = sp && !non ? Math.max(h.spouseMin, Math.min(actual, legal, h.spouseMax)) : 0;
    const finD = !F || non ? 0 : F <= h.fin.full ? F : Math.max(h.fin.flat, Math.min(F * h.fin.rate, h.fin.max));
    const coD = $('#cohabit').checked && !non ? Math.min(mv('house'), h.cohabit, A) : 0;
    const total = personal + spD + finD + coD, cap = Math.max(0, V - prior); // 공제 한도: 과세가액에서 사전증여분은 공제 못 받음
    const used = Math.min(total, cap);
    let base = Math.max(0, V - used); base = Math.floor(base / 1000) * 1000;
    const small = base > 0 && base < 500000; if (small) base = 0;
    const calc = prog(base, h.brackets), credPrior = Math.min(priorTax, calc);
    const credFile = $('#onTime').checked ? (calc - credPrior) * h.filingCredit : 0;
    const pay = floor10(Math.max(0, calc - credPrior - credFile)), marginal = base ? rateAt(base, h.brackets) : 0;
    $('#rStat').innerHTML = statBox([
      ['내야 할 상속세', pay ? wk(pay) : '0원 <small>(낼 세금 없음)</small>', 'main'],
      ['과세표준', wk(base)], ['적용 최고 세율', marginal ? pctS(marginal) : '-'],
      ['공제 합계', wk(used)], ['상속재산 대비 세금', A ? pctS(pay / A) : '-']
    ]);
    $('#rTbl').innerHTML = rowsHtml(['계산 과정', '금액'], [
      ['상속재산 총액', fmt(A) + '원'],
      D && ['빚 빼기', '−' + fmt(D) + '원', 'sub'],
      ['장례비 빼기', '−' + fmt(funeral) + '원', 'sub', fIn ? '' : '입력하지 않아 기본 500만 원 적용'],
      prior && ['사전 증여 더하기', '+' + fmt(prior) + '원', 'sub'],
      ['상속세 과세가액', fmt(V) + '원', 'sum'],
      [non ? '기초공제' : useLump ? '일괄공제' : '기초공제 + 인적공제', '−' + fmt(personal) + '원', 'sub', non ? '비거주자는 기초공제 2억 원만 받습니다' : spouseOnly ? '배우자 혼자 상속받으면 일괄공제를 쓸 수 없습니다' : useLump ? `기초 2억 + 인적 ${wk(otherP)}보다 커서 일괄 5억 적용` : `기초 2억 + 자녀·미성년·연로·장애인 공제 ${wk(otherP)}`],
      sp && !non && ['배우자 상속공제', '−' + fmt(spD) + '원', 'sub', `법정상속분 한도 ${wk(legal)} · 최소 5억, 최대 30억`],
      finD && ['금융재산 상속공제', '−' + fmt(finD) + '원', 'sub', '2천만 원 이하 전액, 1억 이하 2천만 원, 초과는 20% (최대 2억)'],
      coD && ['동거주택 상속공제', '−' + fmt(coD) + '원', 'sub', '최대 6억'],
      total > cap && ['공제 한도 때문에 못 받는 공제', '+' + fmt(total - cap) + '원', 'sub', '사전 증여분은 공제 한도에서 빠집니다'],
      ['과세표준', fmt(base) + '원', 'sum', small ? '50만 원 미만이라 세금을 매기지 않습니다' : ''],
      ['산출세액', fmt(calc) + '원'],
      credPrior && ['사전 증여 때 낸 증여세 빼기', '−' + fmt(credPrior) + '원', 'sub'],
      credFile && ['신고세액공제', '−' + fmt(credFile) + '원', 'sub', '기한 안 신고 3%'],
      ['내야 할 상속세', fmt(pay) + '원', 'sum']
    ]);
    const notes = [];
    if (sp && val('spouseGet') === '') notes.push('배우자가 법정상속분만큼 받는다고 계산했습니다. 배우자가 실제로 더 적게 받으면 배우자 공제가 줄어 세금이 늘어납니다.');
    if (!pay) notes.push(`공제 안이라 상속세가 없습니다. 그래도 부동산을 물려받았다면 나중에 팔 때 양도소득세를 줄이려면 시가(감정가)로 신고해 두는 것이 유리할 수 있습니다.`);
    if (pay > 20000000) notes.push('2천만 원이 넘으면 담보를 내고 최대 10년 동안 나눠 낼 수 있습니다 (연부연납).');
    if (prior) notes.push('사전 증여분의 공제 한도는 증여 때 받은 공제를 따지지 않고 보수적으로 계산했습니다. 실제로는 공제가 조금 더 인정될 수 있습니다.');
    const dd = parseDate(val('death'));
    if (dd) { const m = non ? 9 : 6, end = new Date(dd.getFullYear(), dd.getMonth() + 1 + m, 0); notes.unshift(`<b>신고·납부 기한: ${end.getFullYear()}년 ${end.getMonth() + 1}월 ${end.getDate()}일</b> (돌아가신 달 말일부터 ${m}개월). 사전 증여는 돌아가신 날로부터 상속인 10년·그 밖의 사람 5년 안의 것만 더합니다.`); }
    notes.push(non ? '비거주자 상속은 돌아가신 달 말일부터 9개월 안에 신고합니다.' : '신고·납부 기한: 사망한 날이 속한 달의 말일부터 6개월. 상속인 모두가 함께 내야 하며, 각자 받은 재산 한도까지 연대 책임이 있습니다.');
    notes.push('가업·영농 상속공제, 재해손실 공제, 상속인이 아닌 사람에게 남긴 유증 등은 반영하지 않은 참고용 계산입니다.');
    $('#rNotes').innerHTML = notes.map(x => `<p>${x}</p>`).join('');
  }
});
