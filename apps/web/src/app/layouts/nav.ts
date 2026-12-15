import {
  ROUTE_ACCESS,
  type RouteAccess,
  type RouteId,
} from '../../shared/config/route-guards.generated';
import {
  OPS_CONTROLS_PATH,
  OPS_ENTRY_PATH,
  OPS_REPORTS_PATH,
} from '../../features/foundation/admin';
import type { MessageKey } from '../../shared/i18n/t';
import type { IconName } from '../../shared/ui/icon/icon';

// 생성 대상 — 손으로 둔 임시. 메뉴의 항목 · 순서 · 묶음과 빵부스러기는 정보 구조에서 계산하는 것이고,
// 생성기가 저장소에 오면 생성물로 바뀐다. 지금은 구현된 화면만 적는다.

export interface NavItem {
  /** 라우트 ID(화면 번호) */
  id: string;
  label: MessageKey;
  icon: IconName;
  /** 주소 — 프로젝트 메뉴는 :projectId 자리를 가진다 */
  to: string;
  /** 이 주소와 꼭 같을 때만 「지금 여기」로 표시한다 — 아래 화면들의 머리가 되는 주소에 쓴다 */
  exact?: boolean;
}

export interface NavGroup {
  label: MessageKey;
  items: readonly NavItem[];
}

export interface NavTree {
  /** 메뉴 묶음에 다는 화면 설계 항목 ID(「틀 화면 ID:항목 ID」) */
  menuDesignId: string;
  /** 맨 위에 늘 있는 자리 */
  top: NavItem;
  groups: readonly NavGroup[];
  /** 맨 아래에 늘 있는 자리(없을 수 있다) */
  bottom: NavItem | null;
}

/** 프로젝트를 열지 않은 화면의 메뉴 */
export const APP_NAV: NavTree = {
  menuDesignId: 'PG-COM-10:tr-menu',
  top: { id: 'PG-HOME-01', label: 'nav.dashboard', icon: 'dashboard', to: '/' },
  groups: [
    {
      label: 'nav.group.org',
      items: [
        { id: 'PG-ORG-01', label: 'nav.orgUsers', icon: 'users', to: '/org/users' },
        { id: 'PG-ORG-07', label: 'nav.orgAudit', icon: 'document', to: '/org/audit' },
      ],
    },
  ],
  bottom: null,
};

/** 프로젝트를 연 동안의 메뉴 */
export const PROJECT_NAV: NavTree = {
  menuDesignId: 'PG-COM-10:tr-menu',
  // 프로젝트를 연 동안 맨 위 자리는 그 프로젝트의 대시보드다 — 조직 대시보드로는 상단의 조직 이름과 프로젝트 바꾸기로 나간다
  top: {
    id: 'PG-PRJ-01',
    label: 'nav.projectDashboard',
    icon: 'dashboard',
    to: '/projects/:projectId',
    exact: true,
  },
  groups: [
    {
      label: 'nav.group.plan',
      items: [
        {
          id: 'PG-REQ-01',
          label: 'nav.requirements',
          icon: 'document',
          to: '/projects/:projectId/requirements',
        },
        {
          // 의사결정 메뉴는 현황 탭으로 연다 — 탭(현황 · 문서 · 결정 기록)은 결정 기록 화면의 주소 안에 있다
          id: 'PG-DEC-01',
          label: 'nav.decisions',
          icon: 'document',
          to: '/projects/:projectId/decisions?tab=overview',
        },
        {
          id: 'PG-SCH-01',
          label: 'nav.work',
          icon: 'document',
          to: '/projects/:projectId/work',
        },
      ],
    },
    {
      label: 'nav.group.design',
      items: [
        {
          // 아키텍처 설계 메뉴는 정의서 탭으로 연다 — 탭(문서 · 정의서 · 뷰 · 드라이버)은 정의서 화면의 틀 안에 있다
          id: 'PG-DSN-01',
          label: 'nav.architecture',
          icon: 'document',
          to: '/projects/:projectId/architecture',
        },
        {
          // 상세 설계 메뉴는 현황 탭으로 연다 — 탭(현황 · 문서 · 프로그램 설계 · 시퀀스 · 상태 전이)은 주소의 tab
          id: 'PG-DSN-40',
          label: 'nav.detailedDesign',
          icon: 'document',
          to: '/projects/:projectId/design/detailed',
        },
        {
          id: 'PG-DSN-41',
          label: 'nav.authzMatrix',
          icon: 'key',
          to: '/projects/:projectId/design/authz-matrix',
        },
        {
          id: 'PG-DSN-11',
          label: 'nav.screenDesign',
          icon: 'document',
          to: '/projects/:projectId/design/screens',
        },
        {
          id: 'PG-DSN-30',
          label: 'nav.interfaces',
          icon: 'document',
          to: '/projects/:projectId/design/interfaces',
        },
        {
          // 데이터 설계 메뉴는 현황 탭으로 연다 — 탭(현황 · 문서 · 관계 모델 · 테이블 정의서 · 무결성)은 주소의 질의에 있다
          id: 'PG-DSN-27',
          label: 'nav.dataDesign',
          icon: 'document',
          to: '/projects/:projectId/design/data',
        },
      ],
    },
    {
      label: 'nav.group.change',
      items: [
        {
          id: 'PG-PRJ-02',
          label: 'nav.projectAudit',
          icon: 'document',
          to: '/projects/:projectId/history',
        },
        {
          id: 'PG-CHG-01',
          label: 'nav.changes',
          icon: 'document',
          to: '/projects/:projectId/changes',
        },
        {
          id: 'PG-CHG-04',
          label: 'nav.rechecks',
          icon: 'document',
          to: '/projects/:projectId/rechecks',
        },
      ],
    },
  ],
  bottom: {
    id: 'PG-SET-01',
    label: 'nav.projectSettings',
    icon: 'key',
    to: '/projects/:projectId/settings',
  },
};

