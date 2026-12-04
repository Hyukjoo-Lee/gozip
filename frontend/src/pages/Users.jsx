// '사용자·권한' 화면. 원본 vUsers, saveRole, setFeature를 옮겼습니다.
// 지금(브라우저 저장 모드)은 로그인이 없어 원본의 이 모드처럼 사람 목록이 비어 있고, 모두 '관리자'로 봅니다.
// 서버와 로그인을 붙이면 members(접속한 사람)와 settings/roles(사람별 역할)가 채워집니다. 권한 확인은 서버에서도 합니다.
import { byId, getState, MODE, save, useStore } from "../api/store.js";
import { accounts } from "../api/session.js";
import { openForm } from "../components/form.jsx";
import { useEffect, useState } from "react";
import { Head, Pill } from "../components/ui.jsx";
import { toast } from "../components/toast.js";
import { can, deny, myId, myRole, ROLE_DESC, ROLES } from "../lib/perm.js";
import { feat } from "../lib/schedule.js";
import { md } from "../lib/util.js";

// 사람 이름. 원본은 claude.ai 사용자 정보에서 찾았습니다. 로그인을 붙이면 서버의 사용자 이름으로 바꿉니다.
const pnm = (S, id) =>
  id === myId() ? "나" : byId(S, "members", id)?.name || "이름 없음";

async function setFeature(k, v) {
  if (deny("settings")) return;
  if (await save("settings", { ...feat(getState()), id: "features", [k]: v }))
    toast("설정을 저장했습니다.");
}
async function saveRole(id, role) {
  if (deny("users")) return;
  const S = getState();
  if (id === myId() && role !== "관리자") {
    toast("내 권한은 낮출 수 없습니다.");
    return;
  }
  const cur = byId(S, "settings", "roles") || {};
  const map = { ...(cur.map || {}), [id]: role };
  if (await save("settings", { ...cur, id: "roles", map }))
    toast(`${pnm(S, id)} 님을 '${role}'(으)로 바꿨습니다.`);
}

// ===== 서버 저장 모드: 로그인 계정 =====
const ERR = (e) =>
  toast(e.status ? e.message : "서버에 연결하지 못했습니다. 다시 해 주세요.");

function newAccount(reload) {
  openForm({
    title: "직원 계정 만들기",
    data: { role: "현장" },
    noDraft: true,
    fields: [
      { k: "name", label: "이름 *", req: 1, ph: "예: 김현장" },
      {
        k: "loginId",
        label: "아이디 *",
        req: 1,
        ph: "영문 소문자·숫자 3자 이상",
      },
      { k: "role", label: "역할", type: "select", options: ROLES },
      {
        k: "password",
        label: "처음 비밀번호 (8자 이상) *",
        type: "password",
        req: 1,
      },
    ],
    onSave: async (o) => {
      try {
        await accounts.create(o);
      } catch (e) {
        ERR(e);
        return false;
      }
      toast(
        `${o.name} 님 계정을 만들었습니다. 아이디와 처음 비밀번호를 직접 알려 주세요.`,
      );
      reload();
      return true;
    },
  });
}

function resetPassword(a) {
  openForm({
    title: `${a.name} 님 비밀번호 새로 정하기`,
    data: {},
    noDraft: true,
    fields: [
      {
        k: "password",
        label: "새 비밀번호 (8자 이상) *",
        type: "password",
        req: 1,
        full: 1,
      },
    ],
    onSave: async (o) => {
      try {
        await accounts.resetPassword(a.id, o.password);
      } catch (e) {
        ERR(e);
        return false;
      }
      toast("비밀번호를 바꿨습니다. 새 비밀번호를 직접 알려 주세요.");
      return true;
    },
  });
}

