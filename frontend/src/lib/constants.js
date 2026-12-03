// 원본 interior-erp.html의 상수를 그대로 옮겼습니다.
export const DEFAULT_TRADES = [
  "철거",
  "설비",
  "전기",
  "목공",
  "방수",
  "타일",
  "도장",
  "도배",
  "바닥",
  "필름",
  "가구",
  "조명",
  "도기/수전",
  "창호",
  "청소",
  "기타",
  "시스템에어컨",
];
export const UNITS = ["식", "m²", "평", "m", "EA", "개", "장", "롤", "일"];
export const P_STATUS = [
  "상담",
  "견적",
  "미계약",
  "계약",
  "시공중",
  "완료",
  "보류",
]; // 미계약: 상담·견적까지 했지만 계약으로 이어지지 않은 현장
export const E_STATUS = ["작성중", "제출", "확정"];
export const C_STATUS = ["발주", "입고", "결제완료"];
export const C_TYPES = ["자재", "노무비", "경비"];
export const PAY_STAGES = ["계약금", "착수금", "중도금", "잔금", "추가공사"];
export const COLS = [
  "projects",
  "estimates",
  "costs",
  "schedules",
  "payments",
  "settings",
  "vendors",
  "defects",
  "worklogs",
  "members",
  "syncstate",
];
