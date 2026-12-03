// 아직 원본에서 옮기지 않은 화면에 잠깐 보여 주는 안내
import { Head, EmptyBox } from "../components/ui.jsx";

export default function Pending({ title }) {
  return (
    <>
      <Head title={title} />
      <div className="panel">
        <EmptyBox msg="이 화면은 아직 옮기는 중입니다." />
      </div>
    </>
  );
}
