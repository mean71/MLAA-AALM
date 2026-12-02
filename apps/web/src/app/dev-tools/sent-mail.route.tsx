import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '../../shared/ui/base/button';
import { TextField } from '../../shared/ui/base/field';
import { PageHead } from '../../shared/ui/page-head/page-head';
import { ErrorState, StatePanel } from '../../shared/ui/state/state-panel';
import { readSentMail, splitBody, type SentMail } from './sent-mail';

// 개발 서버 전용 화면 — 경로는 개발 서버에서만 생긴다(빌드한 묶음에 없음). 제품 화면이 아니라 화면 목록 밖이다.
// 글은 문구 목록에 넣지 않는다 — 문구 목록은 묶음에 들어가기 때문이다.

/** 자동으로 다시 읽는 간격 */
const REFRESH_MS = 3000;

export function meta() {
  return [{ title: '보낸 메일(로컬 전용)' }];
}

export default function SentMailRoute() {
  return <SentMailPage />;
}

/** 로컬 보낸 메일 보기 — 가입 · 첫 접속 때 인증번호 · 활성화 링크를 화면에서 본다 */
export function SentMailPage() {
  const [to, setTo] = useState('');
  const query = useQuery({
    queryKey: ['dev-sent-mail', to.trim()],
    queryFn: () => readSentMail(to),
    refetchInterval: REFRESH_MS,
    retry: false,
  });
  const readAt = query.dataUpdatedAt ? new Date(query.dataUpdatedAt) : null;

  return (
    <div className="min-h-dvh bg-surface-bg">
      <div
        role="note"
        className="border-b border-tone-warning-border bg-tone-warning-bg px-4 py-2 text-md text-tone-warning-fg"
      >
        <strong>로컬 전용 — 보낸 메일</strong>{' '}
        <span>
          개발 서버에만 있는 화면입니다. 인증번호 · 활성화 링크가 그대로 보입니다. 운영 · 시험
          환경의 묶음에는 없습니다.
        </span>
      </div>
      <main id="main" className="mx-auto flex w-full max-w-240 flex-col gap-4 px-4 py-6">
        <PageHead
          title="보낸 메일(보내지 않음)"
          actions={
            <>
              {readAt ? (
                <span className="text-md text-text-muted">
                  {readAt.toLocaleTimeString('ko-KR')}에 읽음 · 3초마다
                </span>
              ) : null}
              <Button onClick={() => void query.refetch()} busy={query.isFetching}>
                새로 고침
              </Button>
            </>
          }
        />
        <TextField
          label="받는 주소로 거르기"
          optional
          type="search"
          value={to}
          onChange={(event) => setTo(event.target.value)}
          hint="주소 일부만 넣어도 된다. 서버가 켜져 있는 동안 최근 메일만 메모리에 둔다."
        />
        <SentMailBody
          result={query.data}
          error={query.error}
          onRetry={() => void query.refetch()}
        />
      </main>
    </div>
  );
}

function SentMailBody({
  result,
  error,
  onRetry,
}: {
  result: Awaited<ReturnType<typeof readSentMail>> | undefined;
  error: unknown;
  onRetry: () => void;
}) {
  if (error) {
    return <ErrorState error={error} onRetry={onRetry} />;
  }
  if (!result) {
    return <p role="status">읽는 중…</p>;
  }
  if (result.kind === 'absent') {
    return (
      <StatePanel
        title="이 서버에는 보낸 메일 보기가 없습니다"
        message="시험 소스로 띄운 로컬 서버(bootTestRun)에서만 됩니다. 실행 jar로 띄웠다면 서버 로그 파일에서 「메일(보내지 않음)」 줄을 찾습니다."
        note={`서버 응답 ${result.status}`}
      />
    );
  }
  if (result.mails.length === 0) {
    return (
      <StatePanel
        role="status"
        title="아직 보낸 메일이 없습니다"
        message="가입 화면에서 [번호 받기]를 누르면 여기에 뜹니다."
      />
    );
  }
  return (
    <>
      <p className="text-md text-text-muted">
        {result.mails.length}통 · 새것부터 · 최근 {result.capacity}통까지 둠
      </p>
      <ul className="flex flex-col gap-3">
        {result.mails.map((mail, index) => (
          <MailRow key={`${mail.sentAt}-${index}`} mail={mail} />
        ))}
      </ul>
    </>
  );
}

function MailRow({ mail }: { mail: SentMail }) {
  return (
    <li className="flex flex-col gap-2 rounded-panel border border-surface-border bg-surface-raised p-4">
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-md text-text-muted">
        <time dateTime={mail.sentAt}>{new Date(mail.sentAt).toLocaleString('ko-KR')}</time>
        <span className="break-all text-text-strong">{mail.to}</span>
      </div>
      <p className="text-lg font-semibold text-text-strong">{mail.subject}</p>
      <p className="text-lg leading-body break-words whitespace-pre-wrap text-text-default">
        {splitBody(mail.body).map((part, index) =>
          part.kind === 'code' ? (
            <CodePart key={index} code={part.text} />
          ) : part.kind === 'link' ? (
            <a
              key={index}
              href={part.text}
              target="_blank"
              rel="noopener noreferrer"
              className="break-all text-text-link underline"
            >
              {part.text}
            </a>
          ) : (
            <span key={index}>{part.text}</span>
          ),
        )}
      </p>
    </li>
  );
}

function CodePart({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };
  return (
    <span className="inline-flex items-center gap-1 align-middle">
      <strong className="font-mono text-xl">{code}</strong>
      <Button variant="text" onClick={() => void copy()} aria-label={`${code} 복사`}>
        {copied ? '복사함' : '복사'}
      </Button>
    </span>
  );
}
