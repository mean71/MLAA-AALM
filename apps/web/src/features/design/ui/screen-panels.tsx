/** 화면 만들기 · 머리 고치기, 구성요소 · 영역 · 동작 · 검증 편집 — 모두 옆 패널 */
import type { RecordView } from '../../../shared/api/generated/types.gen';
import { useRecord } from '../../../shared/api/use-record';
import { Skeleton } from '../../../shared/ui/base/skeleton';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import { linesOf, valuesOf, type FieldValues, type LineValues } from '../../foundation/records';
import { TITLE_KEY } from '../../foundation/records';
import {
  latestRecord,
  useScreenChoices,
  writeDesign,
  writeScreen,
  type ScreenChoice,
  type WriteOutcome,
} from '../api/screen-writes';
import {
  AREA_PLACES,
  checkAction,
  checkArea,
  checkItem,
  checkScreen,
  checkValidation,
  compact,
  itemKindOf,
  NEW_AREA,
  NEW_AREA_NAMED,
  PAGE_KINDS,
  putLine,
  receives,
  suggestNumber,
  triggersFor,
  UI_TYPES,
  uiTypeOf,
} from '../model/screen-write';
import { WritePanel, type PanelBase, type PanelField } from './write-panel';

const pairs = (values: readonly string[]) => values.map((value) => [value, value] as const);
const str = (value: unknown) => (typeof value === 'string' ? value : '');

function Loading() {
  return (
    <div role="status" aria-label="불러오는 중" className="w-full p-4">
      <Skeleton className="h-40 w-full" />
    </div>
  );
}

const SCREEN_FIELDS = [
  'scr.page_kind',
  'scr.parent',
  'scr.ext_no',
  'scr.persona',
  'scr.purpose',
  'scr.done',
] as const;

