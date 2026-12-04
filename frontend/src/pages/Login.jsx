// 로그인 화면(서버 저장 모드에서만). 아이디와 비밀번호로 들어옵니다.
import { useState } from "react";
import logo from "../assets/logo.png";
import { login, useSession } from "../api/session.js";

export default function Login() {
  const { error } = useSession();
  const [id, setId] = useState("");
  const [pw, setPw] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    if (!id.trim() || !pw) {
      setMsg("아이디와 비밀번호를 넣어 주세요.");
      return;
    }
    setBusy(true);
    setMsg("");
    try {
      await login(id.trim(), pw);
    } catch (err) {
      setMsg(
        err.status
          ? err.message
          : "서버에 연결하지 못했습니다. 잠시 후 다시 해 주세요.",
      );
      setPw("");
    } finally {
      setBusy(false);
    }
  };
  const shown = msg || error;
  return (
    <main className="login-wrap">
      <form className="login" onSubmit={submit} noValidate>
        <div className="login-head">
          <img src={logo} alt="GOZIP STUDIO 인테리어 앤 디자인" />
          <h1>현장장부 ERP</h1>
        </div>
        <label className="login-field">
          <span>아이디</span>
          <input
            id="login-id"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            placeholder="아이디"
            value={id}
            onChange={(e) => setId(e.target.value)}
          />
        </label>
        <label className="login-field">
          <span>비밀번호</span>
          <div className="login-pw">
            <input
              id="login-pw"
              type={showPw ? "text" : "password"}
              autoComplete="current-password"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="비밀번호"
              value={pw}
              onChange={(e) => setPw(e.target.value)}
            />
            <button
              type="button"
              className="login-eye"
              onClick={() => setShowPw((v) => !v)}
              aria-label={showPw ? "비밀번호 숨기기" : "비밀번호 보기"}
              aria-pressed={showPw}
              title={showPw ? "비밀번호 숨기기" : "비밀번호 보기"}
            >
              <EyeIcon off={showPw} />
            </button>
          </div>
        </label>
        {shown && (
          <div className="login-err" role="alert">
            {shown}
          </div>
        )}
        <button className="pri login-btn" type="submit" disabled={busy}>
          {busy ? "확인 중…" : "로그인"}
        </button>
        <p className="login-foot">
          계정이 없거나 비밀번호를 잊었으면 관리자에게 물어보세요.
        </p>
      </form>
    </main>
  );
}

// 비밀번호 보기/숨기기 눈 모양 아이콘. 보이는 중이면 빗금(off)을 그립니다.
function EyeIcon({ off }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
      {off && <path d="M3 3l18 18" />}
    </svg>
  );
}
