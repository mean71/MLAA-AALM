import type {
  GetApiV1MePermissionsResponse,
  JudgmentItem,
} from '../../../shared/api/generated/types.gen';

export const REQUEST_KIND = '결정 요청';

export const CLASSES = [
  '계정·권한',
  '승인·병합',
  '다리·실행',
  '원문 기록',
  '환경·비용',
  '화면',
  '값·조사',
] as const;

export const TYPES = [
  '제품 동작',
  '보장 수준',
  '비용',
  '값',
  '사용자 행동',
  '문서 승인',
  '기술 선택',
] as const;

export const STATUSES = ['열림', '답함', '결정됨', '보류', '대체', '취소'] as const;

export const CLOSES = ['보류', '대체', '취소'] as const;

export const CHECKED = '확인함';
export const UNCHECKED = '일반 사실 — 확인 안 함';

/** 결정으로 이어 쓸 물음 — 결정 쓰기 화면이 받아 채운다 */
export interface RequestSource {
  id: string;
  version: number;
  no: string;
  question: string;
  answer: string;
}

export interface OptionDraft {
  key: string;
  lineId?: number;
  name: string;
  effect: string;
  cost: string;
  follow: string;
}

export interface BasisDraft {
  key: string;
  lineId?: number;
  text: string;
  mark: string;
}

export interface RequestDraft {
  question: string;
  category: string;
  type: string;
  blocks: string;
  blocksVersion: number | null;
  options: OptionDraft[];
  /** 추천한 선택지의 열쇠. 추천하지 못하면 'none', 아직 고르지 않았으면 빈 글 */
  recommend: string;
  noReason: string;
  basis: BasisDraft[];
}

export const emptyOption = (key: string): OptionDraft => ({
  key,
  name: '',
  effect: '',
  cost: '',
  follow: '',
});

export const emptyBasis = (key: string): BasisDraft => ({ key, text: '', mark: CHECKED });

export function emptyDraft(): RequestDraft {
  return {
    question: '',
    category: '',
    type: '',
    blocks: '',
    blocksVersion: null,
    options: [emptyOption('o1'), emptyOption('o2')],
    recommend: '',
    noReason: '',
    basis: [emptyBasis('b1')],
  };
}

type Line = Record<string, unknown>;

const lines = (value: unknown): Line[] => (Array.isArray(value) ? (value as Line[]) : []);
const text = (value: unknown): string => (typeof value === 'string' ? value : '');

export function fieldsOf(item: JudgmentItem): Record<string, unknown> {
  return item.field_values as unknown as Record<string, unknown>;
}

export function optionsOf(item: JudgmentItem) {
  return lines(fieldsOf(item)['opt_lines']).map((line) => ({
    number: Number(line['opt.no']),
    name: text(line['opt.name']),
    effect: text(line['opt.effect']),
    cost: text(line['opt.cost']),
    follow: text(line['opt.follow']),
  }));
}

export function basisOf(item: JudgmentItem) {
  return lines(fieldsOf(item)['jb_lines']).map((line) => ({
    number: text(line['jb.no']),
    text: text(line['jb.text']),
    mark: text(line['jb.mark']),
  }));
}

/** 선택지 번호 → 「2. 이름」. 번호가 없으면 빈 글 */
export function optionName(item: JudgmentItem, number: number | undefined): string {
  const found = optionsOf(item).find((option) => option.number === number);
  return found ? `${found.number}. ${found.name}` : '';
}

export function draftOf(item: JudgmentItem): RequestDraft {
  const values = fieldsOf(item);
  const options = lines(values['opt_lines']).map((line, index) => ({
    key: 'o' + (index + 1),
    lineId: Number(line['line_id']),
    name: text(line['opt.name']),
    effect: text(line['opt.effect']),
    cost: text(line['opt.cost']),
    follow: text(line['opt.follow']),
  }));
  const reco = values['ji.reco'];
  return {
    question: text(values['ji.question']),
    category: text(values['ji.class']),
    type: text(values['ji.kind']),
    blocks: text(values['ji.blocks']),
    blocksVersion: typeof values['ji.blocks_ver'] === 'number' ? values['ji.blocks_ver'] : null,
    options,
    recommend: typeof reco === 'number' ? (options[reco - 1]?.key ?? '') : 'none',
    noReason: text(values['ji.noreco_reason']),
    basis: lines(values['jb_lines']).map((line, index) => ({
      key: 'b' + (index + 1),
      lineId: Number(line['line_id']),
      text: text(line['jb.text']),
      mark: text(line['jb.mark']),
    })),
  };
}

