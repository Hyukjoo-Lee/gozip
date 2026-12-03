import { Link } from "react-router-dom";
import { Head, EmptyBox } from "../components/ui.jsx";

export default function NotFound() {
  return (
    <>
      <Head title="페이지를 찾을 수 없습니다" />
      <div className="panel">
        <EmptyBox msg="주소가 잘못되었거나 없는 화면입니다.">
          <Link to="/">대시보드로</Link>
        </EmptyBox>
      </div>
    </>
  );
}
