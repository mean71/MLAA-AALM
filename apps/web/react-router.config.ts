import type { Config } from '@react-router/dev/config';

// 서버 렌더링 없이 브라우저에서만 도는 앱(SPA). 소개 화면 미리 만들기는 그 화면을 만들 때 켠다
export default {
  appDirectory: 'src',
  ssr: false,
} satisfies Config;
