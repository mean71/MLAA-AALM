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

  'field.optional': '선택',

  'page.signup.title': '가입',
  'signup.steps.1': '이메일 확인 · 조직과 이름 · 동의',
  'signup.steps.2': '소유자 계정 패스키',
  'signup.steps.3': '복구 코드 보관',
  'signup.steps.label': '가입 단계',
  'signup.closed': '지금은 가입을 받지 않습니다',
  'signup.gateError': '가입을 받는지 확인하지 못했습니다',
  'signup.two':
    '계정이 둘 생깁니다 — 조직 관리용 소유자 계정과 일하는 업무 계정이 따로 생기고 패스키도 따로 등록합니다. 소유자 계정을 쓴 일은 따로 기록되고 알려집니다',
  'signup.invite': '초대 코드',
  'signup.invite.hint': '초대받은 사람만 가입할 수 있습니다',
  'signup.invite.required': '초대 코드를 적어 주세요',
  'signup.email': '이메일',
  'signup.email.invalid': '이메일 주소를 확인해 주세요',
  'signup.email.verified': '확인됨',
  'signup.send': '번호 받기',
  'signup.send.busy': '보내는 중',
  'signup.send.failed': '번호를 보내지 못했습니다 — 다시 받기',
  'signup.sent': '번호를 보냈습니다 — 메일에서 번호를 복사해 붙여 넣으세요',
  'signup.sent.resendAt': '{time}부터 다시 받을 수 있습니다',
  'signup.code': '인증번호',
  'signup.code.required': '인증번호를 적어 주세요',
  'signup.code.wrong': '번호가 틀립니다',
  'signup.verify': '번호 확인',
  'signup.verify.busy': '확인 중',
  'signup.org': '조직 이름',
  'signup.org.required': '조직 이름을 적어 주세요',
  'signup.name': '내 표시 이름',
  'signup.name.required': '내 표시 이름을 적어 주세요',
  'signup.terms': '이용약관에 동의합니다',
  'signup.terms.required': '이용약관에 동의해야 가입할 수 있습니다',
  'signup.age': '만 14세 이상입니다',
  'signup.age.required': '만 14세 이상만 가입할 수 있습니다',
  'signup.opt.news': '제품 소식 메일을 받습니다',
  'signup.opt.hint': '끄고 가입해도 됩니다',
  'signup.versions': '이용약관 {terms}판 · 개인정보 처리방침 {privacy}판에 대한 기록이 남습니다',
  'signup.submit': '가입',
  'signup.submit.busy': '가입 중',
  'signup.failed': '가입하지 못했습니다. 적은 것을 확인하고 다시 시도해 주세요',
  'signup.made':
    '가입하면 조직 하나와 소유자 계정 하나, 가입한 사람의 구성원 기록, 동의 기록(문서 버전 · 고른 값 · 시각)이 생깁니다',

  'signup.passkey.title': '소유자 계정 패스키 등록',
  'signup.passkey.account': '{org} — 소유자 계정(조직 관리용)',
  'signup.passkey.info':
    '생체 정보는 기기 안에서만 확인되고 서버로 오지 않습니다. PIN을 PC에 적어 두면 같은 PC의 에이전트가 쓸 수 있으니 적어 두지 마세요. 등록한 뒤에는 누구도 비밀번호를 갖지 않고 로그인은 패스키로만 합니다',
  'signup.passkey.submit': '소유자 계정 패스키 등록',
  'signup.passkey.busy': '등록 중',
  'signup.passkey.failed': '패스키를 등록하지 못했습니다. 아무것도 바뀌지 않았으니 다시 해 보세요',
  'signup.restart': '가입 처음부터 다시',

  'signup.recovery.title': '복구 코드 보관',
  'signup.recovery.code': '복구 코드',
  'signup.recovery.how':
    '인쇄하거나 안전한 곳에 적어 두세요. 패스키를 모두 잃었을 때 이 복구 코드와 등록 이메일 확인이 둘 다 있어야 복구됩니다 — 하나를 잃으면 복구할 수 없습니다. 이 화면을 떠나면 복구 코드는 다시 보이지 않습니다',
  'signup.recovery.print': '인쇄',
  'signup.recovery.kept': '복구 코드를 보관했습니다',
  'signup.recovery.kept.required': '복구 코드를 보관했는지 확인해 주세요',
  'signup.recovery.next': '다음',

  'session.ended.title': '로그인이 끝났습니다',
  'session.ended.message': '다시 로그인하면 이 화면으로 돌아옵니다',
  'session.ended.login': '다시 로그인',
} as const;

export type MessageKey = keyof typeof messages;
