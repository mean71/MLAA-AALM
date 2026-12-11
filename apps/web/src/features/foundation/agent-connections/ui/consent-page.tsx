import { useState, type ReactNode } from 'react';
import { HttpError } from '../../../../shared/api/http-error';
import { t } from '../../../../shared/i18n/t';
import { Button } from '../../../../shared/ui/base/button';
import { TextField } from '../../../../shared/ui/base/field';
import { ErrorState } from '../../../../shared/ui/state/state-panel';
import { useSession } from '../../auth';
import { allowConnection, denyConnection, useConsent } from '../api/consent';

/**
 * 에이전트 연결 동의 — 프로그램이 요청한 것을 보이고 사람이 매번 패스키를 다시 확인해 허락한다.
 * 동의는 기억하지 않는다. 연결하는 프로젝트는 프로그램이 넣은 주소가 정하며 여기서 고르지 않는다.
 */
export function ConsentPage({
  request,
  leave = (url) => window.location.assign(url),
}: {
  request: string;
  leave?: (url: string) => void;
}) {
  const session = useSession();
  const consent = useConsent(request);
  const [name, setName] = useState<string | null>(null);
  const [read, setRead] = useState(false);
  const [write, setWrite] = useState(false);
  const [busy, setBusy] = useState<'allow' | 'deny' | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [scopeError, setScopeError] = useState<string | null>(null);

  const gone =
    request === '' || (consent.error instanceof HttpError && consent.error.status === 404);
  if (gone) {
    return (
      <div data-screen-id="PG-EXT-01">
        <Title />
        <p role="alert">{t('consent.gone')}</p>
      </div>
    );
  }
  if (consent.isError) {
    return (
      <ErrorState
        error={consent.error}
        onRetry={() => void consent.refetch()}
        retrying={consent.isFetching}
      />
    );
  }
  const data = consent.data;
  if (!data) return <p role="status">{t('common.loading')}</p>;
  if (done) {
    return (
      <div data-screen-id="PG-EXT-01">
        <Title />
        <p role="status">{done}</p>
        <p className="text-md text-text-muted">{t('consent.closeOk')}</p>
      </div>
    );
  }

  const shownName = name ?? data.defaultName;
  const fail = (error: unknown) => {
    if (error instanceof DOMException) setFailure(t('consent.passkeyStopped'));
    else if (error instanceof HttpError && (error.status === 403 || error.status === 404))
      setFailure(error.detail ?? t('consent.restart'));
    else if (error instanceof HttpError && error.detail) setFailure(error.detail);
    else setFailure(t('consent.failed'));
  };

  const allow = async () => {
    const trimmed = shownName.trim() || data.defaultName;
    const badName = trimmed.length > 40 ? t('consent.name.long') : null;
    const noScope = read || write ? null : t('consent.scope.required');
    setNameError(badName);
    setScopeError(noScope);
    if (badName || noScope) return;
    setBusy('allow');
    setFailure(null);
    try {
      const url = await allowConnection(request, data.projectId, trimmed, write);
      setDone(t('consent.allowed'));
      leave(url);
    } catch (error) {
      fail(error);
    } finally {
      setBusy(null);
    }
  };

  const deny = async () => {
    setBusy('deny');
    setFailure(null);
    try {
      const url = await denyConnection(request);
      setDone(t('consent.denied'));
      leave(url);
    } catch (error) {
      fail(error);
    } finally {
      setBusy(null);
    }
  };

  const owner = data.blocked === 'owner_account';
  return (
    <div data-screen-id="PG-EXT-01" className="flex flex-col gap-4">
      <Title />
      <p
        data-design-id="PG-EXT-01:d-warn"
        role="note"
        className="rounded-card border border-surface-border bg-surface-bg p-3"
      >
        {t('consent.warning')}
      </p>
      <dl className="grid gap-x-6 gap-y-2 tablet:grid-cols-[auto_1fr]">
        <Row id="PG-EXT-01:d-prog" term={t('consent.program')}>
          {data.clientName}
        </Row>
        <Row id="PG-EXT-01:d-redirect" term={t('consent.redirect')}>
          {hostOf(data.redirectUri)}
        </Row>
        <Row id="PG-EXT-01:f-project" term={t('consent.project')}>
          {data.projectName}
        </Row>
        <Row id="PG-EXT-01:d-me" term={t('consent.account')}>
          {[session.me?.member_name, session.me?.email].filter(Boolean).join(' · ')}
        </Row>
      </dl>
      {owner ? (
        <p role="alert" className="text-tone-danger-fg">
          {t('consent.owner')}
        </p>
      ) : (
        <>
          <div data-design-id="PG-EXT-01:t-scope">
            <fieldset data-design-id="PG-EXT-01:c-scope" className="flex flex-col gap-2">
              <legend className="mb-1 font-semibold text-text-strong">{t('consent.scope')}</legend>
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={read || write}
                  disabled={write}
                  onChange={(event) => {
                    setScopeError(null);
                    setRead(event.target.checked);
                  }}
                />
                <span>
                  <strong>{t('consent.scope.read')}</strong> — {t('consent.scope.read.body')}
                </span>
              </label>
              {data.writeRequested ? (
                <label className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={write}
                    onChange={(event) => {
                      setScopeError(null);
                      setWrite(event.target.checked);
                    }}
                  />
                  <span>
                    <strong>{t('consent.scope.write')}</strong> — {t('consent.scope.write.body')}
                  </span>
                </label>
              ) : null}
              {scopeError ? (
                <p role="alert" className="text-md text-tone-danger-fg">
                  {scopeError}
                </p>
              ) : null}
            </fieldset>
          </div>
          <div data-design-id="PG-EXT-01:f-cname">
            <TextField
              label={t('consent.name')}
              optional
              error={nameError ?? undefined}
              value={shownName}
              onChange={(event) => {
                setNameError(null);
                setName(event.target.value);
              }}
            />
          </div>
          <ul className="list-disc pl-5 text-md leading-body text-text-muted">
            <li data-design-id="PG-EXT-01:d-eff">{t('consent.within')}</li>
            <li data-design-id="PG-EXT-01:d-cannot">{t('consent.cannot')}</li>
            <li data-design-id="PG-EXT-01:d-ttl">
              {t('consent.ttl', { idle: data.idleDays, max: data.maxDays })}
            </li>
            <li data-design-id="PG-EXT-01:d-stop">{t('agent.stop')}</li>
          </ul>
        </>
      )}
      {data.blocked === 'not_permitted' ? (
        <p id="consent-blocked" className="text-md text-tone-danger-fg">
          {t('consent.notPermitted')}
        </p>
      ) : null}
      {failure ? (
        <p role="alert" className="text-tone-danger-fg">
          {failure}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {owner ? null : (
          <Button
            data-design-id="PG-EXT-01:b-allow"
            variant="primary"
            busy={busy === 'allow'}
            busyLabel={t('consent.allowing')}
            disabled={data.blocked !== null || busy !== null}
            aria-describedby={data.blocked ? 'consent-blocked' : undefined}
            onClick={() => void allow()}
          >
            {t('consent.allow')}
          </Button>
        )}
        <Button
          data-design-id="PG-EXT-01:b-deny"
          busy={busy === 'deny'}
          busyLabel={t('consent.denying')}
          disabled={busy !== null}
          onClick={() => void deny()}
        >
          {t('consent.deny')}
        </Button>
      </div>
    </div>
  );
}

function Title() {
  return (
    <h1 data-design-id="PG-EXT-01:title" className="text-2xl font-bold text-text-strong">
      {t('consent.title')}
    </h1>
  );
}

function Row({ id, term, children }: { id: string; term: string; children: ReactNode }) {
  return (
    <div data-design-id={id} className="contents">
      <dt className="text-md text-text-muted">{term}</dt>
      <dd className="min-w-0 font-semibold break-words text-text-strong">{children}</dd>
    </div>
  );
}

function hostOf(uri: string): string {
  try {
    return new URL(uri).host;
  } catch {
    return uri;
  }
}
