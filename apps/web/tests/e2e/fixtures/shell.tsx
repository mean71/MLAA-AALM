import { createRoot } from 'react-dom/client';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { AppProviders } from '../../../src/app/providers/app-providers';
import { ShellFrame } from '../../../src/app/layouts/shell-frame';
import { APP_NAV } from '../../../src/app/layouts/nav';
import { useShellPanels } from '../../../src/shared/ui/shell/panels';
import { RequirementsPage } from '../../../src/features/requirements';
import '../../../src/app/styles/globals.css';
function Content() {
  const panels = useShellPanels();
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <button
          onClick={() =>
            panels.open('side', {
              title: '읽기 상세',
              children: (
                <>
                  <label>
                    상세 선택
                    <input aria-label="상세 선택" defaultValue="보존할 선택" />
                  </label>
                  {Array.from({ length: 80 }, (_, i) => (
                    <p key={i}>상세 {i}</p>
                  ))}
                </>
              ),
            })
          }
        >
          옆 패널 열기
        </button>
        <button
          onClick={() =>
            panels.open('side', { title: '넓은 상세', wide: true, children: <p>넓은 내용</p> })
          }
        >
          옆 패널 넓게 열기
        </button>
        <button
          onClick={() =>
            panels.open('agent', {
              title: '에이전트',
              children: (
                <>
                  <label>
                    패널 입력
                    <input aria-label="패널 입력" defaultValue="보존할 입력" />
                  </label>
                  {Array.from({ length: 80 }, (_, i) => (
                    <p key={i}>패널 {i}</p>
                  ))}
                </>
              ),
            })
          }
        >
          에이전트 열기
        </button>
      </div>
      <RequirementsPage projectId="prj-1" canWrite={true} />
      {Array.from({ length: 80 }, (_, i) => (
        <p key={i}>본문 {i} — 본문만 끝까지 굴리고 메뉴와 상단 바의 자리를 검사합니다.</p>
      ))}
    </>
  );
}
const router = createMemoryRouter([
  {
    path: '/',
    Component: () => (
      <AppProviders>
        <ShellFrame nav={APP_NAV} />
      </AppProviders>
    ),
    children: [{ index: true, id: 'PG-HOME-01', Component: Content }],
  },
]);
createRoot(document.getElementById('fixture')!).render(<RouterProvider router={router} />);