/** 화면 만들기(recordId 없음) · 머리 고치기 */
export function ScreenHeadPanel({
  projectId,
  recordId,
  parentId,
  onClose,
  onDone,
}: {
  projectId: string;
  recordId?: string;
  /** 만들기를 누른 자리의 화면 */
  parentId?: string;
  onClose: () => void;
  onDone: (outcome: WriteOutcome) => void;
}) {
  const choices = useScreenChoices(projectId, true);
  const record = useRecord(
    { path: { record_id: recordId ?? '' } },
    { enabled: !!recordId, retry: false, staleTime: 0 },
  );
  if (choices.isError || (recordId && record.isError && !record.data))
    return (
      <ErrorState
        error={choices.error ?? record.error}
        title="화면 편집을 불러오지 못했습니다"
        onRetry={() => void (choices.isError ? choices.refetch() : record.refetch())}
      />
    );
  if (!choices.data || (recordId && (!record.data || record.isFetching))) return <Loading />;
  const screens: ScreenChoice[] = choices.data;
  const parents = screens.filter((screen) => screen.id !== recordId);
  const noOf = (id: unknown) => screens.find((screen) => screen.id === id)?.no ?? '';
  const used = screens.map((screen) => screen.no);
  const baseOf = (view: RecordView | undefined): PanelBase => ({
    record: view,
    values: view
      ? { [TITLE_KEY]: view.title ?? '', ...valuesOf(view) }
      : {
          [TITLE_KEY]: '',
          'scr.page_kind': '',
          'scr.parent': parentId ?? '',
          'scr.ext_no': '',
        },
  });
  const initial = baseOf(recordId ? record.data : undefined);
  const fields = (): PanelField[] => [
    {
      key: 'scr.page_kind',
      label: '화면 종류',
      input: 'select',
      options: pairs(PAGE_KINDS),
      designId: 'PG-DSN-11-D1:kind',
    },
    {
      key: 'scr.parent',
      label: '부모 화면',
      input: 'select',
      optional: true,
      options: parents.map((screen) => [screen.id, `${screen.no} ${screen.title}`.trim()]),
      designId: 'PG-DSN-11-D1:parent',
    },
    {
      key: 'scr.ext_no',
      label: '화면 번호',
      input: 'text',
      max: 100,
      designId: 'PG-DSN-11-D1:no',
    },
    {
      key: TITLE_KEY,
      label: '화면 이름',
      input: 'text',
      max: 500,
      designId: 'PG-DSN-11-D1:name',
    },
    {
      key: 'scr.persona',
      label: '누가',
      input: 'textarea',
      max: 200,
      designId: 'PG-DSN-11-D1:who',
    },
    {
      key: 'scr.purpose',
      label: '하러 오는 일',
      input: 'textarea',
      max: 4000,
      designId: 'PG-DSN-11-D1:job',
    },
    {
      key: 'scr.done',
      label: '끝나면',
      input: 'text',
      max: 4000,
      designId: 'PG-DSN-11-D1:done',
    },
  ];
  // 번호를 손대지 않았으면(비었거나 앞서 제안한 그대로) 종류 · 부모에 맞춰 다시 제안한다
  const derive = (key: string, values: FieldValues) => {
    if (recordId || (key !== 'scr.page_kind' && key !== 'scr.parent')) return values;
    const typed = str(values['scr.ext_no']);
    if (typed && typed !== str(values.suggested)) return values;
    const suggested = suggestNumber(str(values['scr.page_kind']), noOf(values['scr.parent']), used);
    return { ...values, 'scr.ext_no': suggested, suggested };
  };
  return (
    <WritePanel
      key={recordId ?? 'new'}
      title={recordId ? '화면 고치기' : '화면 만들기'}
      base={initial}
      fields={fields}
      derive={derive}
      check={(values, view) => {
        const before = view ? str(valuesOf(view)['scr.ext_no']) : '';
        const no = str(values['scr.ext_no']).trim();
        const errors = checkScreen(values, no !== before);
        if (!errors['scr.ext_no'] && no !== before && used.includes(no))
          errors['scr.ext_no'] = '이미 있는 화면 번호입니다';
        return errors;
      }}
      readLatest={recordId ? async () => baseOf(await latestRecord(recordId)) : undefined}
      designIds={{
        title: 'PG-DSN-11-D1:title',
        save: 'PG-DSN-11-D1:b-save',
        cancel: 'PG-DSN-11-D1:b-cancel',
      }}
      onClose={onClose}
      onSave={async (values, base, more) => {
        const next: FieldValues = base.record ? { ...valuesOf(base.record) } : {};
        for (const key of SCREEN_FIELDS) {
          const value = str(values[key]).trim();
          if (value) next[key] = value;
          else delete next[key];
        }
        onDone(
          await writeScreen(projectId, base.record, str(values[TITLE_KEY]).trim(), next, more),
        );
      }}
    />
  );
}

export type LineTarget =
  | { kind: 'item'; lineId?: number }
  | { kind: 'area'; lineId: number }
  | { kind: 'action'; lineId?: number }
  | { kind: 'validation'; lineId?: number };

const ARRAY = {
  item: 'sci_lines',
  area: 'sci_lines',
  action: 'sca_lines',
  validation: 'scv_lines',
} as const;

const TITLES = {
  item: ['구성요소 더하기', '구성요소 편집'],
  area: ['영역 더하기', '영역 편집'],
  action: ['동작 더하기', '동작 편집'],
  validation: ['검증 더하기', '검증 편집'],
} as const;

const BUTTON_IDS = {
  item: {
    title: 'PG-DSN-12-D1:title',
    save: 'PG-DSN-12-D1:b-save',
    cancel: 'PG-DSN-12-D1:b-cancel',
  },
  area: undefined,
  action: {
    title: 'PG-DSN-12-D2:title',
    save: 'PG-DSN-12-D2:b-save',
    cancel: 'PG-DSN-12-D2:b-cancel',
  },
  validation: {
    title: 'PG-DSN-12-D3:title',
    save: 'PG-DSN-12-D3:b-save',
    cancel: 'PG-DSN-12-D3:b-cancel',
  },
} as const;

