import { useState } from 'react';
import { HttpError, toHttpError } from '../../../shared/api/http-error';
import { t } from '../../../shared/i18n/t';
import { Button } from '../../../shared/ui/base/button';
import { downloadProjectExport, projectExportFileName } from '../api/project-export';

type Result = { kind: 'done'; name: string } | { kind: 'failed'; error: HttpError } | null;

/**
 * 내보내기 — 이 프로젝트에서 내가 읽을 수 있는 자료 전체를 JSON 한 파일로 받는다. 문서 보기의 도구 칸에만 둔다(목록 · 상세에는 두지 않는다).
 * 누른 뒤에도 단추에 초점이 남고, 결과(받음 · 거절 까닭)는 상태 알림 영역에 읽어 준다.
 */
export function ProjectExportItem({
  projectId,
  projectName,
  designId,
  download = downloadProjectExport,
}: {
  projectId: string;
  projectName: string;
  designId: string;
  download?: typeof downloadProjectExport;
}) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result>(null);
  const start = async () => {
    if (busy) return;
    setBusy(true);
    setResult(null);
    const name = projectExportFileName(projectName);
    try {
      await download(projectId, name);
      setResult({ kind: 'done', name });
    } catch (cause) {
      setResult({ kind: 'failed', error: toHttpError(cause) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <section aria-label={t('doc.export.title')} className="flex flex-col gap-2 print:hidden">
      <h2 className="text-lg font-bold text-text-strong">{t('doc.export.title')}</h2>
      <p className="text-md text-text-muted">{t('doc.export.hint')}</p>
      <div>
        <Button
          data-design-id={designId}
          onClick={() => void start()}
          busy={busy}
          busyLabel={t('doc.export.busy')}
        >
          {t('doc.export.project')}
        </Button>
      </div>
      <div role="status" aria-live="polite" className="text-md">
        {result?.kind === 'done' ? (
          <p className="text-text-default">{t('doc.export.done', { name: result.name })}</p>
        ) : null}
      </div>
      {result?.kind === 'failed' ? (
        <p role="alert" className="text-md text-tone-danger-fg">
          {t('doc.export.failed')}
          {' — '}
          {result.error.detail ?? result.error.title}
        </p>
      ) : null}
    </section>
  );
}
