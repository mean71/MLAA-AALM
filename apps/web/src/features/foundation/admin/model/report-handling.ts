import type { OpsReport, OpsReportStatusCount } from '../../../../shared/api/generated/types.gen';
import type { MessageKey } from '../../../../shared/i18n/t';
import type { StatusTone } from '../../../../shared/ui/base/status-badge';

export type Report = OpsReport;
export type ReportStatus = Report['status'];

/** 처리 상태 — 보고가 지나가는 차례 */
export const REPORT_STATUSES: readonly ReportStatus[] = ['접수됨', '확인 중', '답함', '닫힘'];

export const REPORT_TONE: Record<ReportStatus, StatusTone> = {
  접수됨: 'info',
  '확인 중': 'progress',
  답함: 'success',
  닫힘: 'neutral',
};

/** 처리 상태 탭 — 열린 것(닫힘이 아닌 것) · 상태 넷 · 모두 */
export type ReportTab = 'open' | ReportStatus | 'all';

export const REPORT_TABS: readonly ReportTab[] = ['open', ...REPORT_STATUSES, 'all'];

/** 탭의 글 — 상태 탭은 상태 값 그대로 */
export const TAB_LABEL: Partial<Record<ReportTab, MessageKey>> = {
  open: 'ops.rep.tab.open',
  all: 'ops.rep.tab.all',
};

/** 쪽 크기 — 계약이 받는 값 */
export const REPORT_SIZES = [25, 50, 100] as const;
export type ReportSize = (typeof REPORT_SIZES)[number];

/** 한 번에 바꿀 수 있는 보고 수(계약과 같은 값) — 쪽 크기의 가장 큰 값과 같다 */
export const CHANGE_MAX = 100;

/** 탭이 보내는 거르는 조건 — 「모두」는 조건 없음 */
export function tabFilter(tab: ReportTab): string[] | undefined {
  if (tab === 'all') return undefined;
  return [`status:${tab === 'open' ? '열린 것' : tab}`];
}

/** 탭마다의 건수 — 응답의 상태별 건수에서. 열린 것 = 닫힘이 아닌 것의 합, 모두 = 합 */
export function tabCounts(counts: readonly OpsReportStatusCount[]): Record<ReportTab, number> {
  const of = (status: ReportStatus) => counts.find((item) => item.status === status)?.total ?? 0;
  const all = REPORT_STATUSES.reduce((sum, status) => sum + of(status), 0);
  return {
    open: all - of('닫힘'),
    접수됨: of('접수됨'),
    '확인 중': of('확인 중'),
    답함: of('답함'),
    닫힘: of('닫힘'),
    all,
  };
}

/** 보고 ID의 짧은 꼴 — 앞 8자 */
export function shortId(id: string): string {
  return id.slice(0, 8);
}
