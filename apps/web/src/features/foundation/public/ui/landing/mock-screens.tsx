import type { ReactNode } from 'react';
import { cn } from '../../../../../shared/lib/cn';
import { StatusBadge } from '../../../../../shared/ui/base/status-badge';
import { Icon } from '../../../../../shared/ui/icon/icon';
import type { ShotKey } from '../../model/landing';

// 제품 모형 — 지금 열리는 화면의 실제 모양(메뉴 · 탭 · 칸 · 단추 이름)을 줄여 그린다. 그림이라 읽어 주지 않는다(aria-hidden).
// 자료는 예시이고 내부 번호를 쓰지 않는다. 아직 없는 기능(에이전트)은 그림 안에서도 「준비 중」으로 보인다.

/** 모형 안의 단추 — 진짜 단추와 같은 모양, 누를 수 없음 */
function MockButton({ children, primary = false }: { children: ReactNode; primary?: boolean }) {
  return (
    <span
      className={cn(
        'inline-flex h-7 items-center rounded-md border px-2.5 text-sm font-semibold whitespace-nowrap',
        primary
          ? 'border-brand-primary bg-brand-primary text-brand-on-primary'
          : 'border-surface-border-strong bg-surface-raised text-text-strong',
      )}
    >
      {children}
    </span>
  );
}

/** 모형 안의 밑줄 탭 */
function MockTabs({ items, active }: { items: readonly string[]; active: number }) {
  return (
    <div className="flex gap-1 overflow-hidden border-b border-surface-border text-sm whitespace-nowrap">
      {items.map((item, index) => (
        <span
          key={item}
          className={
            index === active
              ? 'border-b-2 border-brand-primary px-2 py-1.5 font-semibold text-text-strong'
              : 'px-2 py-1.5 text-text-muted'
          }
        >
          {item}
        </span>
      ))}
    </div>
  );
}

