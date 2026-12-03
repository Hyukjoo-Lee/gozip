// 화면이 데이터 변화를 따라가게 하는 작은 도구. 저장층(store), 사진(photos), 입력 창(form)이 같이 씁니다.
//   const w = watch(() => 지금값)
//   w.emit()    값이 바뀌었다고 알림 → 이 값을 쓰는 화면이 다시 그려짐
//   w.use()     화면(React 컴포넌트) 안에서 지금 값을 읽음
import { useSyncExternalStore } from "react";

export function watch(get) {
  const listeners = new Set();
  const subscribe = (l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  };
  return {
    emit: () => listeners.forEach((l) => l()),
    use: () => useSyncExternalStore(subscribe, get),
  };
}
