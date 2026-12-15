import { useEffect, useId, useRef, useState } from 'react';
import { useLocation } from 'react-router';

import { env } from '../../../../shared/config/env';
import { t } from '../../../../shared/i18n/t';
import { Button } from '../../../../shared/ui/base/button';
import { Dialog } from '../../../../shared/ui/base/dialog';
import { TextField, TextareaField } from '../../../../shared/ui/base/field';
import { Icon } from '../../../../shared/ui/icon/icon';
import { errorMessage } from '../../../../shared/ui/state/state-panel';
import { submitReport } from '../api/reports';
import {
  BODY_MAX,
  REPORT_KINDS,
  REPORT_KIND_LABEL,
  TITLE_MAX,
  checkDraft,
  failureOf,
  finalCopy,
  readContext,
  submitBody,
  type ReportContext,
  type ReportDraft,
} from '../model/report';

const EMPTY: ReportDraft = { kind: REPORT_KINDS[0], title: '', body: '' };

/** 함께 보내는 것 — 자동으로 붙는 값의 표시(편집하지 않는다) */
function AutoValues({ context, withPage }: { context: ReportContext; withPage: boolean }) {
  const rows: [string, string | undefined][] = [
    ...(withPage ? [[t('report.auto.page'), context.page] as [string, string | undefined]] : []),
    [t('report.auto.webVersion'), context.webVersion],
    [t('report.auto.browser'), context.browser],
    [t('report.auto.region'), context.region],
  ];
  return (
    <dl className="flex flex-col gap-1 text-md">
      {rows.map(([name, value]) => (
        <div key={name} className="flex flex-wrap gap-x-2">
          <dt className="shrink-0 font-semibold text-text-muted">{name}</dt>
          <dd className="min-w-0 break-all text-text-default">{value ?? t('report.auto.none')}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * 문제 보고 — 로그인한 사람이 계정 메뉴에서 여는 대화 상자. 종류 · 제목 · 내용을 적고, 보내기 전에 나가는 그대로(최종 전송본)를 본다.
 * 보고 번호는 양식을 열 때 한 번 만들고, 보내다 실패한 뒤 다시 보내도 같은 값을 쓴다(두 번 쌓이지 않는다).
 * 화면에 보이던 프로젝트 내용과 첨부는 붙지 않는다. 닫을 때 적은 값이 있으면 한 번 묻는다.
 */
export function ReportDialog({ onClose }: { onClose: (sent: boolean) => void }) {
  const location = useLocation();
  const [requestId] = useState(() => crypto.randomUUID());
  // 양식을 연 때의 화면 — 여는 동안 주소가 바뀌어도 처음 본 값을 보낸다
  const [context] = useState(() =>
    readContext(location, env.buildId, {
      userAgent: navigator.userAgent,
      language: navigator.language,
    }),
  );
  const [draft, setDraft] = useState<ReportDraft>(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<'title' | 'body', string>>>({});
  const [previewing, setPreviewing] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const kindName = useId();
  const finalId = useId();
  const autoId = useId();
  const dirty = draft.title.trim() !== '' || draft.body.trim() !== '';

  // 열리면 제목 칸으로 — 대화 상자가 열린 뒤에(이 효과는 대화 상자의 효과 뒤에 돈다)
  useEffect(() => {
    titleRef.current?.focus();
  }, []);

  const focusFirst = (found: Partial<Record<'title' | 'body', unknown>>) => {
    if (found.title) titleRef.current?.focus();
    else if (found.body) bodyRef.current?.focus();
  };

  const preview = () => {
    const found = checkDraft(draft, context.page);
    setErrors({
      ...(found.title ? { title: t(found.title) } : {}),
      ...(found.body ? { body: t(found.body) } : {}),
    });
    setFailure(null);
    if (found.title || found.body) {
      focusFirst(found);
      return;
    }
    setPreviewing(true);
  };

  const send = async () => {
    setBusy(true);
    setFailure(null);
    try {
      await submitReport(submitBody(requestId, draft, context));
      onClose(true);
    } catch (error) {
      const failed = failureOf(error, {
        daily: t('report.failed.daily'),
        field: t('report.failed.field'),
        fallback: errorMessage,
      });
      setFailure(failed.form);
      setErrors(failed.fields);
      // 칸에 걸렸으면 그 칸을 고칠 수 있게 다시 연다 — 적은 값은 그대로
      if (failed.fields.title || failed.fields.body) {
        setPreviewing(false);
        // 칸이 다시 열린 뒤에 초점을 옮긴다
        setTimeout(() => focusFirst(failed.fields), 0);
      }
    } finally {
      setBusy(false);
    }
  };

  const cancel = () => {
    if (busy) return;
    if (dirty && !asking) {
      setAsking(true);
      return;
    }
    onClose(false);
  };

  return (
    <Dialog
      open
      title={t('report.title')}
      titleDesignId="PG-COM-05:title"
      onDismiss={cancel}
      onClose={() => onClose(false)}
    >
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          // 전송본을 보는 중에는 칸에서 Enter를 눌러도 보내지 않는다 — 보내기는 그 단추로만
          if (!previewing) preview();
        }}
      >
        {failure ? (
          <p role="alert" className="flex items-start gap-2 text-md text-tone-danger-fg">
            <Icon name="alert" size="sm" />
            <span>
              {t('report.failed')} — {failure}
            </span>
          </p>
        ) : null}
        <fieldset data-design-id="PG-COM-05:f-kind" className="flex flex-col gap-1">
          <legend className="mb-1 text-md font-semibold text-text-strong">
            {t('report.kind')}
          </legend>
          <div className="flex flex-wrap gap-4">
            {REPORT_KINDS.map((kind) => (
              <label key={kind} className="flex items-center gap-2 text-lg text-text-default">
                <input
                  type="radio"
                  name={kindName}
                  className="size-4"
                  checked={draft.kind === kind}
                  disabled={previewing && draft.kind !== kind}
                  onChange={() => {
                    if (!previewing) setDraft({ ...draft, kind });
                  }}
                />
                {t(REPORT_KIND_LABEL[kind])}
              </label>
            ))}
          </div>
        </fieldset>
        <TextField
          ref={titleRef}
          data-design-id="PG-COM-05:f-title"
          label={t('report.field.title')}
          maxLength={TITLE_MAX}
          autoComplete="off"
          value={draft.title}
          readOnly={previewing}
          error={errors.title}
          onChange={(event) => setDraft({ ...draft, title: event.target.value })}
        />
        <TextareaField
          ref={bodyRef}
          data-design-id="PG-COM-05:f-body"
          label={t('report.field.body')}
          rows={6}
          maxLength={BODY_MAX}
          value={draft.body}
          readOnly={previewing}
          error={errors.body}
          hint={t('report.field.body.hint')}
          onChange={(event) => setDraft({ ...draft, body: event.target.value })}
        />
        {previewing ? (
          <section
            data-design-id="PG-COM-05:d-prev"
            aria-labelledby={finalId}
            className="flex flex-col gap-3 rounded-card border border-surface-border bg-surface-sunken p-3"
          >
            <h3 id={finalId} className="text-lg font-bold text-text-strong">
              {t('report.final')}
            </h3>
            <dl className="flex flex-col gap-2">
              <div className="flex flex-col gap-1">
                <dt className="text-md font-semibold text-text-muted">{t('report.kind')}</dt>
                <dd className="text-lg text-text-default">{t(REPORT_KIND_LABEL[draft.kind])}</dd>
              </div>
              <div className="flex flex-col gap-1">
                <dt className="text-md font-semibold text-text-muted">{t('report.field.title')}</dt>
                <dd className="text-lg font-semibold break-words text-text-strong">
                  {draft.title.trim()}
                </dd>
              </div>
              <div className="flex flex-col gap-1">
                <dt className="text-md font-semibold text-text-muted">{t('report.field.body')}</dt>
                <dd className="text-lg leading-body break-words whitespace-pre-wrap text-text-default">
                  {finalCopy(draft.body, context.page)}
                </dd>
              </div>
              <div className="flex flex-col gap-1">
                <dt className="text-md font-semibold text-text-muted">{t('report.auto')}</dt>
                <dd>
                  <AutoValues context={context} withPage={false} />
                </dd>
              </div>
              <div className="flex flex-col gap-1">
                <dt className="text-md font-semibold text-text-muted">{t('report.final.id')}</dt>
                <dd className="font-mono text-md break-all text-text-default">{requestId}</dd>
              </div>
            </dl>
          </section>
        ) : (
          <section
            data-design-id="PG-COM-05:d-auto"
            aria-labelledby={autoId}
            className="flex flex-col gap-2 rounded-card border border-surface-border bg-surface-sunken p-3"
          >
            <h3 id={autoId} className="text-md font-semibold text-text-strong">
              {t('report.auto')}
            </h3>
            <AutoValues context={context} withPage />
            <p className="text-md text-text-muted">{t('report.auto.note')}</p>
          </section>
        )}
        <div className="mt-2 flex flex-wrap items-center justify-end gap-2">
          {asking ? (
            <div
              role="group"
              aria-label={t('common.discardAsk')}
              className="flex flex-wrap items-center justify-end gap-2"
            >
              <span className="text-md text-text-strong">{t('common.discardAsk')}</span>
              <Button variant="danger" onClick={() => onClose(false)}>
                {t('common.discard')}
              </Button>
              <Button autoFocus onClick={() => setAsking(false)}>
                {t('common.keepEditing')}
              </Button>
            </div>
          ) : (
            <>
              <Button data-design-id="PG-COM-05:b-cancel" disabled={busy} onClick={cancel}>
                {t('common.cancel')}
              </Button>
              {previewing ? (
                <>
                  <Button
                    data-design-id="PG-COM-05:b-back"
                    disabled={busy}
                    onClick={() => {
                      setPreviewing(false);
                      setFailure(null);
                    }}
                  >
                    {t('report.back')}
                  </Button>
                  <Button
                    data-design-id="PG-COM-05:b-send"
                    variant="primary"
                    onClick={() => void send()}
                    busy={busy}
                    busyLabel={t('report.send.busy')}
                  >
                    {t('report.send')}
                  </Button>
                </>
              ) : (
                <Button data-design-id="PG-COM-05:b-prev" type="submit" variant="primary">
                  {t('report.preview')}
                </Button>
              )}
            </>
          )}
        </div>
      </form>
    </Dialog>
  );
}
