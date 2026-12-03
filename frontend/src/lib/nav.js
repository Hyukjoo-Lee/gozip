// 대시보드 ↔ 다른 화면 연결. 원본의 goSites, goProjTab, goPays입니다. navigate는 react-router의 useNavigate입니다.
import { setUi } from "./ui.js";

// 현장 관리로 가면서 필터를 정합니다(예: '진행중', '미수금', '시공중').
export function goSites(navigate, f) {
  setUi("pFilter", f);
  setUi("q", "");
  navigate("/projects");
}
// 현장 상세의 특정 탭으로
export function goProjTab(navigate, pid, tab) {
  setUi("tab", tab);
  navigate("/projects/" + pid);
}
// 수금 관리로 가면서 필터를 정합니다(미수 / 연체 / 완료 / 전체).
export function goPays(navigate, f) {
  setUi("payFilter", f);
  navigate("/payments");
}