/** 저장 전에 보는 빠진 칸 — 규칙 판정은 서버가 한다 */
export function missingOf(draft: RequestDraft): Record<string, string> {
  const missing: Record<string, string> = {};
  if (!draft.question.trim()) missing['question'] = '물음을 적어 주세요';
  if (!draft.category) missing['category'] = '분류를 골라 주세요';
  if (!draft.type) missing['type'] = '종류를 골라 주세요';
  for (const option of draft.options) {
    if (!option.name.trim()) missing['name-' + option.key] = '선택지 이름을 적어 주세요';
    if (!option.effect.trim()) missing['effect-' + option.key] = '고르면 바뀌는 것을 적어 주세요';
  }
  if (!draft.recommend) missing['recommend'] = '추천을 고르거나 「추천하지 못함」을 골라 주세요';
  if (draft.recommend === 'none' && !draft.noReason.trim())
    missing['noReason'] = '추천하지 못하는 이유를 적어 주세요';
  if (draft.recommend && draft.recommend !== 'none' && !draft.basis.some((b) => b.text.trim()))
    missing['basis'] = '추천에는 근거를 하나 이상 적어 주세요';
  return missing;
}

export function toRequestValues(draft: RequestDraft): Record<string, unknown> {
  const line = (key: string, lineId: number | undefined) =>
    lineId === undefined ? { client_line_key: key } : { line_id: lineId };
  const recommended = draft.options.findIndex((option) => option.key === draft.recommend);
  return {
    'ji.question': draft.question.trim(),
    'ji.class': draft.category,
    'ji.kind': draft.type,
    ...(draft.blocks
      ? { 'ji.blocks': draft.blocks, 'ji.blocks_ver': draft.blocksVersion ?? 1 }
      : {}),
    ...(recommended >= 0
      ? { 'ji.reco': recommended + 1 }
      : { 'ji.noreco_reason': draft.noReason.trim() }),
    opt_lines: draft.options.map((option) => ({
      ...line(option.key, option.lineId),
      'opt.name': option.name.trim(),
      'opt.effect': option.effect.trim(),
      ...(option.cost.trim() ? { 'opt.cost': option.cost.trim() } : {}),
      ...(option.follow.trim() ? { 'opt.follow': option.follow.trim() } : {}),
    })),
    jb_lines: draft.basis
      .filter((basis) => basis.text.trim())
      .map((basis) => ({
        ...line(basis.key, basis.lineId),
        'jb.text': basis.text.trim(),
        'jb.mark': basis.mark,
      })),
  };
}

/** 묶음 종류 — 추천이 없으면 다, 확인하지 않은 근거가 있으면 나, 그 밖은 가(저장하지 않고 계산) */
export function bundleOf(draft: RequestDraft): '가' | '나' | '다' {
  if (draft.recommend === 'none' || !draft.recommend) return '다';
  return draft.basis.some((b) => b.text.trim() && b.mark === UNCHECKED) ? '나' : '가';
}

export function requestTone(status: string): 'info' | 'success' | 'warning' | 'neutral' {
  if (status === '열림') return 'warning';
  if (status === '답함') return 'info';
  if (status === '결정됨') return 'success';
  return 'neutral';
}

export function canDraftRequests(data: GetApiV1MePermissionsResponse | undefined): boolean {
  if (!data) return false;
  return data.actions.includes(data.record_kind_actions?.[REQUEST_KIND] ?? 'P-JUDGMENT-DRAFT');
}
