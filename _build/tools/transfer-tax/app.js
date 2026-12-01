/* ===== 양도소득세 계산기 ===== */
function adjList(){
  const R = (ruleAt(RULES.mortgage, ymd(today())) || {}).regulated || {};
  return Object.entries(R).map(([k, v]) => v === 'all' ? k.replace('특별시', '') + ' 전 지역' : k.replace('도', '') + ' ' + v.join(', ')).join(' · ');
}
tkInit({
  onChange(){
    const house = $('#kind').value === 'house', h = $('#homes').value;
    show('#houseCard', house); show('#oneBox', house && h === '1'); show('#multiBox', house && (h === '2' || h === '3'));
    $('#adjHint').textContent = '지금의 조정대상지역: ' + adjList() + ' (국토교통부 지정, 바뀌면 이 목록도 바뀝니다)';
  },
  required(){
    const house = $('#kind').value === 'house', h = $('#homes').value, a = parseDate(val('acqDate')), s = parseDate(val('saleDate'));
    return [!$('#kind').value && ['kind', '파는 재산'], !mv('price') && ['price', '판 가격'], val('cost') === '' && ['cost', '산 가격'],
      !a && ['acqDate', '산 날'], !s && ['saleDate', '판 날'], a && s && s < a && ['saleDate', '판 날(산 날보다 뒤)'],
      house && !h && ['homes', '주택 수'], house && h === '1' && !$('#live').value && ['live', '거주 기간'], house && h === '1' && !$('#acqAdj').value && ['acqAdj', '살 때 조정대상지역 여부'],
      house && h > '1' && !$('#adj').value && ['adj', '조정대상지역 여부']];
  },
  onCalc(){
    const sale = parseDate(val('saleDate')), acq = parseDate(val('acqDate')), d = ymd(sale);
    const T = ruleAt(RULES.transferTax, d), IB = ruleAt(RULES.incomeTax, d).brackets;
    const house = $('#kind').value === 'house', homes = +$('#homes').value || 0, owners = +$('#owners').value || 1;
    const P = mv('price'), C = mv('cost'), E = mv('expense'), gain = P - C - E, hold = fullYears(acq, sale);
    const live = Math.min(10, +$('#live').value || 0);
    const one = house && homes === 1, exempt = one && hold >= 2 && ($('#acqAdj').value !== 'yes' || live >= 2);
    const heavy = house && homes >= 2 && $('#adj').value === 'yes' && !$('#except').checked && T.heavy.active;
    const heavyAdd = heavy ? (homes >= 3 ? T.heavy.three : T.heavy.two) : 0;
    let taxGain = Math.max(0, gain), note = '';
    if (exempt && P <= T.highPrice) taxGain = 0;
    else if (exempt) { taxGain = Math.floor(gain * (P - T.highPrice) / P); note = `12억 원 넘는 부분만 과세: 차익 × (${wk(P)} − 12억) ÷ ${wk(P)}`; }
    // 장기보유특별공제: 중과 대상은 없음, 1세대 1주택(보유 3년·거주 2년 이상)은 표2(최대 80%), 그 밖에는 표1(최대 30%)
    let ltgR = 0, ltgNote = '';
    if (!heavy && taxGain > 0 && hold >= 3) {
      if (exempt && live >= 2) {
        const hr = Math.min(T.ltg1.hold * hold, T.ltg1.holdMax), lr = live >= 3 ? Math.min(T.ltg1.live * live, T.ltg1.liveMax) : T.ltg1.live2;
        ltgR = hr + lr; ltgNote = `1세대 1주택: 보유 ${hold}년 ${pctS(hr)} + 거주 ${live}년 ${pctS(lr)}`;
      } else { ltgR = Math.min(T.ltgGeneral.perYear * hold, T.ltgGeneral.max); ltgNote = `보유 ${hold}년 × 2% (최대 30%)`; }
    }
    const ltg = Math.floor(taxGain * ltgR), income = taxGain - ltg;
    // 사람별 계산 (공동명의는 반씩 나누고 각자 기본공제 250만 원)
    const each = income / owners, base = Math.max(0, Math.floor(each) - (income > 0 ? T.basicDeduct : 0));
    const sr = house ? (hold < 1 ? T.shortHouse.lt1 : hold < 2 ? T.shortHouse.lt2 : 0) : (hold < 1 ? T.shortOther.lt1 : hold < 2 ? T.shortOther.lt2 : 0);
    const basicT = prog(base, IB), heavyT = basicT + base * heavyAdd, shortT = base * sr;
    const taxEach = sr ? Math.max(shortT, heavy ? heavyT : 0) : heavy ? heavyT : basicT;
    const rateDesc = sr && shortT >= (heavy ? heavyT : 0) ? `단기 보유 ${pctS(sr)}` : heavy ? `기본세율 ${pctS(rateAt(base, IB))} + 중과 ${pctS(heavyAdd)}` : base ? `기본세율 최고 ${pctS(rateAt(base, IB))} 구간` : '-';
    const tax = floor10(taxEach) * owners, local = floor10(taxEach * T.localRate) * owners, totalT = tax + local;
    const nonTax = exempt && P <= T.highPrice;
    $('#rStat').innerHTML = statBox([
      ['내야 할 세금 (양도세 + 지방소득세)', nonTax ? '0원 <small>(1세대 1주택 비과세)</small>' : gain <= 0 ? '0원 <small>(차익 없음)</small>' : wk(totalT), 'main'],
      ['양도소득세', wk(tax)], ['지방소득세 (10%)', wk(local)],
      ['양도차익', wk(gain)], ['보유 기간', hold + '년' + (hold < 2 ? ' <small>(단기)</small>' : '')],
      ['적용 세율', nonTax || gain <= 0 ? '-' : rateDesc], ['차익 대비 세금', gain > 0 ? pctS(totalT / gain) : '-']
    ]);
    $('#rTbl').innerHTML = rowsHtml(['계산 과정' + (owners > 1 ? ' (2명 합계)' : ''), '금액'], [
      ['판 가격', fmt(P) + '원'], ['산 가격 빼기', '−' + fmt(C) + '원', 'sub'], E && ['필요경비 빼기', '−' + fmt(E) + '원', 'sub'],
      ['양도차익', fmt(gain) + '원', 'sum'],
      exempt && ['1세대 1주택 비과세', nonTax ? '전액 비과세' : '−' + fmt(gain - taxGain) + '원', 'sub', nonTax ? `보유 ${hold}년${$('#acqAdj').value === 'yes' ? `·거주 ${live}년` : ''}, 판 가격 12억 원 이하` : note],
      one && !exempt && ['1세대 1주택 비과세 못 받음', '', 'sub', $('#acqAdj').value === 'yes' && live < 2 && hold >= 2 ? '살 때 조정대상지역이라 2년 이상 거주해야 합니다' : '2년 이상 보유해야 합니다'],
      !nonTax && ['장기보유특별공제', ltg ? '−' + fmt(ltg) + '원' : '0원', 'sub', heavy ? '중과 대상이라 공제 없음' : ltgR ? `${ltgNote} = ${pctS(ltgR)}` : '3년 미만 보유라 공제 없음'],
      !nonTax && ['양도소득금액', fmt(income) + '원', 'sum'],
      !nonTax && income > 0 && ['기본공제 (1인 연 250만 원)', '−' + fmt(Math.min(T.basicDeduct, each) * owners) + '원', 'sub', '같은 해 다른 양도에서 이미 썼으면 빠집니다'],
      !nonTax && ['과세표준', fmt(base * owners) + '원', 'sum', owners > 1 ? `1인당 ${fmt(base)}원` : ''],
      !nonTax && ['양도소득세', fmt(tax) + '원', '', rateDesc],
      !nonTax && ['지방소득세', fmt(local) + '원', 'sub', '양도소득세의 10%'],
      !nonTax && ['합계', fmt(totalT) + '원', 'sum']
    ]);
    const notes = [];
    if (heavy) notes.push(`조정대상지역 다주택 중과가 적용됐습니다 (2026년 5월 10일 이후 양도분, ${homes >= 3 ? '3주택 이상 +30%p' : '2주택 +20%p'}, 장기보유특별공제 없음). 중과 제외 주택에 해당하면 위 체크를 켜 보세요.`);
    if (house && homes >= 2 && $('#adj').value === 'yes' && !T.heavy.active) notes.push('판 날짜가 다주택 중과 한시 배제 기간(2022.5.10~2026.5.9)이라 중과하지 않았습니다.');
    if (exempt && !nonTax) notes.push('12억 원이 넘는 1주택은 비과세가 아니라 일부 과세이므로 꼭 신고해야 합니다.');
    notes.push('신고·납부 기한: 판 날(잔금일)이 속한 달의 말일부터 2개월 안에 예정신고. 지방소득세는 위택스로 함께 신고합니다.');
    notes.push('2027년 이후 장기보유특별공제를 보유 기간 대신 거주 기간 기준으로 바꾸고 다주택 중과를 한시 완화하는 세법 개정안이 국회에서 심의 중입니다. 통과·공포되면 시행일에 맞춰 반영합니다.');
    notes.push('일시적 2주택·상속주택·조합원입주권·분양권 등 특례의 요건 판단은 반영하지 않은 참고용 계산입니다. 큰 금액이면 세무사에게 확인하세요.');
    $('#rNotes').innerHTML = notes.map(x => `<p>${x}</p>`).join('');
  }
});
