import { PROJECT_NAV } from './nav';
import { ShellFrame } from './shell-frame';

/** 배치 틀 — 프로젝트를 연 동안(상단 바 + 그 프로젝트의 왼쪽 메뉴) */
export default function ProjectShell() {
  return <ShellFrame nav={PROJECT_NAV} />;
}
