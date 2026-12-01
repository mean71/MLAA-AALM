/**
 * 개발 서버 전용 — 가입 · 첫 접속 화면 아래의 「보낸 메일 보기」 링크(새 탭).
 * 빌드한 묶음에서는 __MLAA_DEV_TOOLS__가 거짓으로 굳어 이 부품의 몸이 통째로 빠진다(빌드 검사가 확인한다).
 */
export function DevMailLink() {
  if (!__MLAA_DEV_TOOLS__) {
    return null;
  }
  return <MailLink />;
}

function MailLink() {
  return (
    <p className="px-4 pb-6 text-center text-md text-text-muted">
      로컬 전용:{' '}
      <a href="/dev/mail" target="_blank" rel="noopener" className="text-text-link underline">
        보낸 메일 보기
      </a>{' '}
      (인증번호 · 활성화 링크)
    </p>
  );
}
