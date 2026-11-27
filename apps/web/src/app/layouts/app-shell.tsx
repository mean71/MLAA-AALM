import { APP_NAV } from './nav';
import { ShellFrame } from './shell-frame';

/** 배치 틀 — 로그인 뒤, 프로젝트를 열지 않은 화면(상단 바 + 대시보드 아래의 메뉴) */
export default function AppShell() {
  return <ShellFrame nav={APP_NAV} />;
}
