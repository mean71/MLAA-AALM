import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { t } from '../../../../shared/i18n/t';
import { formatWhen } from '../../../../shared/lib/when';
import { SelectField } from '../../../../shared/ui/base/field';
import { Tabs, type TabItem } from '../../../../shared/ui/base/tabs';
import { DataTable } from '../../../../shared/ui/data-grid/data-table';
import { PageHead } from '../../../../shared/ui/page-head/page-head';
import {
  fieldOf,
  fieldText,
  lineKey,
  lineText,
  type FieldValues,
  type KindScreen,
  type LineColumnScreen,
  type LineValues,
} from '../model/kind-screen';

/** 설명 칸(값 묶음 밖의 버전 칸)을 칸처럼 보이는 자리 */
export const DESCRIPTION_FIELD = '@description';

/** 상세의 구간 하나 — 제목 있는 카드 */
export function RecordSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-4 rounded-card border border-surface-border bg-surface-raised p-4">
      <h2 className="mb-3 text-xl font-bold text-text-strong">{title}</h2>
      {children}
    </section>
  );
}

/** 칸 한 줄 — 이름과 값(값이 비면 「없음」) */
export function RecordFieldRow({
  label,
  value,
  designId,
}: {
  label: string;
  value: string;
  designId?: string;
}) {
  return (
    <div className="flex gap-3 py-1 text-lg" data-design-id={designId}>
      <dt className="w-24 shrink-0 text-text-muted">{label}</dt>
      <dd className="min-w-0 text-text-default">{value || t('req.value.none')}</dd>
    </div>
  );
}

/** 종류 화면 정의의 상세 칸들 — 종류 고유 방식으로 보일 칸은 display가 글을 준다 */
export function RecordFields({
  screen,
  values,
  description,
  display,
}: {
  screen: KindScreen;
  values: FieldValues;
  description?: string;
  display?: (key: string, values: FieldValues) => string | undefined;
}) {
  return (
    <dl>
      {screen.detailFields.map((key) => {
        if (key === DESCRIPTION_FIELD) {
          return (
            <RecordFieldRow
              key={key}
              designId={screen.descriptionDesignId}
              label="설명"
              value={display?.(key, values) ?? (description || '미정 — 아직 적지 않음')}
            />
          );
        }
        const field = fieldOf(screen, key);
        if (!field) return null;
        return (
          <RecordFieldRow
            key={key}
            designId={field.designId}
            label={field.label}
            value={display?.(key, values) ?? fieldText(field, values[key])}
          />
        );
      })}
    </dl>
  );
}

/** 줄 안 편집 — 편집 상태의 줄은 그 열 자리에 입력 칸을 보인다(창이나 옆 패널을 열지 않는다) */
export interface LineEditing {
  /** 편집 상태인 줄인가 */
  active: (line: LineValues) => boolean;
  /** 편집 상태의 줄에서 그 열에 보일 것(입력 칸 · 안내 글) — 주지 않으면 값 그대로 */
  cell: (columnKey: string, line: LineValues) => ReactNode | undefined;
}

/** 딸린 줄 표 — 종류 화면 정의의 열에 끝 열(줄 동작)을 더할 수 있고, 줄 안에서 바로 고칠 수 있다 */
export function RecordLinesTable({
  label,
  columns,
  lines,
  emptyText,
  extra,
  editing,
}: {
  label: string;
  columns: readonly LineColumnScreen[];
  /** 아직 읽는 중이면 undefined */
  lines: readonly LineValues[] | undefined;
  emptyText: string;
  extra?: ReadonlyArray<{ key: string; header: string; cell: (line: LineValues) => ReactNode }>;
  editing?: LineEditing;
}) {
  return (
    <DataTable
      label={label}
      columns={[
        ...columns.map((column) => ({
          key: column.key,
          header: column.label,
          headerTitle: column.help,
          cell: (line: LineValues) => {
            const input = editing?.active(line) ? editing.cell(column.key, line) : undefined;
            if (input !== undefined) return input;
            return column.mono ? (
              <span className="font-mono">{lineText(column, line[column.key])}</span>
            ) : (
              lineText(column, line[column.key])
            );
          },
        })),
        ...(extra ?? []),
      ]}
      rows={lines}
      rowKey={(line) => lineKey(line, lines?.indexOf(line) ?? 0)}
      emptyText={emptyText}
    />
  );
}

