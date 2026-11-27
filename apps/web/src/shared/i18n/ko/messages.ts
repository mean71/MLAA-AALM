/** 화면 문구(한국어). 화면 코드는 글을 직접 적지 않고 키로 읽는다 — {이름}은 자리표다 */
export const messages = {
  'app.name': 'MLAA',

  'common.loading': '불러오는 중…',
  'common.retry': '다시 시도',
  'common.toDashboard': '대시보드로',
  'common.requestId': '요청 번호 {id}',

  'shell.skip': '본문으로 건너뛰기',
  'shell.nav.label': '왼쪽 메뉴',
  'shell.menu.collapse': '메뉴 접기',
  'shell.menu.expand': '메뉴 펴기',
  'shell.menu.empty': '들어갈 수 있는 메뉴가 없습니다 — 역할을 받으면 여기에 메뉴가 보입니다',
  'shell.org.home': '{org} — 대시보드로',
  'shell.breadcrumb.label': '지금 위치',
  'shell.theme.toLight': '밝게 바꾸기',
  'shell.theme.toDark': '어둡게 바꾸기',
  'shell.topbar.error': '상단 바를 그리지 못했습니다',

  'nav.dashboard': '대시보드',
  'nav.projectDashboard': '프로젝트 대시보드',

  'page.login.title': '로그인',
  'page.dashboard.title': '대시보드',
  'page.projectDashboard.title': '프로젝트 대시보드',

  'state.notFound.title': '찾는 화면이 없습니다',
  'state.notFound.message': '주소가 틀렸거나, 없어졌거나, 볼 권한이 없는 기록입니다',
  'state.error.title': '화면을 불러오지 못했습니다',
  'state.error.disconnected': '서버에 연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요',
  'state.error.rateLimited': '요청이 많아 잠시 막혔습니다. {seconds}초 뒤에 다시 시도해 주세요',
  'state.error.rateLimitedNoTime': '요청이 많아 잠시 막혔습니다. 잠시 뒤 다시 시도해 주세요',
  'state.error.generic':
    '요청을 처리하지 못했습니다. 다시 시도해도 안 되면 요청 번호와 함께 문의해 주세요',

  'auth.side.passkey':
    '비밀번호가 없습니다 — 기기의 지문 · 얼굴 · PIN으로 확인합니다. 생체 정보는 기기 안에서만 확인되고, 서버에는 패스키의 공개 쪽만 남습니다',
  'auth.toLogin': '로그인',
  'auth.rateLimited': '시도가 많아 잠시 막혔습니다. {seconds}초 뒤에 다시 시도해 주세요',
  'auth.rateLimitedNoTime': '시도가 많아 잠시 막혔습니다. 잠시 뒤 다시 시도해 주세요',

  'login.how': '패스키로 로그인합니다 — 계정이나 이메일을 넣지 않습니다. 비밀번호는 없습니다',
  'login.submit': '패스키로 로그인',
  'login.busy': '확인 중',
  'login.failed': '로그인하지 못했습니다',
  'login.signup': '가입',

  'account.menu.open': '내 계정 메뉴',
  'account.kind.owner': '소유자 계정',
  'account.kind.issued': '발급받은 계정',
  'account.kind.admin': '서비스 관리자 계정',
  'account.logout': '로그아웃',
  'account.logout.busy': '로그아웃 중',
  'account.logout.failed': '로그아웃하지 못했습니다. 다시 시도해 주세요',

  'session.ended.title': '로그인이 끝났습니다',
  'session.ended.message': '다시 로그인하면 이 화면으로 돌아옵니다',
  'session.ended.login': '다시 로그인',
} as const;

export type MessageKey = keyof typeof messages;
