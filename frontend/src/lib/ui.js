// 화면 상태(고른 필터, 검색어, 탭 등). 원본의 전역 ui와 같습니다.
// 다른 화면에 갔다 와도 그대로 남고(예: 현장 관리의 필터), 대시보드에서 필터를 정해 넘길 수도 있습니다.
//   const [tab, setTab] = useUi('tab')   화면 안에서
//   setUi('pFilter', '진행중')            화면 밖(함수)에서
import { watch } from "./watch.js";

// 원본 ui의 처음 값
const ui = {
  pFilter: "전체",
  q: "",
  tab: "estimates",
  payFilter: "미수",
  costFilter: "전체",
  costType: "전체",
  weekOffset: 0,
};
let version = 0;
const W = watch(() => version);

export const getUi = (k) => ui[k];
// 아직 값이 없을 때만 처음 값을 넣습니다(화면을 그리는 중에 불러도 다시 그리지 않음).
export function initUi(k, v) {
  if (!(k in ui)) ui[k] = v;
}
export function setUi(k, v) {
  ui[k] = typeof v === "function" ? v(ui[k]) : v;
  version++;
  W.emit();
}
export function useUi(k, def) {
  W.use();
  return [k in ui ? ui[k] : def, (v) => setUi(k, v)];
}
