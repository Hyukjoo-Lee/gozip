// '사용자·권한' 화면. 원본 vUsers, saveRole, setFeature를 옮겼습니다.
// 지금(브라우저 저장 모드)은 로그인이 없어 원본의 이 모드처럼 사람 목록이 비어 있고, 모두 '관리자'로 봅니다.
// 서버와 로그인을 붙이면 members(접속한 사람)와 settings/roles(사람별 역할)가 채워집니다. 권한 확인은 서버에서도 합니다.
import { byId, getState, save, useStore } from "../api/store.js";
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

export default function Users() {
  const S = useStore();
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