/** 모형 안의 표 */
function MockTable({
  head,
  rows,
  highlight,
}: {
  head: readonly string[];
  rows: readonly (readonly ReactNode[])[];
  highlight?: number;
}) {
  return (
    <div className="overflow-hidden rounded-card border border-surface-border">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr>
            {head.map((cell) => (
              <th
                key={cell}
                className="border-b border-table-border bg-table-header-bg px-2.5 py-1.5 text-left text-xs font-bold whitespace-nowrap text-text-muted"
              >
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr
              key={index}
              className={index === highlight ? 'bg-state-selected' : 'bg-surface-raised'}
            >
              {row.map((cell, i) => (
                <td
                  key={i}
                  className="border-b border-surface-divider px-2.5 py-1.5 align-top text-text-default"
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** 브라우저 테두리 + 주소 줄 */
export function MockWindow({
  address,
  children,
  className,
}: {
  address: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'lp-window overflow-hidden rounded-panel border border-surface-border bg-surface-bg text-left',
        className,
      )}
    >
      <div className="flex items-center gap-3 border-b border-surface-border bg-frame-raised px-4 py-2.5">
        <span className="flex gap-1.5">
          <i className="size-2.5 rounded-full bg-surface-border-strong" />
          <i className="size-2.5 rounded-full bg-surface-border-strong" />
          <i className="size-2.5 rounded-full bg-surface-border-strong" />
        </span>
        <span className="mx-auto max-w-md flex-1 truncate rounded-full bg-surface-sunken px-3 py-1 text-center font-mono text-xs text-text-subtle">
          {address}
        </span>
      </div>
      {children}
    </div>
  );
}

/** 앱 상단 바 — 조직 표지 · 지금 위치 · 찾기 · 프로필 */
function MockTopBar({ trail }: { trail: readonly string[] }) {
  return (
    <div className="flex items-center gap-3 border-b border-surface-border bg-frame-bg px-4 py-2 text-sm">
      <span className="grid size-6 place-items-center rounded-md bg-brand-primary text-xs font-bold text-brand-on-primary">
        하
      </span>
      <b className="hidden text-text-strong tablet:inline">하람 공방</b>
      <span className="flex min-w-0 items-center gap-1 truncate text-text-muted">
        {trail.map((step, index) => (
          <span key={step} className="flex items-center gap-1">
            {index > 0 ? <Icon name="chevronRight" size="sm" /> : null}
            <span className={index === trail.length - 1 ? 'font-bold text-text-strong' : ''}>
              {step}
            </span>
          </span>
        ))}
      </span>
      <span className="ml-auto hidden items-center gap-1 rounded-md border border-surface-border px-2 py-1 text-text-subtle tablet:flex">
        <Icon name="search" size="sm" />
        찾기
      </span>
      <span className="grid size-6 place-items-center rounded-full bg-tone-info-bg text-xs font-bold text-tone-info-fg">
        정
      </span>
    </div>
  );
}

/** 프로젝트 왼쪽 메뉴 — 실제 메뉴 이름 */
function MockSideMenu({ active }: { active: string }) {
  const groups: [string, string[]][] = [
    ['기획 · 요구', ['요구사항']],
    ['변경 관리', ['이력 · 감사', '변경 요청']],
  ];
  return (
    <div className="hidden w-40 shrink-0 flex-col gap-3 border-r border-surface-border bg-frame-bg p-3 text-sm desktop:flex">
      <span className="flex items-center gap-2 font-semibold text-text-default">
        <Icon name="dashboard" size="sm" />
        프로젝트
      </span>
      {groups.map(([group, items]) => (
        <div key={group} className="flex flex-col gap-1">
          <span className="text-xs font-bold text-text-subtle">{group}</span>
          {items.map((item) => (
            <span
              key={item}
              className={cn(
                'rounded-row px-2 py-1',
                item === active
                  ? 'bg-state-selected font-semibold text-text-strong'
                  : 'text-text-muted',
              )}
            >
              {item}
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}

/** 접힌 에이전트 칸 — 아직 없는 기능 */
function MockAgentRail() {
  return (
    <div className="hidden w-32 shrink-0 flex-col gap-2 border-l border-surface-border bg-frame-bg p-3 text-sm desktop:flex">
      <span className="flex items-center gap-1.5 font-semibold text-tone-agent-fg">
        <Icon name="agent" size="sm" />
        에이전트
      </span>
      <StatusBadge tone="neutral">준비 중</StatusBadge>
      <span className="text-xs leading-body text-text-subtle">
        쓰던 에이전트를 연결하면 여기서 진행을 봅니다
      </span>
    </div>
  );
}

const CRITERIA = [
  '초대 링크가 없는 사람에게는 가입 양식을 보이지 않는다',
  '초대 링크는 한 번 쓰면 다시 쓸 수 없다',
  '만료된 초대 링크로 오면 까닭과 문의 길을 보인다',
];

/** 첫 화면의 제품 창 — 요구 상세 + 결재할 일 + 접힌 에이전트 칸 */
export function HeroWindow() {
  return (
    <MockWindow address="mlaa · 회원 서비스 · 요구사항" className="lp-window-fade">
      <MockTopBar trail={['회원 서비스', '요구사항', '초대받은 사람만 가입한다']} />
      <div className="flex min-h-80">
        <MockSideMenu active="요구사항" />
        <div className="flex min-w-0 flex-1 flex-col gap-3 bg-surface-bg p-4 tablet:p-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-sm text-text-subtle">REQ-0012</span>
            <b className="text-lg text-text-strong tablet:text-xl">초대받은 사람만 가입한다</b>
            <span className="ml-auto">
              <MockButton>편집</MockButton>
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm text-text-muted">
            <StatusBadge tone="success">승인됨</StatusBadge>
            <span>버전 3</span>
            <span className="text-text-subtle">·</span>
            <span>승인본 버전 2</span>
            <StatusBadge tone="warning">재확인 1</StatusBadge>
          </div>
          <MockTabs
            items={['본문', '수용 기준 3', '추적 링크', '상위 · 하위 요구', '이력']}
            active={1}
          />
          <ul className="flex flex-col gap-1.5 text-sm">
            {CRITERIA.map((line) => (
              <li
                key={line}
                className="flex items-start gap-2 rounded-row border border-surface-divider bg-surface-raised px-2.5 py-2 text-text-default"
              >
                <span className="mt-0.5 text-tone-success-fg">
                  <Icon name="check" size="sm" />
                </span>
                {line}
              </li>
            ))}
          </ul>
        </div>
        <div className="hidden w-56 shrink-0 flex-col gap-3 border-l border-surface-border bg-surface-bg p-4 text-sm tablet:flex">
          <b className="text-text-strong">결재할 일 1</b>
          <div className="flex flex-col gap-2 rounded-card border border-surface-border bg-surface-raised p-3">
            <span className="text-xs text-text-subtle">요구 · 버전 3</span>
            <b className="text-text-strong">초대받은 사람만 가입한다</b>
            <span className="text-xs text-text-muted">결재 요청 · 정하람</span>
            <span className="flex gap-1.5">
              <MockButton primary>승인</MockButton>
              <MockButton>반려</MockButton>
            </span>
          </div>
        </div>
        <MockAgentRail />
      </div>
    </MockWindow>
  );
}

/** 둘러보기 한 장 — 실제 화면의 머리 · 칸 이름 · 단추 이름 */
export function ShotScreen({ shot }: { shot: ShotKey }) {
  const address: Record<ShotKey, string> = {
    records: 'mlaa · 회원 서비스 · 요구사항',
    approval: 'mlaa · 회원 서비스 · 변경 요청',
    trace: 'mlaa · 회원 서비스 · 요구사항 · 이력',
    document: 'mlaa · 회원 서비스 · 요구사항 정의서',
    audit: 'mlaa · 회원 서비스 · 이력 · 감사',
  };
  return (
    <MockWindow address={address[shot]}>
      <div className="flex min-h-72 flex-col gap-3 bg-surface-bg p-4 text-sm">
        {shot === 'records' ? <RecordsShot /> : null}
        {shot === 'approval' ? <ApprovalShot /> : null}
        {shot === 'trace' ? <TraceShot /> : null}
        {shot === 'document' ? <DocumentShot /> : null}
        {shot === 'audit' ? <AuditShot /> : null}
      </div>
    </MockWindow>
  );
}

/** 모형 안의 요구 번호 — 줄바꿈하지 않음 */
function No({ children }: { children: ReactNode }) {
  return <span className="font-mono whitespace-nowrap">{children}</span>;
}

function ShotHead({ title, actions }: { title: string; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <b className="text-lg text-text-strong">{title}</b>
      {actions ? <span className="ml-auto flex gap-1.5">{actions}</span> : null}
    </div>
  );
}

function RecordsShot() {
  return (
    <>
      <ShotHead
        title="요구사항"
        actions={
          <>
            <MockButton>문서로 보기</MockButton>
            <MockButton primary>요구 만들기</MockButton>
          </>
        }
      />
      <MockTable
        head={['번호', '이름', '상태', '버전']}
        highlight={1}
        rows={[
          [
            <No key="n">REQ-0011</No>,
            '이메일로 가입을 확인한다',
            <StatusBadge key="s" tone="success">
              승인됨
            </StatusBadge>,
            '2',
          ],
          [
            <No key="n">REQ-0012</No>,
            '초대받은 사람만 가입한다',
            <StatusBadge key="s" tone="info">
              검토 중
            </StatusBadge>,
            '3',
          ],
          [
            <No key="n">REQ-0013</No>,
            '탈퇴하면 30일 뒤 지운다',
            <StatusBadge key="s" tone="neutral">
              초안
            </StatusBadge>,
            '1',
          ],
        ]}
      />
      <div className="grid grid-cols-1 gap-2 tablet:grid-cols-2">
        <div className="rounded-card border border-surface-border bg-surface-raised p-3">
          <span className="text-xs text-text-subtle">버전 2 · 승인본</span>
          <p className="mt-1 text-text-default">초대 링크가 있는 사람만 가입한다</p>
        </div>
        <div className="rounded-card border border-brand-primary bg-surface-raised p-3">
          <span className="text-xs text-text-subtle">버전 3 · 지금 값</span>
          <p className="mt-1 text-text-default">
            초대 링크가 있는 사람만 가입하고,{' '}
            <mark className="rounded-sm bg-state-match px-0.5 text-text-strong">
              링크는 한 번만 쓴다
            </mark>
          </p>
        </div>
      </div>
    </>
  );
}

function ApprovalShot() {
  return (
    <>
      <ShotHead title="변경 요청" actions={<MockButton>반려</MockButton>} />
      <span className="text-xs text-text-muted">
        바꾸려는 이유 · 초대 링크를 다시 쓰는 일이 있었다
      </span>
      <MockTabs items={['나란히', '한 줄로']} active={0} />
      <MockTable
        head={['칸', '이전 값', '새 값']}
        rows={[
          ['본문', '초대 링크가 있는 사람만 가입한다', '… 링크는 한 번만 쓴다'],
          ['수용 기준', '2줄', '3줄 — 한 줄 더함'],
        ]}
      />
      <div className="flex flex-wrap items-center gap-3 rounded-card border border-surface-border bg-surface-raised p-3">
        <Icon name="key" size="sm" />
        <span className="text-text-default">
          패스키로 본인임을 다시 확인한 뒤 새 버전을 만듭니다
        </span>
        <span className="ml-auto">
          <MockButton primary>패스키로 승인</MockButton>
        </span>
      </div>
    </>
  );
}

function TraceShot() {
  return (
    <>
      <ShotHead title="초대받은 사람만 가입한다" />
      <MockTabs items={['본문', '수용 기준', '추적 링크', '상위 · 하위 요구', '이력']} active={4} />
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-card border border-brand-primary bg-surface-raised px-3 py-2">
          <span className="block text-xs text-text-subtle">상위 요구 · 버전 2 → 3</span>
          <b className="text-text-strong">초대받은 사람만 가입한다</b>
        </span>
        <span className="text-text-subtle">
          <Icon name="arrowRight" size="sm" />
        </span>
        <span className="rounded-card border border-tone-warning-border bg-tone-warning-bg px-3 py-2">
          <span className="block text-xs text-tone-warning-fg">하위 요구 · 재확인</span>
          <b className="text-text-strong">초대 링크를 메일로 보낸다</b>
        </span>
      </div>
      <MockTable
        head={['영향받은 기록', '기대던 버전', '원인 기록', '바뀐 버전', '']}
        rows={[
          [
            '초대 링크를 메일로 보낸다',
            '2',
            '초대받은 사람만 가입한다',
            '3',
            <StatusBadge key="s" tone="warning">
              열림
            </StatusBadge>,
          ],
        ]}
      />
    </>
  );
}

function DocumentShot() {
  return (
    <>
      <ShotHead
        title="요구사항 정의서"
        actions={<StatusBadge tone="info">검토본 — 확정 아님</StatusBadge>}
      />
      <div className="mx-auto flex w-full max-w-lg flex-col gap-3 rounded-sm border border-surface-border bg-surface-raised p-4 shadow-sm">
        <div className="grid grid-cols-3 border border-surface-border text-xs">
          {['시스템명', '단계명', '작성일자'].map((cell) => (
            <span
              key={cell}
              className="border-r border-surface-border bg-table-header-bg px-2 py-1 font-bold text-text-muted last:border-r-0"
            >
              {cell}
            </span>
          ))}
          {['회원 서비스', '요구 정의', '2026. 12. 1.'].map((cell) => (
            <span
              key={cell}
              className="border-t border-r border-surface-border px-2 py-1 text-text-default last:border-r-0"
            >
              {cell}
            </span>
          ))}
        </div>
        <b className="text-text-strong">1. 기능 요구 — 회원 관리</b>
        <MockTable
          head={['번호', '요구', '원천 버전']}
          rows={[
            [<No key="n">REQ-0011</No>, '이메일로 가입을 확인한다', '버전 2'],
            [<No key="n">REQ-0012</No>, '초대받은 사람만 가입한다', '버전 2'],
          ]}
        />
        <div className="grid grid-cols-2 gap-2 text-xs text-text-muted">
          <span className="rounded-sm border border-surface-border px-2 py-3">검토</span>
          <span className="rounded-sm border border-surface-border px-2 py-3">승인</span>
        </div>
      </div>
    </>
  );
}

function AuditShot() {
  return (
    <>
      <ShotHead title="이력 · 감사" />
      <MockTabs items={['줄', '표']} active={1} />
      <MockTable
        head={['언제', '누가', '무엇을', '판정 결과']}
        rows={[
          [
            '오늘 10:42',
            '정하람',
            '요구 승인 · 버전 2',
            <StatusBadge key="s" tone="success">
              허용
            </StatusBadge>,
          ],
          [
            '오늘 10:15',
            '김도윤',
            '변경 요청 올림',
            <StatusBadge key="s" tone="success">
              허용
            </StatusBadge>,
          ],
          [
            '어제 17:03',
            '김도윤',
            '요구 승인 시도',
            <StatusBadge key="s" tone="danger">
              거부
            </StatusBadge>,
          ],
          [
            '어제 16:40',
            '정하람',
            '역할 주기 · 승인자',
            <StatusBadge key="s" tone="success">
              허용
            </StatusBadge>,
          ],
        ]}
      />
    </>
  );
}
