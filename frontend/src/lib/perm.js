// 사용자 역할과 권한. 원본 interior-erp.html의 '사용자·권한' 부분을 옮겼습니다.
//
// 지금(브라우저 저장 모드): 원본도 이 모드에서는 모두 '관리자'로 봅니다.
// 나중에(서버 연결): 로그인한 사람의 역할을 서버에서 받아 myRole()이 돌려주게 바꿉니다.
// 권한 확인은 서버에서도 반드시 합니다(화면에서만 막으면 안 됨).
import { toast } from '../components/toast.js'

export const ROLES = ['관리자', '실장', '현장', '보기']
export const ROLE_DESC = {
  관리자: '모든 기능 · 현장 삭제 · 설정 · 사용자 권한',
  실장: '현장·견적·수금·원가·공정·하자·일지 입력 (삭제·설정 제외)',
  현장: '공정 일정·하자·작업일지만 입력, 금액은 안 보임',
  보기: '모든 화면 보기만 (입력 불가)',
}
export const PERM = {
  관리자: { money: 1, sites: 1, moneyEdit: 1, sched: 1, defect: 1, log: 1, vendors: 1, settings: 1, del: 1, users: 1 },
  실장: { money: 1, sites: 1, moneyEdit: 1, sched: 1, defect: 1, log: 1, vendors: 1 },
  현장: { sched: 1, defect: 1, log: 1 },
  보기: { money: 1 },
}

export let readOnly = false

export function myRole() {
  return '관리자'
}
// has: 역할로 볼 수 있는지 / can: 지금 입력할 수 있는지
export const has = (k) => !!(PERM[myRole()] || {})[k]
export const can = (k) => has(k) && !readOnly
// 수정 기능 첫 줄에서 씁니다: if (deny('sites')) return
export function deny(k) {
  if (can(k)) return false
  toast(readOnly ? '보기 전용입니다.' : '이 작업을 할 권한이 없습니다. 관리자에게 권한을 요청하세요.')
  return true
}
