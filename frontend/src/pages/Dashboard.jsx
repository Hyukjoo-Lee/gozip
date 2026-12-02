import { useEffect, useState } from 'react'
import { api } from '../api/client.js'

export default function Dashboard() {
  const [status, setStatus] = useState('확인 중...')

  useEffect(() => {
    // 백엔드 연결 확인용 (Spring에 /api/health 가 생기면 동작)
    api.get('/health')
      .then(() => setStatus('백엔드 연결됨'))
      .catch(() => setStatus('백엔드 미연결'))
  }, [])

  return (
    <section>
      <h2>대시보드</h2>
      <p>서버 상태: {status}</p>
    </section>
  )
}
