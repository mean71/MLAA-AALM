import type { ReactNode } from 'react';
import { Link } from 'react-router';

import type { ModuleSpec } from '../../../shared/api/generated/types.gen';
import { DataTable } from '../../../shared/ui/data-grid/data-table';
import { TraceLinksPanel } from '../../trace';
import { orUnset } from '../model/detailed';
import { fileSummary, moreText } from '../model/module-spec';

type Api = ModuleSpec['apis'][number];
type ErrorLine = ModuleSpec['errors'][number];
type TableLine = ModuleSpec['tables'][number];
type Program = ModuleSpec['programs'][number];
type Public = ModuleSpec['public_elements'][number];
type Ref = ModuleSpec['prior_modules'][number];
type Order = Ref & { direction: string };

const LINK = 'text-text-link underline-offset-2 hover:underline';

/** 절 제목 — 카드 한 장에 절을 차례대로 */
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="mt-4">
      <h4 data-design-id="PG-DSN-40-D5:f-sec" className="mb-1 font-bold text-text-strong">
        {title}
      </h4>
      {children}
    </section>
  );
}

/** 읽기 칸 — 이름과 값 */
function Row({ label, value, designId }: { label: string; value: string; designId?: string }) {
  return (
    <div
      data-design-id={designId}
      className="flex flex-col gap-0.5 border-b border-surface-divider py-1.5 tablet:flex-row tablet:gap-3"
    >
      <dt className="w-28 shrink-0 text-text-muted">{label}</dt>
      <dd className="break-all text-text-default">{value}</dd>
    </div>
  );
}

/** 50줄에서 끊긴 목록의 끝 글 */
function More({ total, shown, owner }: { total: number; shown: number; owner: string }) {
  const line = moreText(total, shown, owner);
  return line ? <p className="mt-1 text-md text-text-muted">{line}</p> : null;
}

/**
 * 모듈 명세의 절 — 모듈 요소와 그것을 가리키는 기록에서 계산한 것. 계산 표의 줄은 그 값의 주인 화면으로 가고 여기서는 고치지 않는다.
 * 책임 · 명세 글만 이 카드의 편집이 고친다.
 */
