// 휴지통 쓰기 · 읽기는 기록 공통(기반)으로 옮겼다 — 요구 화면은 그것을 그대로 쓴다
export {
  deleteRecords,
  restoreRecord,
  useReferrers,
  useTrash,
  useTrashRefresh,
  type TrashResult,
} from '../../foundation/records';
