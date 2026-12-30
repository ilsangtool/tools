/* ===== 취득세 계산기 ===== */
const AQ = () => ruleAt(RULES.acqTax, ymd(today()));
function adjList(){
  const R = (ruleAt(RULES.mortgage, ymd(today())) || {}).regulated || {};
  return Object.entries(R).map(([k, v]) => v === 'all' ? k.replace('특별시', '') + ' 전 지역' : k.replace('도', '') + ' ' + v.join(', ')).join(' · ');
}
const LABEL = { buy: ['취득가액 (매매가)', '계약서에 적힌 실제 거래가격'], gift: ['증여받는 집·땅의 시가인정액', '6개월 안의 매매사례가·감정가. 없으면 공시가격(시가표준액)을 넣으세요'], inherit: ['상속받는 재산의 시가표준액', '주택은 공시가격, 토지는 개별공시지가 × 면적'] };
tkInit({
  onChange(){
    const c = $('#cause').value, house = $('#kind').value === 'house', ot = $('#kind').value === 'officetel', homes = $('#homes').value, f = AQ().first || {};
    const otFirst = ot && c === 'buy' && f.officetel;
    const [l, h] = LABEL[c] || LABEL.buy; $('#priceL').textContent = l; $('#priceHint').textContent = c ? h : '';
    show('#buyCard', c === 'buy' && house); show('#giftCard', c === 'gift' && house); show('#inhCard', c === 'inherit');
    show('#areaBox', house); show('#tempBox', homes === '2' && $('#adj').value === 'yes');
    show('#redCard', c === 'buy' && (house || otFirst)); show('#firstOpt', $('#first').checked); show('#youthBox', !!f.capYouth); show('#firstTypeBox', !ot); show('#birthBox', !ot); show('#unsoldBox', !ot);
    if (ot) { $('#birth').checked = false; $('#unsold').checked = false; } show('#birthOpt', $('#birth').checked);
    $('#oneHome').closest('label').classList.toggle('hidden', !house); $('#farm').closest('label').classList.toggle('hidden', house || ot);
    $('#adjHint').textContent = '지금의 조정대상지역: ' + adjList();
  },
  required(){
    const c = $('#cause').value, house = $('#kind').value === 'house';
    return [!c && ['cause', '취득 방법'], !$('#kind').value && ['kind', '대상'], !mv('price') && ['price', '가격'],
      c === 'buy' && house && !$('#homes').value && ['homes', '주택 수'], c === 'buy' && house && !$('#adj').value && ['adj', '조정대상지역 여부'],
      c === 'gift' && house && !$('#gadj').value && ['gadj', '조정대상지역 여부'], c === 'buy' && house && $('#first').checked && !$('#firstType').value && ['firstType', '생애최초 주택 종류'], c === 'buy' && house && $('#birth').checked && !$('#birthWhen').value && ['birthWhen', '출산 시기'], c === 'gift' && house && $('#gadj').value === 'yes' && !$('#gexcept').checked && !mv('pub') && ['pub', '공시가격']];
  },
  onCalc(){
    const a = AQ(), c = $('#cause').value, house = $('#kind').value === 'house', P = mv('price'), small = house && $('#small').checked;
    let rate, edu, farm, why, heavy = false;
    if (c === 'buy' && house) {
      const homes = +$('#homes').value, adj = $('#adj').value === 'yes';
      const h = adj ? (homes >= 3 ? a.heavy3 : homes === 2 && !$('#temp').checked ? a.heavy2 : 0) : (homes >= 4 ? a.heavy3 : homes === 3 ? a.heavy2 : 0);
      if (h) { heavy = true; rate = h; edu = 0.004; farm = small ? 0 : (h === a.heavy3 ? 0.01 : 0.006); why = `${adj ? '조정대상지역' : '비조정지역'} ${homes >= 4 ? '4주택 이상' : homes + '주택'} 중과 ${pctS(h)}`; }
      else {
        const [t1, t2] = a.houseTiers;
        rate = P <= t1 ? 0.01 : P > t2 ? 0.03 : Math.round((P * 2 / 3 / 1e8 - 3) * 1e4) / 1e4 / 100;
        edu = rate * 0.1; farm = small ? 0 : 0.002; why = P <= t1 ? '6억 원 이하 1%' : P > t2 ? '9억 원 초과 3%' : `6억~9억 원: (가격 × 2/3억 − 3)% = ${pctS(rate)}`;
        if (homes === 2 && adj) why += ' (일시적 2주택)';
      }
    } else if (c === 'buy') { rate = a.other; edu = 0.004; farm = 0.002; why = $('#kind').value === 'officetel' ? '오피스텔은 주거용이어도 취득세는 주택 외 건축물 4%' : '주택 외 부동산 유상 취득 4%'; }
    else if (c === 'gift') {
      const hv = house && $('#gadj').value === 'yes' && !$('#gexcept').checked && mv('pub') >= a.giftHeavyPrice;
      if (hv) { heavy = true; rate = a.giftHeavy; edu = 0.004; farm = small ? 0 : 0.01; why = '조정대상지역 공시가격 3억 원 이상 주택 증여 중과 12%'; }
      else { rate = a.gift; edu = 0.003; farm = small ? 0 : 0.002; why = '증여 취득 3.5%'; }
    } else {
      if (house && $('#oneHome').checked) { rate = a.inheritOneHome; edu = 0.0016; farm = 0; why = '무주택 상속인의 1가구 1주택 상속 특례 0.8%'; }
      else if (!house && $('#farm').checked) { rate = a.inheritFarm; edu = 0.0006; farm = 0.002; why = '농지 상속 2.3%'; }
      else { rate = a.inherit; edu = 0.0016; farm = small ? 0 : 0.002; why = '상속 취득 2.8%'; }
    }
    const acq = floor10(P * rate), eduT = floor10(P * edu), farmT = floor10(P * farm);
    // 감면: 생애최초·출산양육·지방 미분양 중 유리한 하나 (지특법 제180조 중복 감면 배제)
    const buyHouse = c === 'buy' && house, homes = +$('#homes').value || 0, cand = [], skip = [];
    const ot = c === 'buy' && $('#kind').value === 'officetel', f = a.first || { cap: a.firstCap, capSmall: a.firstCap, price: a.firstPrice };
    if ((buyHouse || (ot && f.officetel)) && $('#first').checked) {
      const youth = f.capYouth && $('#youth').checked;
      let cap = ot || $('#firstType').value === 'general' ? f.cap : f.capSmall;
      if (youth) cap = Math.max(cap, f.capYouth);
      if (P > f.price) skip.push('생애최초: 12억 원 초과'); else if (buyHouse && (homes !== 1 || heavy)) skip.push('생애최초: 산 뒤 1주택이어야 함');
      else cand.push({ k: 'first', n: '생애최초 ' + (ot ? '주거용 오피스텔' : '주택') + ' 감면', v: Math.min(acq, cap), note: `최대 ${wk(cap)}${youth ? ` (만 ${f.youthAge}세 미만)` : ''} (${f.until ? f.until.replace(/-/g, '.') : '2028.12.31'}까지)` });
    }
    let birthLater = 0;
    if (buyHouse && $('#birth').checked && a.birth) {
      const b = a.birth;
      if (P > b.price) skip.push('출산·양육: 12억 원 초과'); else if (homes !== 1 || heavy) skip.push('출산·양육: 1가구 1주택이어야 함');
      else if ($('#birthWhen').value === 'soon') birthLater = Math.min(acq, b.cap);
      else cand.push({ k: 'birth', n: '출산·양육 주택 감면', v: Math.min(acq, b.cap), note: `최대 ${wk(b.cap)}` });
    }
    if (buyHouse && $('#unsold').checked && a.unsold) {
      const u = a.unsold;
      if (P > u.price) skip.push('지방 미분양: 6억 원 초과'); else if (ymd(today()) > u.until) skip.push('지방 미분양: 감면 기한 지남');
      else cand.push({ k: 'unsold', n: '지방 미분양 아파트 감면', v: floor10(acq * u.rate), note: `취득세의 ${pctS(u.rate)} (지자체 조례로 ${pctS(u.localMax)} 더 깎아 줄 수 있음)` });
    }
    const best = cand.sort((x, y) => y.v - x.v)[0], red = best ? best.v : 0;
    const eduRed = acq ? floor10(eduT * red / acq) : 0; // 감면한 비율만큼 지방교육세도 줄어듦
    const refund = Math.max(0, birthLater - red);
    const total = acq - red + eduT - eduRed + farmT;
    $('#rStat').innerHTML = statBox([
      ['내야 할 취득세 합계', wk(total), 'main'],
      ['취득세', wk(acq - red)], ['지방교육세', wk(eduT - eduRed)], ['농어촌특별세', farmT ? wk(farmT) : '0원'],
      ['가격 대비 합계 세율', pctS(total / P)],
      refund && ['출산 후 돌려받을 수 있는 금액', wk(refund) + ' <small>(경정청구)</small>']
    ]);
    $('#rTbl').innerHTML = rowsHtml(['세목', '금액'], [
      ['과세표준', fmt(P) + '원'],
      ['취득세', fmt(acq) + '원', '', why],
      best && [best.n, '−' + fmt(red) + '원', 'sub', best.note + (cand.length > 1 ? ' · 감면은 겹쳐 받을 수 없어 가장 큰 것 적용' : '')],
      ['지방교육세', fmt(eduT - eduRed) + '원', 'sub', (heavy ? '중과 시 0.4%' : `과세표준의 ${pctS(edu)}`) + (eduRed ? ` · 감면 비율만큼 ${fmt(eduRed)}원 줄어듦` : '')],
      ['농어촌특별세', fmt(farmT) + '원', 'sub', small ? '85㎡ 이하 주택이라 비과세' : farm ? `과세표준의 ${pctS(farm)}` : '특례세율이라 없음'],
      ['합계', fmt(total) + '원', 'sum']
    ]);
    const notes = [];
    notes.push(c === 'buy' ? '신고·납부 기한: 잔금일(등기일이 빠르면 등기일)부터 60일 안.' : c === 'gift' ? '신고·납부 기한: 증여받은 날이 속한 달의 말일부터 3개월 안.' : '신고·납부 기한: 사망한 날이 속한 달의 말일부터 6개월 안.');
    if (ot) notes.push('주거용 오피스텔은 취득세율이 4%(합계 4.6%)로 주택보다 높지만, 산 뒤에는 주택 수에 들어갑니다 (2020년 8월 12일 이후 취득분).' + (f.officetel ? '' : ' 생애최초 감면은 2027년 1월 1일 취득분부터 12억 원 이하 주거용 오피스텔에도 적용됩니다.'));
    if (c === 'buy' && house) notes.push('주택 수에는 세대원(배우자·30세 미만 미혼 자녀 등)의 주택과 2020년 8월 12일 이후 얻은 분양권·입주권·주거용 오피스텔이 포함됩니다. 공시가격 1억 원 이하 주택 등은 빠집니다.');
    if ($('#temp').checked && !$('#tempBox').classList.contains('hidden')) notes.push('일시적 2주택은 기존 집을 3년(기존 집과 새 집이 모두 조정대상지역이면 2년, 2026년 10월 1일 이후 취득분부터. 2026년 8월 26일 이전 계약·계약금 지급분은 3년) 안에 팔지 않으면 중과세율(8%)과의 차액을 추징합니다.');
    if (refund) notes.push(`<b>출산 전에 산 경우:</b> 지금은 위 금액을 내고, 아이를 낳은 뒤 위택스나 시·군·구청에 경정청구(감면 신청)하면 최대 ${wk(refund)}을 돌려받습니다${red ? ' (지금 받는 다른 감면과의 차액)' : ''}. 출산일 전 1년 안에 산 집이어야 하고, 청구는 신고 기한 다음 날부터 5년 안에 해야 합니다.`);
    skip.forEach(x => notes.push('감면 적용 안 됨 — ' + x));
    if (red) notes.push('감면을 받으면 3개월 안에 전입해 3년 이상 살아야 하고, 그 전에 팔거나 임대하면 감면받은 세금과 가산세를 다시 냅니다 (생애최초는 3개월 안 추가 주택 취득도 추징).');
    if (c === 'buy') notes.push('배우자·부모·자녀에게 시세보다 3억 원 이상 또는 30% 이상 싸게 사면 증여로 보고 증여 취득세율(3.5% 등)을 매깁니다 (2026년부터).');
    if (c === 'gift') notes.push('증여받으면 증여세도 따로 냅니다. 증여세 계산기에서 함께 확인하세요.');
    notes.push('감면받은 세액에 붙을 수 있는 농어촌특별세와 법인 취득, 지자체 조례 감면은 반영하지 않은 참고용 계산입니다. 최종 세액은 위택스 신고 화면에서 확인하세요.');
    $('#rNotes').innerHTML = notes.map(x => `<p>${x}</p>`).join('');
  }
});
