# Gozip ERP - TODO

> 상태 표기: `[ ]` 할 일 · `[x]` 완료

## 0. 프로젝트 기본 구성
- [x] 폴더 구조 생성 (frontend / backend / deploy / docs)
- [x] 프론트엔드 React(Vite) 초기 세팅
- [ ] 백엔드 Spring Boot 초기 세팅 (Java 버전, Gradle/Maven 결정)
- [ ] 루트 README 정리 (프로젝트 소개, 실행 방법)
- [ ] 루트 .gitignore 정리
- [ ] 브랜치 전략 / 커밋 규칙 정하기

## 1. 기획 · 문서 (docs)
- [ ] ERP 범위 정의 (관리할 업무 목록)
- [ ] 기존 `interior-erp.html` 화면 분석 → 메뉴/기능 목록 정리
- [ ] 화면 목록 및 메뉴 구조 정의
- [ ] DB 테이블 설계 (ERD)
- [ ] API 명세 작성
- [ ] 사용자 권한(역할) 정의

## 2. 백엔드 (backend / Spring)
- [ ] Spring Boot 프로젝트 생성
- [ ] DB 선정 및 연결 (MySQL / PostgreSQL 등)
- [ ] 공통 응답 포맷 / 예외 처리
- [ ] 헬스 체크 API (`GET /api/health`) — 프론트 대시보드에서 사용 중
- [ ] 로그인 / 인증 (Spring Security, JWT 또는 세션)
- [ ] 업무별 도메인 API 개발
- [ ] 개발/운영 환경 설정 분리 (application-dev.yml / application-prod.yml)

## 3. 프론트엔드 (frontend / React)
- [x] `npm install` 후 `npm run dev` 실행 확인
- [ ] 로그인 화면
- [x] 레이아웃 / 사이드바 메뉴 구성
- [ ] `interior-erp.html` 화면을 React 컴포넌트로 이관
- [ ] 공통 컴포넌트 (테이블, 폼, 모달, 버튼)
- [ ] API 연동 및 에러 처리
- [ ] 상태 관리 방식 결정 (필요 시)

### 이관 0단계: 준비
- [x] 가짜 데이터 (`src/dev/sample.js`, 개발 모드 왼쪽 메뉴 아래 '가짜 데이터 넣기')
- [x] 금액 계산 검증 테스트: 원본과 결과 비교 (`npm test`)
- [x] 사진 저장 창구 (`src/api/photos.js`: photoUrl, uploadPhoto)
- [x] 권한 없는 화면 막기 (`RequirePerm`, 개발 모드에서 역할 바꿔 보기)

### 이관 1단계: 현장 관리와 공종·업체
- [x] 현장 관리 목록 (필터, 검색, 쪽 나누기, 단계 확인 안내)
- [x] 현장 등록·수정 창 (같은 현장 경고, 착공일 미정), 현장 삭제(딸린 기록 함께)
- [x] 현장 상세 (기본 정보, 금액 요약, 단계 바꾸기, 공종별 손익 탭) — 나머지 탭은 각 단계에서
- [x] 공종·업체 (공종 이름·순서 바꾸기, 업체 등록·이름 변경·합치기·삭제)

## 4. 배포 (deploy)
- [ ] 배포 서버 / 환경 결정
- [ ] 프론트 빌드 스크립트 (`npm run build` → 서버 업로드)
- [ ] 백엔드 빌드 · 재시작 스크립트 (jar 빌드 → 실행)
- [ ] 웹 서버 설정 (Nginx: 정적 파일 + `/api` 프록시)
- [ ] 환경 변수 / 비밀 정보 관리 방법 정하기
- [ ] 배포 절차 문서화 (docs)

## 5. 운영 · 기타
- [ ] DB 백업 방법
- [ ] 로그 관리
- [ ] 테스트 계정 / 샘플 데이터 (가짜 데이터는 완료, 테스트 계정은 로그인 만든 뒤)
