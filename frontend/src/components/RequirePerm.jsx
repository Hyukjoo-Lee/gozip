// 권한이 없는 화면을 막습니다. 원본 render()의 '이 화면은 볼 권한이 없습니다' 부분과 같습니다.
// 쓰는 법: <RequirePerm need="money"><수금화면 /></RequirePerm>
import { Link } from "react-router-dom";
import { has, myRole } from "../lib/perm.js";
import { EmptyBox } from "./ui.jsx";

export default function RequirePerm({ need, children }) {
  if (!need || has(need)) return children;
  return (
    <div className="panel">
      <EmptyBox msg={`이 화면은 볼 권한이 없습니다. (내 권한: ${myRole()})`}>
        <Link to="/">대시보드로</Link>
      </EmptyBox>
    </div>
  );
}
