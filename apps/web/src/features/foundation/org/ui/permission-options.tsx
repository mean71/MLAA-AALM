import { t } from '../../../../shared/i18n/t';
import { Button } from '../../../../shared/ui/base/button';
import { Checkbox } from '../../../../shared/ui/base/field';
import { SelectField } from '../../../../shared/ui/base/select-field';
import {
  coveredBy,
  type GrantChoices,
  type ProjectPick,
  type ProjectPickError,
} from '../model/accounts';

/** 설계 항목 ID — 화면마다(사용자 발급 · 사용자 상세 › 역할) */
export interface PermissionOptionIds {
  base: string;
  org: string;
  project: string;
}

/**
 * 역할 여러 개 켜기 — 역할 하나를 고르는 대신 계정에 켠다.
 * 바탕(조직 구성원 — 늘 붙음) · 조직 전체 역할 · 프로젝트마다(프로젝트 → 프로젝트 역할 여럿).
 * 한 역할이 다른 역할의 일을 모두 덮으면 덮인 역할은 「들어 있음」으로 켜진 채 꺼 둔다.
 * 승인자는 같은 패스키를 다시 확인하는 길로만 주므로 꺼 둔 칸과 까닭으로만 보인다.
 */
export function PermissionOptions({
  choices,
  projects,
  orgOn,
  onOrgChange,
  rows,
  onRowsChange,
  rowErrors,
  held = new Set(),
  baseFixed = true,
  multiProject = true,
  approveBlocked,
  disabled = false,
  ids,
}: {
  choices: GrantChoices;
  projects: ReadonlyArray<{ id: string; name: string }>;
  orgOn: ReadonlySet<string>;
  onOrgChange: (next: Set<string>) => void;
  rows: ProjectPick[];
  onRowsChange: (next: ProjectPick[]) => void;
  rowErrors: Record<string, ProjectPickError>;
  /** 이미 받은 조직 범위 역할(역할 탭) — 켜진 채 꺼 두고 「받음」 */
  held?: ReadonlySet<string>;
  /** 바탕을 늘 붙이는가(발급) — 아니면 받지 않았을 때 켤 수 있다(역할 탭) */
  baseFixed?: boolean;
  /** 프로젝트 줄을 여럿 둘 수 있는가(발급) — 아니면 한 줄(역할 탭) */
  multiProject?: boolean;
  /** 승인자를 켤 수 없는 까닭 — 있으면 승인자 칸을 꺼 두고 까닭을 보인다. 없으면 켤 수 있다(켜면 그 역할만 따로 패스키 확인) */
  approveBlocked: string | null;
  disabled?: boolean;
  ids: PermissionOptionIds;
}) {
  const on = choices.org.filter((choice) => orgOn.has(choice.id) || held.has(choice.id));
  const toggle = (id: string, checked: boolean) => {
    const next = new Set(orgOn);
    if (checked) {
      next.add(id);
    } else {
      next.delete(id);
    }
    onOrgChange(next);
  };
  const setRow = (key: string, patch: Partial<ProjectPick>) =>
    onRowsChange(rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  const base = choices.base;

  return (
    <div className="flex flex-col gap-4">
      {base ? (
        <div data-design-id={ids.base}>
          <Checkbox
            label={base.name}
            hint={
              held.has(base.id)
                ? t('org.perm.held')
                : baseFixed
                  ? t('org.perm.base.hint')
                  : t('org.perm.base.missing')
            }
            checked={baseFixed || held.has(base.id) || orgOn.has(base.id)}
            disabled={disabled || baseFixed || held.has(base.id)}
            onChange={(event) => toggle(base.id, event.target.checked)}
          />
        </div>
      ) : null}
      <fieldset data-design-id={ids.org} className="flex flex-col gap-2">
        <legend className="mb-1 text-md font-semibold text-text-strong">
          {t('org.perm.org.title')}
        </legend>
        {choices.org.length === 0 ? (
          <p className="text-md text-text-muted">{t('org.perm.org.none')}</p>
        ) : null}
        {choices.org.map((choice) => {
          const owned = held.has(choice.id);
          const cover = owned ? undefined : coveredBy(choice, on);
          return (
            <Checkbox
              key={choice.id}
              label={choice.name}
              hint={
                owned
                  ? t('org.perm.held')
                  : cover
                    ? t('org.perm.covered', { name: cover.name })
                    : undefined
              }
              checked={owned || cover !== undefined || orgOn.has(choice.id)}
              disabled={disabled || owned || cover !== undefined}
              onChange={(event) => toggle(choice.id, event.target.checked)}
            />
          );
        })}
      </fieldset>
      <fieldset data-design-id={ids.project} className="flex flex-col gap-2">
        <legend className="mb-1 text-md font-semibold text-text-strong">
          {t('org.perm.project.title')}
        </legend>
        {rows.length === 0 ? (
          <p className="text-md text-text-muted">{t('org.perm.project.none')}</p>
        ) : null}
        {rows.map((row, index) => {
          const error = rowErrors[row.key];
          return (
            <div
              key={row.key}
              role="group"
              aria-label={t('org.perm.project.row', { n: index + 1 })}
              className="grid items-start gap-3 rounded-md border border-surface-border p-3 tablet:grid-cols-[1fr_1fr_auto]"
            >
              <SelectField
                label={t('org.perm.project.pick')}
                disabled={disabled}
                value={row.projectId}
                error={
                  error === 'project'
                    ? t('org.issue.scope.required')
                    : error === 'duplicate'
                      ? t('org.perm.project.duplicate')
                      : undefined
                }
                onChange={(event) => setRow(row.key, { projectId: event.target.value })}
              >
                <option value="">{t('org.issue.scope.pick')}</option>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </SelectField>
              <fieldset className="flex flex-col gap-1">
                <legend className="mb-1 text-md font-semibold text-text-strong">
                  {t('org.perm.project.role')}
                </legend>
                {choices.project.map((option) => (
                  <Checkbox
                    key={option.id}
                    label={option.name}
                    checked={row.roleIds.includes(option.id)}
                    disabled={disabled}
                    onChange={(event) =>
                      setRow(row.key, {
                        roleIds: event.target.checked
                          ? [...row.roleIds, option.id]
                          : row.roleIds.filter((id) => id !== option.id),
                      })
                    }
                  />
                ))}
                {choices.approver ? (
                  <Checkbox
                    label={choices.approver.name}
                    hint={approveBlocked ?? t('org.perm.approver.hint')}
                    checked={approveBlocked === null && row.roleIds.includes(choices.approver.id)}
                    disabled={disabled || approveBlocked !== null}
                    onChange={(event) => {
                      const id = choices.approver?.id ?? '';
                      setRow(row.key, {
                        roleIds: event.target.checked
                          ? [...row.roleIds, id]
                          : row.roleIds.filter((item) => item !== id),
                      });
                    }}
                  />
                ) : null}
                {error === 'empty' ? (
                  <p role="alert" className="text-md text-tone-danger-fg">
                    {t('org.perm.project.empty')}
                  </p>
                ) : null}
              </fieldset>
              <div className="flex flex-col gap-2 tablet:pt-7">
                {multiProject ? (
                  <Button
                    variant="text"
                    disabled={disabled}
                    aria-label={t('org.perm.project.remove.of', { n: index + 1 })}
                    onClick={() => onRowsChange(rows.filter((item) => item.key !== row.key))}
                  >
                    {t('org.perm.project.remove')}
                  </Button>
                ) : null}
              </div>
            </div>
          );
        })}
        {multiProject ? (
          <div>
            <Button
              disabled={disabled}
              onClick={() =>
                onRowsChange([...rows, { key: crypto.randomUUID(), projectId: '', roleIds: [] }])
              }
            >
              {t('org.perm.project.add')}
            </Button>
          </div>
        ) : null}
      </fieldset>
    </div>
  );
}
