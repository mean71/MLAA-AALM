import { useSearchParams } from 'react-router';

import { DocumentFormPage } from '../../../documents';
import { tabPath, TABS, type HubTab } from '../model/data-design';
import { DataDesignHub } from './data-design-hub';
import { DataDesignOverview } from './data-design-overview';
import { IntegrityTab } from './integrity-tab';
import { ModelTab } from './model-tab';
import { TablesTab } from './tables-tab';

/** 데이터 설계 문서의 양식(서버 양식의 이름) */
export const TABLE_SPEC_FORM = '테이블 정의서';

/**
 * 데이터 설계 메뉴 — 탭은 주소의 질의(tab)에 실린다(새로 고침 · 뒤로 가기에 그대로). 띠와 탭은 남고 그 아래 고른 탭의 화면이 놓인다.
 */
export function DataDesignPage({ projectId }: { projectId: string }) {
  const [search] = useSearchParams();
  const asked = search.get('tab');
  const tab: HubTab = TABS.some((item) => item.id === asked) ? (asked as HubTab) : 'overview';
  const base = '/projects/' + encodeURIComponent(projectId);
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
      ) : (
        <DocumentFormPage
          projectId={projectId}
          form={TABLE_SPEC_FORM}
          back={{ to: tabPath(base, 'tables'), label: '테이블 정의서로' }}
        />
      )}
    </DataDesignHub>
  );
}
