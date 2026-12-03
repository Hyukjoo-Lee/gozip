// 사진 칸(작업일지·하자 입력 창), 작은 사진 목록, 사진 크게 보기. 원본 photoBox, bindPhotos, thumbs, viewPhoto입니다.
// 사진 저장·주소는 api/photos.js가 맡습니다(지금은 이 브라우저, 나중에 서버).
import { useState } from "react";
import { photoErr, photoUrl, uploadPhoto, usePhotos } from "../api/photos.js";
import { watch } from "../lib/watch.js";

// ===== 사진 크게 보기 =====
let pv = null;
const PV = watch(() => pv);
export function viewPhoto(i, list) {
  if (!list || !list[i]) return;
  pv = { list, i };
  PV.emit();
}
const closeViewer = () => {
  pv = null;
  PV.emit();
};
export function PhotoViewerHost() {
  const cur = PV.use();
  usePhotos();
  if (!cur) return null;
  const { list: L, i } = cur;
  const p = L[i];
  return (
    <div
      className="ov pv"
      onClick={(e) => e.target === e.currentTarget && closeViewer()}
    >
      <div className="pv-box">
        <img src={photoUrl(p)} alt="사진 크게 보기" />
        <div className="row" style={{ justifyContent: "space-between" }}>
          <button
            onClick={() => viewPhoto((i - 1 + L.length) % L.length, L)}
            disabled={L.length < 2}
          >
            ‹ 이전
          </button>
          <span className="sub">
            {i + 1} / {L.length}
          </span>
          <button
            onClick={() => viewPhoto((i + 1) % L.length, L)}
            disabled={L.length < 2}
          >
            다음 ›
          </button>
          <button onClick={closeViewer}>닫기</button>
        </div>
      </div>
    </div>
  );
}

// ===== 작은 사진 목록(일지 카드·하자 표) =====
export function Thumbs({ list, max = 6 }) {
  usePhotos();
  if (!(list || []).length) return null;
  return (
    <div className="ph-list sm">
      {list.slice(0, max).map((p, i) => (
        <div className="ph" key={p.id + i}>
          <img
            loading="lazy"
            src={photoUrl(p)}
            alt={`사진 ${i + 1}`}
            onClick={(e) => {
              e.stopPropagation();
              viewPhoto(i, list);
            }}
          />
        </div>
      ))}
      {list.length > max && <span className="sub">+{list.length - max}</span>}
    </div>
  );
}

// ===== 입력 창의 사진 칸 =====
// photos: 지금 붙은 사진 목록, setPhotos(fn): 바꾸기. 휴대폰에서 숨긴 file input은 열리지 않아서 버튼 위에 투명한 input을 겹쳐 둡니다.
export function PhotoBox({ photos, setPhotos }) {
  usePhotos();
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const list = photos || [];
  const onPick = async (e) => {
    const files = [...e.target.files];
    e.target.value = "";
    if (!files.length) return;
    setBusy(true);
    let ok = 0;
    let last = "";
    for (let i = 0; i < files.length; i++) {
      setMsg(`사진 올리는 중… ${i + 1}/${files.length}`);
      try {
        const r = await uploadPhoto(files[i]);
        setPhotos((ph) => [...(ph || []), { id: r.id }]);
        ok++;
      } catch (err) {
        last = photoErr(err);
        console.warn("photo upload", err);
      }
    }
    setBusy(false);
    setMsg(
      (ok
        ? `사진 ${ok}장을 올렸습니다. 아래 저장을 눌러야 기록에 남습니다.`
        : "") +
        (last
          ? (ok ? " " : "") +
            (files.length > 1 && ok ? `${files.length - ok}장 실패: ` : "") +
            last
          : ""),
    );
  };
  return (
    <div className="ph-wrap">
      <div className="sub">사진</div>
      <div className="ph-list" id="ph-list">
        {list.map((p, i) => (
          <div className="ph" key={p.id + i}>
            <img
              src={photoUrl(p)}
              alt={`첨부 사진 ${i + 1}`}
              onClick={() => viewPhoto(i, list)}
            />
            <button
              type="button"
              className="ph-x"
              onClick={() => setPhotos((ph) => ph.filter((_, k) => k !== i))}
              aria-label="사진 빼기"
            >
              ×
            </button>
          </div>
        ))}
      </div>
      <div className="row" id="ph-btns">
        <span className="btn ph-add">
          📷 사진 찍기
          <input
            type="file"
            className="ph-in"
            accept="image/*"
            capture="environment"
            aria-label="사진 찍기"
            disabled={busy}
            onChange={onPick}
          />
        </span>
        <span className="btn ph-add">
          앨범에서 고르기
          <input
            type="file"
            className="ph-in"
            accept="image/*"
            multiple
            aria-label="앨범에서 사진 고르기"
            disabled={busy}
            onChange={onPick}
          />
        </span>
      </div>
      <div className="sub" id="ph-msg">
        {msg}
      </div>
    </div>
  );
}
