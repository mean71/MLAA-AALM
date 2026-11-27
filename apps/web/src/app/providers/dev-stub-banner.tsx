import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

/**
 * 개발 서버 전용 표지 띠 — 대역 응답으로 띄웠을 때(MLAA_DEV_STUB=1 pnpm dev)만 보인다.
 * 화면이 보이는 것은 진짜 서버의 응답이 아니라는 것을 화면 맨 위에서 늘 알린다.
 * 빌드한 묶음에서는 __MLAA_DEV_STUB__가 거짓으로 굳어 이 부품의 몸이 통째로 빠진다(빌드 검사가 확인한다).
 * 그래서 이 파일의 글은 문구 목록에 넣지 않는다 — 문구 목록은 묶음에 들어가기 때문이다.
 */
export function DevStubBanner() {
  if (!__MLAA_DEV_STUB__) {
    return null;
  }
  return <Banner />;
}

/** 패스키 창을 대신하는 대역 — 기기에 등록된 패스키가 없어도 흐름을 끝까지 볼 수 있게 한다 */
function fakeCredential(kind: 'create' | 'get') {
  const bytes = (n: number) => crypto.getRandomValues(new Uint8Array(n)).buffer;
  return {
    id: 'dev-stub-credential',
    rawId: bytes(16),
    type: 'public-key',
    authenticatorAttachment: 'platform',
    getClientExtensionResults: () => ({}),
    response:
      kind === 'create'
        ? {
            clientDataJSON: bytes(32),
            attestationObject: bytes(64),
            getTransports: () => ['internal'],
          }
        : {
            clientDataJSON: bytes(32),
            authenticatorData: bytes(37),
            signature: bytes(64),
            userHandle: bytes(16),
          },
  };
}

function Banner() {
  const queryClient = useQueryClient();

  useEffect(() => {
    const original = navigator.credentials;
    Object.defineProperty(navigator, 'credentials', {
      configurable: true,
      value: {
        create: () => Promise.resolve(fakeCredential('create')),
        get: () => Promise.resolve(fakeCredential('get')),
      },
    });
    return () => {
      Object.defineProperty(navigator, 'credentials', { configurable: true, value: original });
    };
  }, []);

  const call = async (path: string) => {
    // 대역 서버의 스위치 — 진짜 API가 아니라 화면의 HTTP 클라이언트를 거치지 않는다
    // eslint-disable-next-line no-restricted-globals
    await fetch(path, { method: 'POST' });
    queryClient.clear();
    window.location.assign('/');
  };

  return (
    <div
      role="note"
      className="relative z-toast flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-tone-warning-border bg-tone-warning-bg px-3 py-1 text-md text-tone-warning-fg"
    >
      <strong>시연 전용 — 대역 응답</strong>
      <span>
        서버 없이 화면만 띄운 것입니다. 보이는 자료는 꾸민 것이고 저장 · 권한 판정 · 패스키 확인은
        실제로 일어나지 않습니다.
      </span>
      <span className="ml-auto flex gap-2">
        <button
          type="button"
          className="underline"
          onClick={() => void call('/__stub/as?who=owner')}
        >
          소유자 계정으로
        </button>
        <button
          type="button"
          className="underline"
          onClick={() => void call('/__stub/as?who=writer')}
        >
          업무 계정으로
        </button>
        <button
          type="button"
          className="underline"
          onClick={() => void call('/__stub/as?who=none')}
        >
          로그인 전으로
        </button>
        <button type="button" className="underline" onClick={() => void call('/__stub/reset')}>
          처음 상태로
        </button>
      </span>
    </div>
  );
}