/**
 * 서비스 관리의 메뉴 — 서비스 관리자 계정에만 뜨고, 조직 화면의 메뉴와 섞이지 않는다.
 * 묶음은 열린 서비스 관리 화면만 싣는다.
 */
export const OPS_NAV: NavTree = {
  menuDesignId: 'PG-ADM-00:tr-menu',
  top: { id: 'PG-ADM-00', label: 'nav.ops', icon: 'lock', to: OPS_ENTRY_PATH },
  groups: [
    {
      label: 'nav.group.opsAccount',
      items: [{ id: 'PG-ADM-01', label: 'nav.opsControls', icon: 'key', to: OPS_CONTROLS_PATH }],
    },
    {
      label: 'nav.group.opsSupport',
      items: [{ id: 'PG-ADM-11', label: 'nav.opsReports', icon: 'document', to: OPS_REPORTS_PATH }],
    },
  ],
  bottom: null,
};

/**
 * 계정에 맞는 메뉴(프로젝트를 열지 않은 화면) — 서비스 관리자 계정은 서비스 범위의 내 권한으로 거른 서비스 관리 메뉴,
 * 그 밖의 계정은 조직 범위의 내 권한으로 거른 메뉴.
 */
export function shellNav(serviceAdmin: boolean, actions: readonly string[] | null): NavTree {
  return visibleNav(serviceAdmin ? OPS_NAV : APP_NAV, actions);
}

/**
 * 내 권한으로 들어갈 수 없는 화면을 메뉴에서 뺀다 — 화면의 접근 조건(행위 목록 가운데 하나)을 쓴다.
 * 권한을 아직 모르면(읽는 중 · 실패) 그대로 둔다: 볼 권한은 서버가 호출마다 판정하고, 실패를 빈 권한으로 대신하지 않는다.
 * 항목이 모두 빠진 묶음은 묶음째 뺀다.
 */
export function visibleNav(tree: NavTree, actions: readonly string[] | null): NavTree {
  if (!actions) {
    return tree;
  }
  const allowed = (item: NavItem) => {
    const access: RouteAccess = Object.hasOwn(ROUTE_ACCESS, item.id)
      ? ROUTE_ACCESS[item.id as RouteId]
      : 'signed-in';
    return typeof access === 'string' || access.some((action) => actions.includes(action));
  };
  return {
    ...tree,
    groups: tree.groups
      .map((group) => ({ ...group, items: group.items.filter(allowed) }))
      .filter((group) => group.items.length > 0),
  };
}

/** 주소의 :이름 자리를 채운다 */
export function fillPath(
  pattern: string,
  params: Readonly<Record<string, string | undefined>>,
): string {
  return pattern.replace(/:(\w+)/g, (whole, name: string) => {
    const value = params[name];
    return value === undefined ? whole : encodeURIComponent(value);
  });
}

/** 빵부스러기의 단 이름 — 라우트 ID → 화면 이름 */
const ROUTE_TITLES: Readonly<Record<string, MessageKey>> = {
  'PG-HOME-01': 'page.projects.title',
  'PG-ADM-00': 'page.ops.title',
  'PG-ADM-01': 'page.opsControls.title',
  'PG-ADM-11': 'page.opsReports.title',
  'PG-ORG-07': 'page.orgAudit.title',
  'PG-PRJ-02': 'page.projectAudit.title',
  'PG-ORG-01': 'page.orgUsers.title',
  'PG-ORG-02': 'page.orgUser.title',
  'PG-REQ-01': 'page.requirements.title',
  'PG-CHG-01': 'page.changes.title',
  'PG-CHG-04': 'page.rechecks.title',
  'PG-REQ-12': 'page.requirementsDocument.title',
  'PG-SET-01': 'page.projectSettings.title',
  'PG-TRC-02': 'page.traceDocument.title',
  'PG-DSN-27': 'page.dataDesign.title',
  'PG-DSN-22': 'page.tableDetail.title',
  'PG-DSN-01': 'page.architecture.title',
  'PG-DSN-02': 'page.architectureViews.title',
  'PG-REQ-08': 'page.architectureDrivers.title',
  'PG-DSN-30': 'page.interfaces.title',
};

/** 주소로는 겹치지 않는 상세 화면의 위 단 — 정보 구조의 부모(상세 › 그 목록) */
const ROUTE_PARENTS: Readonly<Record<string, { id: string; to: string }>> = {
  'PG-ORG-02': { id: 'PG-ORG-01', to: '/org/users' },
};

export interface Crumb {
  id: string;
  label: MessageKey;
  to: string;
}

/**
 * 지금 위치 — 맞은 라우트를 뿌리부터 따라 내려가며 화면 이름이 있는 것만 단으로 삼는다(네 단까지).
 * 같은 화면의 기본 탭(…--index)은 단을 늘리지 않는다.
 */
export function crumbs(matches: ReadonlyArray<{ id: string; pathname: string }>): Crumb[] {
  const result: Crumb[] = [];
  for (const match of matches) {
    const label = ROUTE_TITLES[match.id];
    const parent = ROUTE_PARENTS[match.id];
    const parentLabel = parent ? ROUTE_TITLES[parent.id] : undefined;
    if (parent && parentLabel && !result.some((crumb) => crumb.id === parent.id)) {
      result.push({ id: parent.id, label: parentLabel, to: parent.to });
    }
    if (label) {
      result.push({ id: match.id, label, to: match.pathname });
    }
  }
  return result.slice(-4);
}
