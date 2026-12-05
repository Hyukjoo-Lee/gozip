import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COLS } from "../../lib/constants.js";

const { api, toast } = vi.hoisted(() => ({
  api: { get: vi.fn(), put: vi.fn(), delete: vi.fn() },
  toast: vi.fn(),
}));
vi.mock("../client.js", () => ({ api }));
vi.mock("../../components/toast.js", () => ({ toast }));

const snapshot = (extra = {}) => ({
  ...Object.fromEntries([...COLS, "quotes"].map((c) => [c, []])),
  ...extra,
});

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  vi.stubEnv("VITE_STORE_MODE", "server");
  const values = new Map();
  vi.stubGlobal("localStorage", {
    getItem: vi.fn((key) => values.get(key) ?? null),
    setItem: vi.fn((key, value) => values.set(key, value)),
  });
  vi.stubGlobal("window", new EventTarget());
  api.get.mockResolvedValue(snapshot());
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("서버 저장", () => {
  it("서버 기록만 읽고 휴지통을 분리하며 로컬 기록을 건드리지 않는다", async () => {
    localStorage.setItem(
      "interior-erp-local-v1",
      JSON.stringify({ projects: [{ id: "local" }] }),
    );
    api.get.mockResolvedValue(
      snapshot({
        projects: [{ id: "server" }],
        quotes: [{ id: "q1" }],
        schedules: [{ id: "s1" }, { id: "s2", trashed: true }],
      }),
    );
    const store = await import("../store.js");
    expect(await store.loadStore()).toBe(true);
    expect(store.getState().projects).toEqual([{ id: "server" }]);
    expect(store.getState().trash).toEqual([{ id: "s2", trashed: true }]);
    expect(store.getState().schedules).toEqual([{ id: "s1" }]);
    expect(store.getState().quotes).toEqual([{ id: "q1" }]);
    expect(localStorage.getItem("interior-erp-local-v1")).toContain("local");
  });

  it("최초 조회가 실패하면 저장을 막고 재시도로 복구한다", async () => {
    api.get.mockRejectedValueOnce(new Error("연결 실패"));
    const store = await import("../store.js");
    expect(await store.loadStore()).toBe(false);
    expect(await store.save("projects", { name: "가짜 현장" })).toBeNull();
    expect(api.put).not.toHaveBeenCalled();
    expect(await store.loadStore()).toBe(true);
  });

  it("저장할 때 편집을 시작한 시각을 보내고 서버가 돌려준 시각을 보관한다", async () => {
    const store = await import("../store.js");
    await store.loadStore();
    const row = { id: "p1", name: "가짜 현장", updatedAt: "previous" };
    api.put.mockResolvedValue({ ...row, updatedAt: "server-time" });
    expect(await store.save("projects", row)).toBe("p1");
    expect(api.put).toHaveBeenCalledWith("/projects/p1", row);
    expect(store.getState().projects[0].updatedAt).toBe("server-time");
    expect(localStorage.setItem).not.toHaveBeenCalled();
  });

  it("저장 충돌과 새로고침 실패 시 표시 중인 기록을 유지한다", async () => {
    const row = { id: "p1", name: "먼저 저장된 현장", updatedAt: "original" };
    api.get.mockResolvedValue(snapshot({ projects: [row] }));
    const store = await import("../store.js");
    await store.loadStore();
    api.put.mockRejectedValue(
      Object.assign(new Error("다른 사람이 먼저 고쳤습니다."), { status: 409 }),
    );
    expect(
      await store.save("projects", { ...row, name: "실패할 수정" }),
    ).toBeNull();
    expect(toast).toHaveBeenCalledWith("다른 사람이 먼저 고쳤습니다.");
    api.get.mockRejectedValue(new Error("연결 실패"));
    expect(await store.loadStore()).toBe(false);
    expect(store.getState().projects).toEqual([row]);
  });

  it("현장 삭제 실패 시 모든 기록을 유지하고 성공하면 관련 기록만 지운다", async () => {
    api.get.mockResolvedValue(
      snapshot({
        projects: [{ id: "p1", updatedAt: "server-time" }, { id: "p2" }],
        estimates: [
          { id: "e1", projectId: "p1" },
          { id: "e2", projectId: "p2" },
        ],
        schedules: [{ id: "s1", projectId: "p1", trashed: true }],
        quotes: [{ id: "q1", projectId: "p1" }],
      }),
    );
    const store = await import("../store.js");
    await store.loadStore();
    api.delete.mockRejectedValueOnce(new Error("연결 실패"));
    expect(await store.remove("projects", "p1")).toBe(false);
    expect(store.getState().estimates).toHaveLength(2);
    api.delete.mockResolvedValue("");
    expect(await store.remove("projects", "p1")).toBe(true);
    expect(api.delete).toHaveBeenLastCalledWith(
      "/projects/p1?updatedAt=server-time",
    );
    expect(store.getState().projects).toEqual([{ id: "p2" }]);
    expect(store.getState().estimates).toEqual([{ id: "e2", projectId: "p2" }]);
    expect(store.getState().trash).toEqual([]);
    expect(store.getState().quotes).toEqual([]);
  });

  it("저장 전 시작한 조회의 늦은 응답으로 저장한 화면을 되돌리지 않는다", async () => {
    const store = await import("../store.js");
    await store.loadStore();
    let finishRefresh;
    api.get.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishRefresh = resolve;
        }),
    );
    const refresh = store.loadStore();
    api.put.mockResolvedValue({
      id: "p1",
      name: "새로 저장",
      updatedAt: "new",
    });
    await store.save("projects", { id: "p1", name: "새로 저장" });
    finishRefresh(snapshot());
    expect(await refresh).toBe(false);
    expect(store.getState().projects[0].name).toBe("새로 저장");
  });

  it("하자 저장 후 서버에서 함께 저장한 방문 공정과 새 버전을 읽는다", async () => {
    const store = await import("../store.js");
    await store.loadStore();
    const defect = {
      id: "d1",
      projectId: "p1",
      scheduleId: "s1",
      updatedAt: "new-defect",
    };
    const schedule = {
      id: "s1",
      projectId: "p1",
      defectId: "d1",
      updatedAt: "new-schedule",
    };
    api.put.mockResolvedValue(defect);
    api.get.mockResolvedValue(
      snapshot({ defects: [defect], schedules: [schedule] }),
    );
    expect(await store.save("defects", { id: "d1", projectId: "p1" })).toBe(
      "d1",
    );
    expect(api.put).toHaveBeenCalledTimes(1);
    expect(store.getState().schedules).toEqual([schedule]);
    expect(store.getState().defects).toEqual([defect]);
    api.get.mockResolvedValue(snapshot());
    api.delete.mockResolvedValue("");
    expect(await store.remove("defects", "d1")).toBe(true);
    expect(api.delete).toHaveBeenCalledTimes(1);
    expect(store.getState().schedules).toEqual([]);
  });

  it("서버 전체 비우기를 막고 잘못된 조회 응답은 적용하지 않는다", async () => {
    const store = await import("../store.js");
    await store.loadStore();
    expect(store.replaceAll({})).toBe(false);
    api.get.mockResolvedValue({ projects: [] });
    expect(await store.loadStore()).toBe(false);
    expect(api.delete).not.toHaveBeenCalled();
  });

  it("삭제 시 편집 창을 연 시각을 유지하여 주기 조회 뒤에도 충돌 검사를 한다", async () => {
    api.get.mockResolvedValue(
      snapshot({ projects: [{ id: "p1", updatedAt: "newer" }] }),
    );
    const store = await import("../store.js");
    await store.loadStore();
    api.delete.mockRejectedValue(
      Object.assign(new Error("다른 사람이 먼저 고쳤습니다."), { status: 409 }),
    );
    expect(await store.remove("projects", "p1", "form-opened-at")).toBe(false);
    expect(api.delete).toHaveBeenCalledWith(
      "/projects/p1?updatedAt=form-opened-at",
    );
    expect(store.getState().projects).toHaveLength(1);
  });
});

it("로컬 모드에서 자동 견적과 휴지통을 저장하고 다시 불러온다", async () => {
  vi.stubEnv("VITE_STORE_MODE", "local");
  let store = await import("../store.js");
  expect(
    store.replaceAll(
      snapshot({
        quotes: [{ id: "q1", source: "원본" }],
        schedules: [{ id: "s1", trashed: true }],
      }),
    ),
  ).toBe(true);
  vi.resetModules();
  store = await import("../store.js");
  expect(store.getState().quotes).toEqual([{ id: "q1", source: "원본" }]);
  expect(store.getState().trash).toEqual([{ id: "s1", trashed: true }]);
  expect(await store.remove("schedules", "s1")).toBe(true);
  expect(store.getState().trash).toEqual([]);
  expect(api.get).not.toHaveBeenCalled();
});