export interface RecordDetailFrameProps<Tab extends string> {
  screenId: string;
  back: { to: string; label: string; designId?: string };
  title: string;
  titleDesignId?: string;
  /** 제목 옆 표지(상태 칩 …) */
  titleBadge?: ReactNode;
  actions?: ReactNode;
  /** 머리 아래 알림(결재 요청에서 열었음 · 승인 결과 …) */
  notices?: ReactNode;
  meta: {
    state: string;
    version: number;
    latestVersion: number;
    onVersion: (value: number | undefined) => void;
    versionDesignId?: string;
    /** 볼 버전 뒤에 끼우는 종류 고유 값(담당 · 열린 재확인 …) */
    extra?: ReactNode;
    approvedVersion?: number;
    at?: string;
  };
  tabs: {
    label: string;
    items: readonly TabItem<Tab>[];
    value: Tab;
    onChange: (value: Tab) => void;
    designId?: string;
  };
  /** 고른 탭의 본문 */
  children: ReactNode;
  /** 오른쪽 옆 패널(편집 · 새로 만들기) */
  side?: ReactNode;
}

/**
 * 기록 상세의 일반 틀 — 목록으로 · 머리 · 알림 · 상태 · 버전 고르기 · 탭 · 옆 패널. 탭의 본문은 종류마다 끼운다(내용 칸은
 * RecordFields, 줄은 RecordLinesTable, 추적 · 이력은 공통 패널).
 */
export function RecordDetailFrame<Tab extends string>({
  screenId,
  back,
  title,
  titleDesignId,
  titleBadge,
  actions,
  notices,
  meta,
  tabs,
  children,
  side,
}: RecordDetailFrameProps<Tab>) {
  return (
    <div data-screen-id={screenId}>
      <p className="mb-2 text-md">
        <Link
          data-design-id={back.designId}
          to={back.to}
          className="rounded-sm text-text-link underline"
        >
          {back.label}
        </Link>
      </p>
      <PageHead titleDesignId={titleDesignId} title={title} note={titleBadge} actions={actions} />
      {notices}
      <p className="mb-4 flex flex-wrap gap-3 text-md text-text-muted">
        <span>{t('req.detail.state', { state: meta.state })}</span>
        <span>{t('req.detail.version', { version: meta.version })}</span>
        <SelectField
          data-design-id={meta.versionDesignId}
          label={t('req.detail.viewVersion')}
          value={String(meta.version)}
          onChange={(event) => {
            const value = Number(event.target.value);
            meta.onVersion(value === meta.latestVersion ? undefined : value);
          }}
        >
          {Array.from({ length: meta.latestVersion }, (_, index) => meta.latestVersion - index).map(
            (value) => (
              <option key={value} value={value}>
                {value === meta.latestVersion
                  ? t('req.detail.version.latest', { version: value })
                  : t('req.detail.version.option', { version: value })}
              </option>
            ),
          )}
        </SelectField>
        {meta.extra}
        {meta.approvedVersion ? (
          <span>{t('req.detail.approvedVersion', { version: meta.approvedVersion })}</span>
        ) : null}
        <span>{formatWhen(meta.at)}</span>
      </p>
      <div data-design-id={tabs.designId}>
        <Tabs label={tabs.label} items={tabs.items} value={tabs.value} onChange={tabs.onChange}>
          <div className="body-split">
            <div className="split-pair">
              <div className="w-full min-w-0 flex-1">{children}</div>
              {side}
            </div>
          </div>
        </Tabs>
      </div>
    </div>
  );
}
