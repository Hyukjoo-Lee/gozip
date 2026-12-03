// 가짜 데이터(테스트용). 실제 현장·고객 정보가 아닙니다.
// 날짜는 오늘 기준으로 만들어서, 언제 넣어도 '시공중', '연체', '이번 주 공정'이 골고루 보이게 합니다.
// 사용: 개발 모드에서 왼쪽 메뉴 아래 '가짜 데이터 넣기' 버튼, 또는 계산 검증 테스트(calc.test.js)
import { COLS } from '../lib/constants.js'
import { addDays, today } from '../lib/util.js'

export function makeSample(base = today()) {
  const d = (n) => addDays(base, n)
  const at = new Date().toISOString()
  const S = Object.fromEntries(COLS.map((c) => [c, []]))
  const add = (col, rows) => rows.forEach((r) => S[col].push({ ...r, updatedAt: at }))

  // ---- 현장 ----
  add('projects', [
    { id: 'demo-p1', name: '가짜아파트 101동 1203호', client: '테스트고객1', phone: '010-0000-0001', address: '서울시 가상구 예시로 1', area: 34, status: '시공중', start: d(-12), end: d(16), contract: 48000000, memo: '테스트용 가짜 현장입니다.' },
    { id: 'demo-p2', name: '샘플빌라 3층', client: '테스트고객2', phone: '010-0000-0002', address: '경기도 예시시 샘플길 22', area: 24, status: '계약', start: d(9), end: d(30), contract: 26500000, memo: '' },
    { id: 'demo-p3', name: '연습상가 1층 카페', client: '테스트고객3', phone: '010-0000-0003', address: '서울시 가상구 연습로 7', area: 18, status: '견적', start: '', end: '', startTbd: true, contract: 0, memo: '견적 비교 중' },
    { id: 'demo-p4', name: '모의오피스텔 805호', client: '테스트고객4', phone: '010-0000-0004', address: '인천시 예시구 모의대로 80', area: 12, status: '완료', start: d(-75), end: d(-50), contract: 15800000, memo: '' },
    { id: 'demo-p5', name: '예시주택 리모델링', client: '테스트고객5', phone: '010-0000-0005', address: '경기도 예시군 마을길 5', area: 45, status: '상담', start: '', end: '', contract: 0, memo: '현장 실측 예정' },
    { id: 'demo-p6', name: '가상아파트 202동 502호', client: '테스트고객6', phone: '010-0000-0006', address: '서울시 가상구 예시로 2', area: 32, status: '미계약', start: '', end: '', contract: 0, memo: '' },
    { id: 'demo-p7', name: '테스트빌딩 4층 사무실', client: '테스트고객7', phone: '010-0000-0007', address: '서울시 모의구 테스트로 40', area: 60, status: '보류', start: '', end: '', contract: 0, memo: '건물주 승인 대기' },
    { id: 'demo-p8', name: '샘플아파트 7동 1102호', client: '테스트고객8', phone: '010-0000-0008', address: '경기도 예시시 샘플로 77', area: 25, status: '시공중', start: d(-3), end: d(11), contract: 31000000, memo: '' },
  ])

  // ---- 견적 ----
  const items1 = [
    { trade: '철거', name: '기존 마감재 철거', spec: '전체', unit: '식', qty: 1, price: 2800000 },
    { trade: '설비', name: '욕실 배관 교체', spec: '2개소', unit: '식', qty: 2, price: 650000 },
    { trade: '전기', name: '콘센트·스위치 교체', spec: '', unit: 'EA', qty: 38, price: 18000 },
    { trade: '목공', name: '천장 평탄화', spec: '석고보드 9.5T', unit: 'm²', qty: 72.5, price: 32000 },
    { trade: '타일', name: '욕실 벽·바닥 타일', spec: '600x300', unit: 'm²', qty: 41.3, price: 68000 },
    { trade: '도배', name: '실크 벽지', spec: '', unit: '평', qty: 34, price: 95000 },
    { trade: '바닥', name: '강마루', spec: '', unit: '평', qty: 28, price: 135000 },
    { trade: '청소', name: '준공 청소', spec: '', unit: '식', qty: 1, price: 450000 },
  ]
  add('estimates', [
    { id: 'demo-e1', projectId: 'demo-p1', title: '전체 리모델링 견적', date: d(-30), status: '확정', marginRate: 12, vat: true, roundDown: true, roundUnit: 10000, items: items1 },
    { id: 'demo-e2', projectId: 'demo-p3', title: '카페 인테리어 1차', date: d(-4), status: '제출', marginRate: 15, vat: true, roundDown: true, roundUnit: 100000, items: [
      { trade: '목공', name: '카운터 제작', spec: '2400', unit: '식', qty: 1, price: 3200000 },
      { trade: '조명', name: '레일 조명', spec: '', unit: 'EA', qty: 14, price: 42000 },
      { trade: '도장', name: '벽 도장', spec: '친환경', unit: 'm²', qty: 63.7, price: 21000 },
    ] },
    { id: 'demo-e3', projectId: 'demo-p5', title: '리모델링 가견적', date: d(-1), status: '작성중', marginRate: 10, vat: false, roundDown: false, items: [
      { trade: '철거', name: '전체 철거', spec: '', unit: '식', qty: 1, price: 4500000 },
      { trade: '창호', name: '샷시 교체', spec: '이중창', unit: '식', qty: 1, price: 9800000 },
    ] },
  ])

  // ---- 공정 일정 ----
  add('schedules', [
    { id: 'demo-s1', projectId: 'demo-p1', trade: '철거', team: '테스트철거팀', start: d(-12), end: d(-10), workers: 3, wage: 200000, memo: '', order: 1 },
    { id: 'demo-s2', projectId: 'demo-p1', trade: '설비', team: '예시설비', start: d(-9), end: d(-8), workers: 2, wage: 250000, memo: '', order: 2 },
    { id: 'demo-s3', projectId: 'demo-p1', trade: '목공', team: '샘플목공', start: d(-6), end: d(2), workers: 2, wage: 280000, days: 7, memo: '주말 제외', order: 3 },
    { id: 'demo-s4', projectId: 'demo-p1', trade: '타일', team: '연습타일', start: d(3), end: d(6), workers: 2, wage: 260000, memo: '', order: 4 },
    { id: 'demo-s5', projectId: 'demo-p1', trade: '도배', team: '모의도배', start: d(9), end: d(10), workers: 2, wage: 220000, memo: '', order: 5 },
    { id: 'demo-s6', projectId: 'demo-p8', trade: '철거', team: '테스트철거팀', start: d(-3), end: d(-2), workers: 3, wage: 200000, memo: '', order: 1 },
    { id: 'demo-s7', projectId: 'demo-p8', trade: '전기', team: '가상전기', start: d(0), end: d(1), workers: 1, wage: 270000, memo: '', order: 2 },
    { id: 'demo-s8', projectId: 'demo-p2', trade: '철거', team: '테스트철거팀', start: d(9), end: d(10), workers: 3, wage: 200000, memo: '', order: 1 },
  ])

  // ---- 수금 ----
  add('payments', [
    { id: 'demo-pay1', projectId: 'demo-p1', stage: '계약금', amount: 4800000, due: d(-35), paid: true, paidDate: d(-35), memo: '' },
    { id: 'demo-pay2', projectId: 'demo-p1', stage: '착수금', amount: 14400000, due: d(-12), paid: true, paidDate: d(-11), memo: '' },
    { id: 'demo-pay3', projectId: 'demo-p1', stage: '중도금', amount: 14400000, due: d(-2), paid: false, memo: '연체 예시' },
    { id: 'demo-pay4', projectId: 'demo-p1', stage: '잔금', amount: 14400000, due: d(17), paid: false, memo: '' },
    { id: 'demo-pay5', projectId: 'demo-p2', stage: '계약금', amount: 2650000, due: d(-5), paid: true, paidDate: d(-5), memo: '' },
    { id: 'demo-pay6', projectId: 'demo-p4', stage: '잔금', amount: 15800000, due: d(-50), paid: true, paidDate: d(-48), memo: '' },
    { id: 'demo-pay7', projectId: 'demo-p8', stage: '착수금', amount: 9300000, due: d(3), paid: false, memo: '' },
  ])

  // ---- 원가·발주 ----
  add('costs', [
    { id: 'demo-c1', projectId: 'demo-p1', date: d(-10), trade: '설비', type: '자재', status: '결제완료', item: '배관 자재', vendor: '예시설비자재', amount: 820000, memo: '' },
    { id: 'demo-c2', projectId: 'demo-p1', date: d(-7), trade: '목공', type: '자재', status: '입고', item: '석고보드·각재', vendor: '샘플목재', amount: 1650000, memo: '' },
    { id: 'demo-c3', projectId: 'demo-p1', date: d(1), trade: '타일', type: '자재', status: '발주', item: '욕실 타일', vendor: '연습타일상사', amount: 2140000, memo: '' },
    { id: 'demo-c4', projectId: 'demo-p1', date: d(-12), trade: '철거', type: '경비', status: '결제완료', item: '폐기물 처리', vendor: '테스트환경', amount: 950000, memo: '' },
    { id: 'demo-c5', projectId: 'demo-p4', date: d(-70), trade: '도배', type: '자재', status: '결제완료', item: '실크 벽지', vendor: '모의벽지', amount: 1230000, memo: '' },
    { id: 'demo-c6', projectId: 'demo-p8', date: d(-3), trade: '철거', type: '경비', status: '결제완료', item: '엘리베이터 보양', vendor: '', amount: 180000, memo: '' },
  ])

  // ---- 작업일지 ----
  add('worklogs', [
    { id: 'demo-w1', projectId: 'demo-p1', date: d(-1), weather: '맑음', work: '천장 목공 진행', issue: '', workers: 2, crew: '샘플목공', photos: [], author: '', items: [{ trade: '목공', team: '샘플목공', workers: 2, work: '거실 천장 평탄화' }] },
    { id: 'demo-w2', projectId: 'demo-p8', date: d(-2), weather: '흐림', work: '철거 마무리', issue: '폐기물 반출 1회 추가', workers: 3, crew: '테스트철거팀', photos: [], author: '', items: [{ trade: '철거', team: '테스트철거팀', workers: 3, work: '주방·욕실 철거' }] },
  ])

  // ---- 하자 ----
  add('defects', [
    { id: 'demo-d1', projectId: 'demo-p4', date: d(-6), status: '방문예정', reporter: '테스트고객4', phone: '010-0000-0004', location: '욕실1(공용)', trade: '타일', content: '줄눈 들뜸', team: '', visitDate: d(2), charge: '무상(하자보수)', cost: 0, doneDate: '', photos: [], memo: '' },
    { id: 'demo-d2', projectId: 'demo-p4', date: d(-20), status: '완료', reporter: '테스트고객4', phone: '010-0000-0004', location: '안방', trade: '도배', content: '벽지 이음매 벌어짐', team: '모의도배', visitDate: d(-17), charge: '업체 부담', cost: 80000, doneDate: d(-17), photos: [], memo: '' },
  ])

  // ---- 업체 ----
  add('vendors', [
    { id: 'demo-v1', name: '테스트철거팀', trade: '철거', phone: '010-1000-0001', owner: '가짜대표1', account: '', memo: '' },
    { id: 'demo-v2', name: '예시설비', trade: '설비', phone: '010-1000-0002', owner: '가짜대표2', account: '', memo: '' },
    { id: 'demo-v3', name: '샘플목공', trade: '목공', phone: '010-1000-0003', owner: '가짜대표3', account: '', memo: '' },
    { id: 'demo-v4', name: '연습타일', trade: '타일', phone: '010-1000-0004', owner: '가짜대표4', account: '', memo: '' },
    { id: 'demo-v5', name: '모의도배', trade: '도배', phone: '010-1000-0005', owner: '가짜대표5', account: '', memo: '' },
    { id: 'demo-v6', name: '가상전기', trade: '전기', phone: '010-1000-0006', owner: '가짜대표6', account: '', memo: '' },
  ])

  return S
}
