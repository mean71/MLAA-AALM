import type { ReactNode } from 'react';
import { useSearchParams } from 'react-router';

import { TABS, type HubTab } from '../model/data-design';
import { DataDesignHub } from './data-design-hub';
import { DataDesignOverview } from './data-design-overview';
import { DocumentsTab } from './documents-tab';
import { CompareTab } from './compare-tab';
import { IntegrityTab } from './integrity-tab';
import { ModelTab } from './model-tab';
import { TablesTab } from './tables-tab';

/**
 * 데이터 설계 메뉴 — 탭은 주소의 질의(tab)에 실린다(새로 고침 · 뒤로 가기에 그대로). 띠와 탭은 남고 그 아래 고른 탭의 화면이 놓인다.
 * 문서 탭의 조직 이름과 내보내기 도구는 화면 자리(라우트)가 엮어 넘긴다 — 업무 모듈끼리 서로 가져오지 않는다.
 */
export function DataDesignPage({
  projectId,
  orgName,
  exportTools,
  signBox,
  tableSpec,
}: {
  projectId: string;
  /** 문서 표지 · 데이터베이스 정의서의 기관명 */
  orgName: string;
  /** 문서 탭의 내보내기 도구 */
  exportTools?: (projectName: string) => ReactNode;
  /** 공용 문서 보기의 승인란 */
  signBox?: ReactNode;
  /** 구성 「테이블 정의서」의 공통 문서 보기 */
  tableSpec: ReactNode;
}) {
  const [search] = useSearchParams();
  const asked = search.get('tab');
  const tab: HubTab = TABS.some((item) => item.id === asked) ? (asked as HubTab) : 'overview';
  return (
    <DataDesignHub projectId={projectId} tab={tab}>
      {tab === 'overview' ? (
        <DataDesignOverview projectId={projectId} />
      ) : tab === 'tables' ? (
        <TablesTab projectId={projectId} />
      ) : tab === 'erd' ? (
        <ModelTab projectId={projectId} />
      ) : tab === 'integrity' ? (
        <IntegrityTab projectId={projectId} />
      ) : tab === 'compare' ? (
        <CompareTab projectId={projectId} />
      ) : search.get('form') === 'table-spec' ? (
        tableSpec
      ) : (
        <DocumentsTab projectId={projectId} orgName={orgName} tools={exportTools} sign={signBox} />
      )}
    </DataDesignHub>
  );
}