/** 설계서의 줄 하나를 더하거나 고치는 패널 */
export function LinePanel({
  projectId,
  screen,
  design,
  target,
  onClose,
  onDone,
}: {
  projectId: string;
  screen: { id: string; title: string };
  /** 화면 설계서 기록 — 아직 없으면 첫 저장 때 만든다 */
  design: RecordView | undefined;
  target: LineTarget;
  onClose: () => void;
  onDone: (outcome: WriteOutcome) => void;
}) {
  const array = ARRAY[target.kind];
  const lineId = target.lineId;
  /** 그 기록에서 고치는 줄과 편집 칸의 처음 값. 고치던 줄이 없으면 null */
  const baseOf = (view: RecordView | undefined): PanelBase | null => {
    const record = valuesOf(view);
    const line = linesOf(record, array).find((candidate) => candidate.line_id === lineId);
    if (lineId !== undefined && !line) return null;
    const values: FieldValues = { ...line };
    delete values.line_id;
    if (target.kind === 'item') {
      if (!line) values['sci.ui_type'] = '';
    } else if (target.kind === 'area') {
      const layout = linesOf(record, 'scl_lines').find(
        (candidate) => candidate['scl.area'] === line?.['sci.no'],
      );
      values['area.place'] = str(layout?.['scl.place']) || '본문';
    } else if (target.kind === 'action' && !line) {
      values['sca.item'] = '';
      values['sca.trigger'] = '화면 열림';
    }
    return { record: view, values };
  };
  const initial = baseOf(design);
  if (!initial)
    return (
      <p role="alert" className="text-tone-danger-fg">
        고칠 줄을 찾지 못했습니다 — 다시 불러온 뒤 열어 주세요
      </p>
    );

  const record = valuesOf(design);
  const items = linesOf(record, 'sci_lines');
  const areas = items.filter((line) => line['sci.kind'] === '영역');
  const components = items.filter((line) => line['sci.kind'] !== '영역');
  const nameOf = (line: LineValues) => `${str(line['sci.no'])} ${str(line['sci.name'])}`.trim();
  const byNo = (no: unknown) => items.find((line) => line['sci.no'] === no);
  const keep = (value: unknown, list: readonly string[]) =>
    str(value) && !list.includes(str(value)) ? [...list, str(value)] : list;

  // 고를 영역 — 이 화면의 영역, 아직 없으면 머리 · 본문, 그리고 새 이름
  const areaOptions: Array<readonly [string, string]> = areas.map((line) => [
    str(line['sci.no']),
    str(line['sci.name']),
  ]);
  if (!design || design.approved_version === undefined) {
    for (const name of ['머리', '본문'])
      if (!areas.some((line) => line['sci.name'] === name))
        areaOptions.push([NEW_AREA + name, name]);
    areaOptions.push([NEW_AREA_NAMED, '새 영역']);
  }

  const fields = (values: FieldValues): PanelField[] => {
    if (target.kind === 'area')
      return [
        { key: 'sci.name', label: '이름', input: 'text', max: 200 },
        { key: 'area.place', label: '자리', input: 'radio', options: pairs(AREA_PLACES) },
      ];
    if (target.kind === 'item') {
      const type = uiTypeOf(str(values['sci.ui_type']));

      return [
        { designId: 'PG-DSN-12-D1:name', key: 'sci.name', label: '이름', input: 'text', max: 200 },
        {
          key: 'sci.ui_type',
          label: 'UI 유형',
          input: 'text',
          max: 50,
          suggestions: UI_TYPES.map((entry) => entry.name),
          hint: '목록에서 고르거나 직접 적습니다',
          designId: 'PG-DSN-12-D1:type',
        },
        ...(str(values['sci.ui_type']).trim()
          ? ([
              {
                key: 'sci.kind',
                label: '값의 갈래',
                input: 'show',
                show: `${itemKindOf(str(values['sci.ui_type']).trim())} — UI 유형에서 정해집니다`,
                designId: 'PG-DSN-12-D1:vkind',
              },
            ] satisfies PanelField[])
          : []),
        {
          key: 'sci.parent',
          label: '영역',
          input: 'select',
          options: areaOptions,
          designId: 'PG-DSN-12-D1:area',
        },
        ...(values['sci.parent'] === NEW_AREA_NAMED
          ? ([
              { key: 'area.name', label: '새 영역 이름', input: 'text', max: 200 },
              { key: 'area.place', label: '자리', input: 'radio', options: pairs(AREA_PLACES) },
            ] satisfies PanelField[])
          : []),
        {
          key: 'sci.meaning',
          label: '값의 뜻',
          input: 'text',
          optional: true,
          max: 4000,
          designId: 'PG-DSN-12-D1:vmean',
        },
        {
          key: 'sci.example',
          label: '예시 값',
          input: 'text',
          optional: true,
          max: 1000,
          designId: 'PG-DSN-12-D1:vex',
        },
        ...(type?.receive
          ? ([
              { designId: 'PG-DSN-12-D1:req', key: 'sci.required', label: '필수', input: 'check' },
              {
                key: 'sci.default',
                label: '기본값',
                input: 'text',
                optional: true,
                max: 500,
                designId: 'PG-DSN-12-D1:def',
              },
            ] satisfies PanelField[])
          : []),
        ...(type?.columns
          ? ([
              {
                key: 'sci.columns',
                label: '열 이름',
                input: 'textarea',
                max: 4000,
                designId: 'PG-DSN-12-D1:cols',
              },
            ] satisfies PanelField[])
          : []),
        ...(type?.options
          ? ([
              {
                key: 'sci.options',
                label: '선택지',
                input: 'textarea',
                max: 4000,
                designId: 'PG-DSN-12-D1:opts',
              },
            ] satisfies PanelField[])
          : []),
      ];
    }
    if (target.kind === 'action') {
      return [
        {
          key: 'sca.item',
          label: '구성요소',
          input: 'select',
          optional: true,
          options: components.map((line) => [str(line['sci.no']), nameOf(line)]),
          designId: 'PG-DSN-12-D2:item',
        },
        {
          key: 'sca.trigger',
          label: '계기',
          input: 'radio',
          options: pairs(
            keep(initial.values['sca.trigger'], triggersFor(byNo(values['sca.item']))),
          ),
          designId: 'PG-DSN-12-D2:trig',
        },
        {
          key: 'sca.cond',
          label: '조건',
          input: 'text',
          optional: true,
          max: 4000,
          designId: 'PG-DSN-12-D2:cond',
        },
        {
          key: 'sca.process',
          label: '처리',
          input: 'textarea',
          max: 4000,
          designId: 'PG-DSN-12-D2:proc',
        },
        {
          key: 'sca.message',
          label: '메시지',
          input: 'text',
          optional: true,
          max: 4000,
          designId: 'PG-DSN-12-D2:msg',
        },
        {
          key: 'sca.on_fail',
          label: '실패했을 때',
          input: 'textarea',
          max: 4000,
          designId: 'PG-DSN-12-D2:fail',
        },
      ];
    }

    const current = byNo(values['scv.item']);
    const takers = components.filter((line) => receives(line) || line === current);
    return [
      {
        key: 'scv.item',
        label: '구성요소',
        input: 'select',
        options: takers.map((line) => [str(line['sci.no']), nameOf(line)]),
        designId: 'PG-DSN-12-D3:item',
      },
      { designId: 'PG-DSN-12-D3:rule', key: 'scv.rule', label: '규칙', input: 'text', max: 4000 },
      {
        key: 'scv.message',
        label: '걸렸을 때 문구',
        input: 'text',
        max: 4000,
        designId: 'PG-DSN-12-D3:msg',
      },
      {
        key: 'scv.when',
        label: '검사 시점',
        input: 'radio',
        options: [
          ['', '공통을 따름'],
          ...pairs(keep(initial.values['scv.when'], ['칸을 떠날 때', '저장할 때만'])),
        ],
        designId: 'PG-DSN-12-D3:when',
      },
    ];
  };

  const derive = (key: string, values: FieldValues) => {
    if (target.kind === 'action' && key === 'sca.item') {
      const allowed = triggersFor(byNo(values['sca.item']));
      return allowed.includes(str(values['sca.trigger']))
        ? values
        : { ...values, 'sca.trigger': allowed[0] };
    }
    if (target.kind === 'item' && values['sci.parent'] === NEW_AREA_NAMED && !values['area.place'])
      return { ...values, 'area.place': '본문' };
    return values;
  };

  /** 편집 칸 → 저장할 줄 */
  const lineOf = (values: FieldValues, before: LineValues | undefined): LineValues => {
    const line: LineValues = { ...values, ...(lineId !== undefined ? { line_id: lineId } : {}) };
    delete line['area.name'];
    delete line['area.place'];
    if (target.kind === 'item') {
      const type = str(values['sci.ui_type']).trim();
      // UI 유형을 바꿨을 때만 값의 갈래를 다시 정하고, 새 유형에 없는 칸의 값을 버린다
      if (!before || before['sci.ui_type'] !== type) {
        line['sci.kind'] = itemKindOf(type);
        const known = uiTypeOf(type);
        if (known && !known.receive) {
          delete line['sci.required'];
          delete line['sci.default'];
        }
        if (known && !known.columns) delete line['sci.columns'];
        if (known && !known.options) delete line['sci.options'];
      }
      if (line['sci.required'] === false && before?.['sci.required'] === undefined)
        delete line['sci.required'];
    }
    return compact(line);
  };

  const save = async (
    values: FieldValues,
    base: PanelBase,
    more: Parameters<typeof writeDesign>[4],
  ) => {
    let view = base.record;
    let next = valuesOf(view);
    const before = linesOf(next, array).find((candidate) => candidate.line_id === lineId);
    let edited = values;
    let key = more.requestKey;
    if (target.kind === 'item') {
      const picked = str(values['sci.parent']);
      if (picked.startsWith(NEW_AREA)) {
        const name = picked === NEW_AREA_NAMED ? str(values['area.name']).trim() : picked.slice(1);
        const place =
          picked === NEW_AREA_NAMED
            ? str(values['area.place']) || '본문'
            : name === '머리'
              ? '위'
              : '본문';
        const areaLine = { 'sci.name': name, 'sci.kind': '영역' };
        if (!view) {
          // 새 설계서 — 번호를 쓴 적이 없으므로 영역을 1번으로 함께 만든다
          next = {
            sci_lines: [{ ...areaLine, 'sci.no': '1', client_line_key: 'area' }],
            scl_lines: [{ 'scl.area': '1', 'scl.place': place, client_line_key: 'layout' }],
          };
          edited = { ...values, 'sci.parent': '1' };
        } else {
          // 번호는 서버가 매기므로 영역을 먼저 저장하고 그 번호를 읽어 구성요소를 놓는다
          const found = linesOf(next, 'sci_lines').find(
            (line) => line['sci.kind'] === '영역' && line['sci.name'] === name,
          );
          if (!found) {
            await writeDesign(
              projectId,
              screen,
              view,
              putLine(next, 'sci_lines', areaLine, 'area'),
              { ...more, requestKey: crypto.randomUUID() },
            );
            view = await latestRecord(view.id);
            next = valuesOf(view);
          }
          const area = linesOf(next, 'sci_lines').find(
            (line) => line['sci.kind'] === '영역' && line['sci.name'] === name,
          );
          const no = str(area?.['sci.no']);
          if (!linesOf(next, 'scl_lines').some((line) => line['scl.area'] === no))
            next = putLine(next, 'scl_lines', { 'scl.area': no, 'scl.place': place }, 'layout');
          edited = { ...values, 'sci.parent': no };
          key = crypto.randomUUID();
        }
      }
    }
    next = putLine(next, array, lineOf(edited, before), 'line');
    if (target.kind === 'area') {
      const no = str(before?.['sci.no']);
      const layout = linesOf(next, 'scl_lines').find((line) => line['scl.area'] === no);
      next = putLine(
        next,
        'scl_lines',
        { ...layout, 'scl.area': no, 'scl.place': str(values['area.place']) },
        'layout',
      );
    }
    onDone(await writeDesign(projectId, screen, view, next, { ...more, requestKey: key }));
  };

  return (
    <WritePanel
      key={`${target.kind}-${lineId ?? 'new'}`}
      title={TITLES[target.kind][lineId === undefined ? 0 : 1]}
      base={initial}
      fields={fields}
      derive={derive}
      check={(values, view) => {
        const current = valuesOf(view);
        if (target.kind === 'item') return checkItem(values, current, lineId);
        if (target.kind === 'area') return checkArea(values, current, lineId);
        if (target.kind === 'action') return checkAction(values, current, lineId);
        return checkValidation(values, current, lineId);
      }}
      readLatest={design ? async () => baseOf(await latestRecord(design.id)) : undefined}
      designIds={BUTTON_IDS[target.kind]}
      onClose={onClose}
      onSave={save}
    />
  );
}
