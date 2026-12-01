/* ===== 취득세 계산기 ===== */
const AQ = () => ruleAt(RULES.acqTax, ymd(today()));
function adjList(){
  const R = (ruleAt(RULES.mortgage, ymd(today())) || {}).regulated || {};
  return Object.entries(R).map(([k, v]) => v === 'all' ? k.replace('특별시', '') + ' 전 지역' : k.replace('도', '') + ' ' + v.join(', ')).join(' · ');
}
const LABEL = { buy: ['취득가액 (매매가)', '계약서에 적힌 실제 거래가격'], gift: ['증여받는 집·땅의 시가인정액', '6개월 안의 매매사례가·감정가. 없으면 공시가격(시가표준액)을 넣으세요'], inherit: ['상속받는 재산의 시가표준액', '주택은 공시가격, 토지는 개별공시지가 × 면적'] };
tkInit({
  onChange(){
    const c = $('#cause').value, house = $('#kind').value === 'house', homes = $('#homes').value;
    const [l, h] = LABEL[c] || LABEL.buy; $('#priceL').textContent = l; $('#priceHint').textContent = c ? h : '';
    show('#buyCard', c === 'buy' && house); show('#giftCard', c === 'gift' && house); show('#inhCard', c === 'inherit');
    show('#areaBox', house); show('#tempBox', homes === '2' && $('#adj').value === 'yes'); show('#firstBox', homes === '1');
    $('#oneHome').closest('label').classList.toggle('hidden', !house); $('#farm').closest('label').classList.toggle('hidden', house);
    $('#adjHint').textContent = '지금의 조정대상지역: ' + adjList();
  },
  required(){
    const c = $('#cause').value, house = $('#kind').value === 'house';
    return [!c && ['cause', '취득 방법'], !$('#kind').value && ['kind', '대상'], !mv('price') && ['price', '가격'],
      c === 'buy' && house && !$('#homes').value && ['homes', '주택 수'], c === 'buy' && house && !$('#adj').value && ['adj', '조정대상지역 여부'],
      c === 'gift' && house && !$('#gadj').value && ['gadj', '조정대상지역 여부'], c === 'gift' && house && $('#gadj').value === 'yes' && !$('#gexcept').checked && !mv('pub') && ['pub', '공시가격']];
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
    } else if (c === 'buy') { rate = a.other; edu = 0.004; farm = 0.002; why = '주택 외 부동산 유상 취득 4%'; }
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
    const first = c === 'buy' && house && !heavy && $('#homes').value === '1' && $('#first').checked && P <= a.firstPrice ? Math.min(acq, a.firstCap) : 0;
    const total = acq - first + eduT + farmT;
    $('#rStat').innerHTML = statBox([
      ['내야 할 취득세 합계', wk(total), 'main'],
      ['취득세', wk(acq - first)], ['지방교육세', wk(eduT)], ['농어촌특별세', farmT ? wk(farmT) : '0원'],
      ['가격 대비 합계 세율', pctS(total / P)]
    ]);
    $('#rTbl').innerHTML = rowsHtml(['세목', '금액'], [
      ['과세표준', fmt(P) + '원'],
      ['취득세', fmt(acq) + '원', '', why],
      first && ['생애최초 주택 감면', '−' + fmt(first) + '원', 'sub', '취득세에서 최대 200만 원 (2028.12.31까지)'],
      ['지방교육세', fmt(eduT) + '원', 'sub', heavy ? '중과 시 0.4%' : `과세표준의 ${pctS(edu)}`],
      ['농어촌특별세', fmt(farmT) + '원', 'sub', small ? '85㎡ 이하 주택이라 비과세' : farm ? `과세표준의 ${pctS(farm)}` : '특례세율이라 없음'],
      ['합계', fmt(total) + '원', 'sum']
    ]);
    const notes = [];
    notes.push(c === 'buy' ? '신고·납부 기한: 잔금일(등기일이 빠르면 등기일)부터 60일 안.' : c === 'gift' ? '신고·납부 기한: 증여받은 날이 속한 달의 말일부터 3개월 안.' : '신고·납부 기한: 사망한 날이 속한 달의 말일부터 6개월 안.');
    if (c === 'buy' && house) notes.push('주택 수에는 세대원(배우자·30세 미만 미혼 자녀 등)의 주택과 2020년 8월 12일 이후 얻은 분양권·입주권·주거용 오피스텔이 포함됩니다. 공시가격 1억 원 이하 주택 등은 빠집니다.');
    if ($('#temp').checked && !$('#tempBox').classList.contains('hidden')) notes.push('일시적 2주택은 기존 집을 3년 안에 팔지 않으면 중과세율(8%)과의 차액을 추징합니다.');
    if (c === 'gift') notes.push('증여받으면 증여세도 따로 냅니다. 증여세 계산기에서 함께 확인하세요.');
    notes.push('지방교육세·농어촌특별세는 감면 전 세액 기준으로 계산했습니다. 법인 취득, 인구감소지역 특례, 출산·양육 주택 감면 등은 반영하지 않은 참고용 계산입니다.');
    $('#rNotes').innerHTML = notes.map(x => `<p>${x}</p>`).join('');
  }
});