export function ModuleSpecSections({
  projectId,
  spec,
  onOpenModule,
}: {
  projectId: string;
  spec: ModuleSpec;
  /** 앞선 · 뒤따르는 모듈을 누르면 그 모듈의 카드를 연다 */
  onOpenModule: (id: string) => void;
}) {
  const base = '/projects/' + encodeURIComponent(projectId);
  const interfaces = base + '/design/interfaces';
  const programs = '?tab=programs';
  const order: Order[] = [
    ...spec.prior_modules.map((m) => ({ ...m, direction: '앞선 모듈' })),
    ...spec.next_modules.map((m) => ({ ...m, direction: '뒤따르는 모듈' })),
  ];
  return (
    <div>
      <Section title="책임">
        <p
          className={
            'break-keep whitespace-pre-line ' +
            (spec.responsibility?.trim() ? 'text-text-default' : 'text-text-subtle')
          }
        >
          {orUnset(spec.responsibility)}
        </p>
      </Section>

      <Section title="명세 글">
        {/* 설정 · 관측 · 성능 예산 · 미룬 요구는 표를 따로 두지 않고 이 글 한 칸에 적는다 */}
        <div data-design-id="PG-DSN-40-D5:t-cfg">
          <div data-design-id="PG-DSN-40-D5:t-obs">
            <div data-design-id="PG-DSN-40-D5:t-perf">
              <p
                data-design-id="PG-DSN-40-D5:t-dfr"
                className={
                  'break-keep whitespace-pre-line ' +
                  (spec.spec?.trim() ? 'text-text-default' : 'text-text-subtle')
                }
              >
                {orUnset(spec.spec)}
              </p>
            </div>
          </div>
        </div>
      </Section>

      <Section title="모듈">
        <dl>
          <Row
            label="패키지 폴더"
            value={orUnset(spec.folder)}
            designId="PG-DSN-40-D5:d-pkg"
          />
          <Row label="묶음" value={spec.group ?? '해당 없음'} designId="PG-DSN-40-D5:d-grp" />
          <Row label="속한 앱" value={spec.container ?? '해당 없음'} />
        </dl>
      </Section>

      <Section title="디자인 패턴">
        <div data-design-id="PG-DSN-40-D5:t-pat">
          {spec.frame ? (
            <>
              <dl>
                <Row label="앱의 틀" value={spec.frame} />
                <Row
                  label="틀 버전"
                  value={spec.frame_version !== undefined ? String(spec.frame_version) : '미정'}
                />
                <Row label="배치 방식" value={orUnset(spec.layout)} />
              </dl>
              <div className="mt-2">
                <DataTable<ModuleSpec['layers'][number]>
                  label="틀의 계층"
                  columns={[
                    { key: 'name', header: '계층', cell: (l) => l.name },
                    {
                      key: 'folder',
                      header: '폴더 이름',
                      cell: (l) => <span className="font-mono text-sm">{orUnset(l.folder)}</span>,
                    },
                  ]}
                  rows={spec.layers}
                  rowKey={(l) => l.id}
                  emptyText="틀에 적힌 계층이 없습니다"
                />
              </div>
            </>
          ) : (
            <p className="text-text-muted">해당 없음</p>
          )}
        </div>
      </Section>

      <Section title="공개 면">
        <div data-design-id="PG-DSN-40-D5:t-api">
          <DataTable<Public>
            label="공개 면"
            stack
            columns={[
              {
                key: 'no',
                header: '번호',
                className: 'whitespace-nowrap',
                cell: (p) => <span className="font-mono text-sm">{p.no}</span>,
              },
              {
                key: 'name',
                header: '이름',
                cell: (p) => (
                  <Link className={LINK} to={base + '/architecture/structure'}>
                    {p.name}
                  </Link>
                ),
              },
              { key: 'kind', header: '종류', cell: (p) => p.element_kind },
              {
                key: 'folder',
                header: '폴더 이름',
                cell: (p) => <span className="font-mono text-sm">{orUnset(p.folder)}</span>,
              },
            ]}
            rows={spec.public_elements}
            rowKey={(p) => p.id}
            emptyText="공개 면 없음"
          />
        </div>
      </Section>

      <Section title="HTTP">
        <div data-design-id="PG-DSN-40-D5:t-http">
          <DataTable<Api>
            label="HTTP"
            stack
            columns={[
              {
                key: 'no',
                header: '번호',
                className: 'whitespace-nowrap',
                cell: (a) => (
                  <Link
                    className={LINK + ' font-mono text-sm'}
                    to={`${interfaces}?q=${encodeURIComponent(a.path)}&open=${encodeURIComponent(a.id)}`}
                  >
                    {a.no}
                  </Link>
                ),
              },
              { key: 'method', header: '메서드', cell: (a) => a.method },
              {
                key: 'path',
                header: '경로',
                cell: (a) => <span className="font-mono text-sm break-all">{a.path}</span>,
              },
              {
                key: 'perm',
                header: '필요한 권한',
                cell: (a) => (
                  <span data-design-id="PG-DSN-40-D5:t-perm" className="font-mono text-sm">
                    {a.permission ?? '해당 없음'}
                  </span>
                ),
              },
            ]}
            rows={spec.apis}
            rowKey={(a) => a.id}
            emptyText="해당 없음"
          />
          <More total={spec.api_total} shown={spec.apis.length} owner="인터페이스 설계" />
        </div>
      </Section>

      <Section title="오류">
        <div data-design-id="PG-DSN-40-D5:t-err">
          <DataTable<ErrorLine>
            label="오류"
            stack
            columns={[
              {
                key: 'code',
                header: '코드',
                cell: (e) => (
                  <Link className={LINK + ' font-mono text-sm'} to={interfaces + '?tab=errors'}>
                    {e.code}
                  </Link>
                ),
              },
              { key: 'http', header: '응답 상태', cell: (e) => e.http },
              { key: 'message', header: '메시지', cell: (e) => e.message },
            ]}
            rows={spec.errors}
            rowKey={(e) => e.id}
            emptyText="오류 코드 없음"
          />
          <More total={spec.error_total} shown={spec.errors.length} owner="인터페이스 설계" />
        </div>
      </Section>

      <Section title="DB 대응">
        <div data-design-id="PG-DSN-40-D5:t-db">
          <DataTable<TableLine>
            label="DB 대응"
            stack
            columns={[
              {
                key: 'table',
                header: '테이블',
                cell: (t) => (
                  <Link
                    className={LINK}
                    to={base + '/design/data/tables/' + encodeURIComponent(t.table_id)}
                  >
                    {t.table_no} {t.table_name}
                  </Link>
                ),
              },
              {
                key: 'from',
                header: '잇는 기록',
                cell: (t) => {
                  const label = `${t.from_no} ${t.from_name}`;
                  return t.from_kind === '프로그램 설계' ? (
                    <Link className={LINK} to={programs}>
                      {label}
                    </Link>
                  ) : (
                    label
                  );
                },
              },
            ]}
            rows={spec.tables}
            rowKey={(t) => t.table_id + t.from_id}
            emptyText="DB 대응 없음"
          />
          <More total={spec.table_total} shown={spec.tables.length} owner="데이터 설계" />
        </div>
      </Section>

      <Section title="시험">
        <p data-design-id="PG-DSN-40-D5:t-test" className="text-text-muted">
          이 모듈에 이어진 시험이 없습니다
        </p>
      </Section>

      <Section title="앞선 모듈 · 뒤따르는 모듈">
        <div data-design-id="PG-DSN-40-D5:t-ord">
          <div data-design-id="PG-DSN-40-D5:f-pre">
            <DataTable<Order>
              label="앞선 모듈 · 뒤따르는 모듈"
              columns={[
                { key: 'direction', header: '방향', cell: (o) => o.direction },
                {
                  key: 'module',
                  header: '모듈',
                  cell: (o) => (
                    <button
                      type="button"
                      onClick={() => onOpenModule(o.id)}
                      className="text-left font-semibold text-text-link hover:underline"
                    >
                      {o.no} {o.name}
                    </button>
                  ),
                },
              ]}
              rows={order}
              rowKey={(o) => o.direction + o.id}
              emptyText="해당 없음"
            />
          </div>
        </div>
      </Section>

      <Section title="파일">
        <p data-design-id="PG-DSN-40-D5:d-file">
          {fileSummary(spec.program_total, spec.program_kinds)}
        </p>
      </Section>

      <Section title="이 모듈의 프로그램">
        <DataTable<Program>
          label="이 모듈의 프로그램"
          stack
          columns={[
            {
              key: 'no',
              header: '번호',
              className: 'whitespace-nowrap',
              cell: (p) => <span className="font-mono text-sm">{p.no}</span>,
            },
            {
              key: 'name',
              header: '이름',
              cell: (p) => (
                <Link className={LINK} to={programs}>
                  {p.name}
                </Link>
              ),
            },
            { key: 'kind', header: '종류', cell: (p) => p.kind ?? '종류 미정' },
            { key: 'layer', header: '계층', cell: (p) => orUnset(p.layer) },
          ]}
          rows={spec.programs}
          rowKey={(p) => p.id}
          emptyText="프로그램 없음"
        />
        <More total={spec.program_total} shown={spec.programs.length} owner="프로그램 설계" />
        <p className="mt-1 text-md">
          <Link data-design-id="PG-DSN-40-D5:l-pgm" className={LINK} to={programs}>
            프로그램 설계에서 봅니다
          </Link>
        </p>
      </Section>

      <Section title="추적">
        <div data-design-id="PG-DSN-40-D5:t-trc">
          <TraceLinksPanel
            key={spec.id}
            projectId={projectId}
            recordId={spec.id}
            designIds={{ up: 'PG-DSN-40-D5:t-trc', down: 'PG-DSN-40-D5:t-trc' }}
            formIds={{
              kind: 'PG-DSN-40-D5:f-lkind',
              target: 'PG-DSN-40-D5:f-ltarget',
              link: 'PG-DSN-40-D5:b-link',
            }}
          />
        </div>
      </Section>
    </div>
  );
}
