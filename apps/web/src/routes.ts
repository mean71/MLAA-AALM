// 자동 생성 — design/front.json · 현재 API 계약 → scripts/gen-front.mjs. 손으로 고치지 않음.
import { type RouteConfig, index, layout, route } from '@react-router/dev/routes';
export default [
  layout('app/layouts/public-layout.tsx', [
    route('terms', 'pages/foundation/public/pg-pub-02.route.tsx', { id: 'PG-PUB-02' }),
    route('privacy', 'pages/foundation/public/pg-pub-03.route.tsx', { id: 'PG-PUB-03' }),
    route('about', 'pages/foundation/public/pg-pub-05.route.tsx', { id: 'PG-PUB-05' }),
    route('about/tour', 'pages/foundation/public/pg-pub-06.route.tsx', { id: 'PG-PUB-06' }),
  ]),
  layout('app/layouts/window-layout.tsx', [
    route('agent-consent', 'pages/foundation/agent/pg-ext-01.route.tsx', { id: 'PG-EXT-01' }),
  ]),
  layout('app/layouts/auth-layout.tsx', [
    route('login', 'pages/foundation/auth/pg-auth-01.route.tsx', { id: 'PG-AUTH-01' }),
    route('signup', 'pages/foundation/auth/pg-auth-02.route.tsx', { id: 'PG-AUTH-02' }),
    route('activate', 'pages/foundation/auth/pg-auth-03.route.tsx', { id: 'PG-AUTH-03' }),
  ]),
  layout('app/layouts/app-shell.tsx', [
    route('ops', 'pages/foundation/admin/pg-adm-00.route.tsx', { id: 'PG-ADM-00' }),
    route('ops/invitations', 'pages/foundation/admin/pg-adm-01.route.tsx', { id: 'PG-ADM-01' }),
    route('ops/reports', 'pages/foundation/admin/pg-adm-11.route.tsx', { id: 'PG-ADM-11' }),
    route('org/users', 'pages/foundation/org/pg-org-01.route.tsx', { id: 'PG-ORG-01' }),
    route('org/users/:accountId', 'pages/foundation/org/pg-org-02.route.tsx', { id: 'PG-ORG-02' }),
    route('org/audit', 'pages/foundation/org/pg-org-07.route.tsx', { id: 'PG-ORG-07' }),
    route('me', 'pages/foundation/me/pg-me-01.route.tsx', { id: 'PG-ME-01' }),
    index('pages/overview/pg-home-01.route.tsx', { id: 'PG-HOME-01' }),
  ]),
  layout('app/layouts/project-shell.tsx', [
    route('projects/:projectId', 'app/layouts/project-scope.tsx', { id: 'PG-COM-10--scope' }, [
      route('changes', 'pages/change/pg-chg-01.route.tsx', { id: 'PG-CHG-01' }),
      route('changes/:changeRequestId', 'pages/change/pg-chg-02.route.tsx', { id: 'PG-CHG-02' }),
      route('rechecks', 'pages/change/pg-chg-04.route.tsx', { id: 'PG-CHG-04' }),
      route('documents/requirements', 'pages/documents/pg-req-12.route.tsx', { id: 'PG-REQ-12' }),
      route('traceability/document', 'pages/documents/pg-trc-02.route.tsx', { id: 'PG-TRC-02' }),
      route('history', 'pages/history/pg-prj-02.route.tsx', { id: 'PG-PRJ-02' }),
      route('settings', 'pages/settings/pg-set-01.route.tsx', { id: 'PG-SET-01' }),
      index('pages/overview/pg-prj-01.route.tsx', { id: 'PG-PRJ-01' }),
      route('requirements', 'pages/requirements/pg-req-01.route.tsx', { id: 'PG-REQ-01' }),
      route('requirements/:requirementId', 'pages/requirements/pg-req-03.route.tsx', {
        id: 'PG-REQ-03',
      }),
      route('work', 'pages/schedule/pg-sch-01.route.tsx', { id: 'PG-SCH-01' }),
      route('documents/wbs', 'pages/schedule/pg-sch-02.route.tsx', { id: 'PG-SCH-02' }),
      route('work/:workItemId', 'pages/schedule/pg-sch-04.route.tsx', { id: 'PG-SCH-04' }),
      route('documents/decisions', 'pages/documents/pg-dec-02.route.tsx', { id: 'PG-DEC-02' }),
      route('decisions', 'pages/decisions/pg-dec-01.route.tsx', { id: 'PG-DEC-01' }),
      route('decisions/new', 'pages/decisions/pg-dec-04.route.tsx', { id: 'PG-DEC-04' }),
      route('decision-requests', 'pages/decisions/pg-dec-10.route.tsx', { id: 'PG-DEC-10' }),
      route('decision-requests/batch-answer', 'pages/decisions/pg-dec-11.route.tsx', {
        id: 'PG-DEC-11',
      }),
      route('decisions/:decisionId', 'pages/decisions/pg-dec-03.route.tsx', { id: 'PG-DEC-03' }),
      route('architecture', 'pages/architecture/pg-dsn-01.route.tsx', { id: 'PG-DSN-01' }),
      route('architecture/views/:viewId', 'pages/architecture/pg-dsn-02.route.tsx', {
        id: 'PG-DSN-02',
      }),
      route('architecture/drivers', 'pages/architecture/pg-req-08.route.tsx', { id: 'PG-REQ-08' }),
      route('architecture/structure', 'pages/architecture/pg-dsn-03.route.tsx', {
        id: 'PG-DSN-03',
      }),
      route('architecture/stack', 'pages/architecture/pg-dsn-05.route.tsx', { id: 'PG-DSN-05' }),
      route('design/screens', 'pages/design/pg-dsn-11.route.tsx', { id: 'PG-DSN-11' }),
      route('design/screens/:screenId', 'pages/design/pg-dsn-12.route.tsx', { id: 'PG-DSN-12' }),
      route('design/data', 'pages/design/pg-dsn-27.route.tsx', { id: 'PG-DSN-27' }),
      route('design/data/tables/:tableId', 'pages/design/pg-dsn-22.route.tsx', { id: 'PG-DSN-22' }),
      route('design/detailed', 'pages/design/pg-dsn-40.route.tsx', { id: 'PG-DSN-40' }),
      route('design/authz-matrix', 'pages/design/pg-dsn-41.route.tsx', { id: 'PG-DSN-41' }),
      route('design/interfaces', 'pages/design/pg-dsn-30.route.tsx', { id: 'PG-DSN-30' }),
      route('architecture/threat-model', 'pages/architecture/pg-dsn-06.route.tsx', {
        id: 'PG-DSN-06',
      }),
    ]),
  ]),
  layout('app/layouts/lost-layout.tsx', [
    route('*', 'pages/shared/pg-com-20.route.tsx', { id: 'PG-COM-20' }),
  ]),
  ...(process.env.MLAA_DEV_TOOLS === '1'
    ? [route('dev/mail', 'app/dev-tools/sent-mail.route.tsx', { id: 'DEV-MAIL' })]
    : []),
] satisfies RouteConfig;