function AccountsPanel() {
  const [list, setList] = useState(null);
  const [err, setErr] = useState("");
  const me = myId();
  const reload = () =>
    accounts
      .list()
      .then((l) => {
        setList(l);
        setErr("");
      })
      .catch((e) =>
        setErr(e.status ? e.message : "계정 목록을 불러오지 못했습니다."),
      );
  useEffect(() => {
    reload();
  }, []);
  const change = async (a, o, done) => {
    if (deny("users")) return;
    try {
      await accounts.update(a.id, o);
    } catch (e) {
      ERR(e);
      return reload();
    }
    toast(done);
    reload();
  };
  return (
    <div className="panel">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h2>계정과 역할</h2>
        {can("users") && (
          <button className="pri" onClick={() => newAccount(reload)}>
            + 직원 계정 만들기
          </button>
        )}
      </div>
      {err && <div className="banner">{err}</div>}
      {!list ? (
        !err && <div className="sub">불러오고 있습니다.</div>
      ) : (
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>이름</th>
                <th>아이디</th>
                <th>마지막 접속</th>
                <th>역할</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {list.map((a) => (
                <tr key={a.id} className={a.active ? "" : "mut"}>
                  <td>
                    <b>{a.name}</b>
                    {a.id === me && (
                      <>
                        {" "}
                        <Pill s="확정" />
                      </>
                    )}
                    {!a.active && <span className="sub"> (사용 중지)</span>}
                  </td>
                  <td>{a.loginId}</td>
                  <td className="num">{a.lastSeen ? md(a.lastSeen) : "–"}</td>
                  <td>
                    <select
                      style={{ width: "auto" }}
                      value={a.role}
                      aria-label={`${a.name} 역할`}
                      onChange={(e) =>
                        change(
                          a,
                          { role: e.target.value },
                          `${a.name} 님을 '${e.target.value}'(으)로 바꿨습니다.`,
                        )
                      }
                      disabled={a.id === me || !can("users")}
                    >
                      {ROLES.map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </td>
                  <td>
                    {a.id !== me && can("users") && (
                      <div className="row">
                        <button onClick={() => resetPassword(a)}>
                          비밀번호
                        </button>
                        <button
                          onClick={() =>
                            change(
                              a,
                              { active: !a.active },
                              a.active
                                ? `${a.name} 님 계정을 멈췄습니다.`
                                : `${a.name} 님 계정을 다시 쓸 수 있게 했습니다.`,
                            )
                          }
                        >
                          {a.active ? "사용 중지" : "다시 사용"}
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="sub">
        직원 계정을 만들고 아이디와 처음 비밀번호를 직접 알려 주세요. 그 직원은
        로그인한 뒤 왼쪽 아래 '비밀번호'에서 바꿀 수 있습니다. 그만둔 직원은
        '사용 중지'로 막습니다(기록은 남습니다).
      </div>
    </div>
  );
}

function RolesHelp() {
  return (
    <div className="panel">
      <h2>역할 설명</h2>
      <div className="list">
        {ROLES.map((x) => (
          <div className="it" key={x}>
            <div>
              <b>{x}</b>
              <div className="sub">{ROLE_DESC[x]}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Features({ S }) {
  return (
    <div className="panel">
      <h2>기능 켜고 끄기</h2>
      <label className="chk row" style={{ gap: 8 }}>
        <input
          type="checkbox"
          style={{ width: "auto" }}
          checked={!!feat(S).useLabor}
          onChange={(e) => setFeature("useLabor", e.target.checked)}
          disabled={!can("settings")}
        />
        공정마다 투입 인원·일당을 넣어 인건비 계산하기 (끄면 입력칸과 인건비
        표시가 숨겨집니다)
      </label>
    </div>
  );
}

export default function Users() {
  const S = useStore();
  if (MODE === "server")
    return (
      <>
        <Head
          title="사용자·권한"
          sub="직원마다 계정을 만들고 역할을 정합니다. 역할에 따라 메뉴와 입력 버튼이 달라지고, 서버에서도 같은 기준으로 막습니다."
        />
        <div className="cols">
          <AccountsPanel />
          <RolesHelp />
        </div>
        <Features S={S} />
      </>
    );
  return <LocalUsers S={S} />;
}

// ===== 브라우저 저장 모드: 원본 vUsers 그대로 =====
function LocalUsers({ S }) {
  const me = myId();
  const map = (byId(S, "settings", "roles") || {}).map || {};
  const ids = [
    ...new Set([
      ...(me ? [me] : []),
      ...S.members.map((m) => m.id),
      ...Object.keys(map),
    ]),
  ];
  const roleOf = (id) => (id === me ? myRole() : map[id] || "현장");
  const rows = ids
    .map((id) => {
      const m = S.members.find((x) => x.id === id);
      return { id, last: m?.lastSeen || "", role: roleOf(id) };
    })
    .sort((a, b) => (b.last || "").localeCompare(a.last || ""));
  return (
    <>
      <Head
        title="사용자·권한"
        sub="이 ERP를 여는 사람마다 역할을 정합니다. 역할에 따라 메뉴와 입력 버튼이 달라집니다."
      />
      <div className="cols">
        <div className="panel">
          <h2>사람별 역할</h2>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>이름</th>
                  <th>마지막 접속</th>
                  <th>역할</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <b>{pnm(S, r.id)}</b>
                      {r.id === me && (
                        <>
                          {" "}
                          <Pill s="확정" />
                        </>
                      )}
                    </td>
                    <td className="num">{r.last ? md(r.last) : "–"}</td>
                    <td>
                      <select
                        style={{ width: "auto" }}
                        value={r.role}
                        onChange={(e) => saveRole(r.id, e.target.value)}
                        disabled={r.id === me || !can("users")}
                      >
                        {ROLES.map((x) => (
                          <option key={x}>{x}</option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="sub">
            목록에는 이 ERP를 한 번 이상 연 사람이 나옵니다. 새 직원은 처음 열면
            '현장' 역할로 시작합니다.
          </div>
        </div>
        <div className="panel">
          <h2>역할 설명</h2>
          <div className="list">
            {ROLES.map((x) => (
              <div className="it" key={x}>
                <div>
                  <b>{x}</b>
                  <div className="sub">{ROLE_DESC[x]}</div>
                </div>
              </div>
            ))}
          </div>
          <h2>사람 초대하는 법</h2>
          <div className="sub" style={{ lineHeight: 1.7 }}>
            아직 로그인을 붙이지 않아 사람을 초대할 수 없습니다. 지금은 이
            브라우저에서 여는 사람을 모두 '관리자'로 봅니다.
            <br />
            서버와 로그인을 붙이면 여기서 직원을 초대하고, 그 사람이 한 번
            들어오면 왼쪽 목록에 나타나 역할을 고를 수 있게 됩니다.
          </div>
        </div>
      </div>
      <div className="panel">
        <h2>기능 켜고 끄기</h2>
        <label className="chk row" style={{ gap: 8 }}>
          <input
            type="checkbox"
            style={{ width: "auto" }}
            checked={!!feat(S).useLabor}
            onChange={(e) => setFeature("useLabor", e.target.checked)}
            disabled={!can("settings")}
          />
          공정마다 투입 인원·일당을 넣어 인건비 계산하기 (끄면 입력칸과 인건비
          표시가 숨겨집니다)
        </label>
      </div>
    </>
  );
}
