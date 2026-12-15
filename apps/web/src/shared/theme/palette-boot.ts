import { DEFAULT_PALETTE } from '../styles/generated/palettes';

// 첫 그림 전에 기기에 기억한 색 테마를 문서 뿌리에 건다 — 화면 코드가 뜨기 전의 기본 색 깜빡임을 없앤다.
// 문서 머리의 작은 스크립트(root.tsx)로 나가며 글은 빌드 때 고정된다(내용 보안 정책의 해시는 빌드가 계산).
// 이름 모양만 보고 건다 — 목록에 없는 이름은 걸려도 맞는 선택자가 없어 기본 색이고, 화면 코드가 뜨면 지운다.
export const PALETTE_KEY = 'mlaa.palette';
export const PALETTE_BOOT_SCRIPT =
  'try{var p=localStorage.getItem(' +
  JSON.stringify(PALETTE_KEY) +
  ');if(p&&p!==' +
  JSON.stringify(DEFAULT_PALETTE) +
  '&&/^[a-z][a-z0-9-]*$/.test(p))document.documentElement.dataset.palette=p}catch(e){}';
