# Gozip ERP - Frontend

React 19 + Vite + React Router

## 실행

```bash
npm install
npm run dev      # http://localhost:3000
npm run build    # dist/ 에 빌드 결과물 생성
```

## 구조

```
src/
  api/          백엔드 API 호출 (client.js)
  components/   공통 컴포넌트
  layouts/      레이아웃 (사이드바 등)
  pages/        화면 단위 컴포넌트
  App.jsx       라우팅
  main.jsx      진입점
```

## 백엔드 연동

개발 서버에서 `/api/*` 요청은 `http://localhost:8080` (Spring)으로 프록시됩니다.
