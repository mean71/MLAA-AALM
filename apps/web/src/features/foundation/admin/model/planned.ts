import { TOUR } from '../../../../shared/config/tour.generated';

/** 설계한 화면 묶음 — 이름과, 아직 열리지 않은 화면의 이름 */
export interface PlannedGroup {
  name: string;
  titles: readonly string[];
}

/** 서비스 관리 묶음의 이름 앞머리 — 설계한 화면 묶음 이름의 규칙(「서비스 관리 — 묶음」) */
const OPS_PREFIX = '서비스 관리 — ';

/**
 * 서비스 관리에서 아직 열리지 않은 화면 — 기능 설명 · 시연 안내와 같은 생성 자료에서 서비스 관리 묶음만 고른다.
 * 다 열린 묶음은 빼고, 묶음 이름의 앞머리는 뗀다.
 */
export function plannedOpsScreens(
  groups: readonly PlannedGroup[] = TOUR.planned.groups,
): PlannedGroup[] {
  return groups
    .filter((group) => group.name.startsWith(OPS_PREFIX) && group.titles.length > 0)
    .map((group) => ({ name: group.name.slice(OPS_PREFIX.length), titles: group.titles }));
}
