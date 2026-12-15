export * from './model/kind-screen';
export * from './model/record-draft';
export {
  createRecord,
  deleteRecords,
  readLatestRecord,
  restoreRecord,
  revertRecord,
  saveRecord,
  useRecordWriteRefresh,
  useReferrers,
  useTrash,
  useTrashRefresh,
  type RecordKind,
  type TrashResult,
} from './api/record-writes';
export {
  RecordListFrame,
  useGroupFolding,
  type ListGrouping,
  type RecordListFrameProps,
} from './ui/record-list-frame';
export { RecordPeek, STATE_FIELD, type RecordPeekProps } from './ui/record-peek';
export {
  DESCRIPTION_FIELD,
  RecordDetailFrame,
  RecordFieldRow,
  RecordFields,
  RecordLinesTable,
  RecordSection,
  type RecordDetailFrameProps,
} from './ui/record-detail-frame';
export { RecordEditor, type FieldInputProps, type SaveMore } from './ui/record-editor';
export { RecordConflict } from './ui/record-conflict';
export { RecordVersionDiff } from './ui/record-version-diff';
export { TrashConfirm, TrashList, trashSummary, type TrashTarget } from './ui/record-trash';
