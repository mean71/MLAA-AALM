import { LegalPage } from '../../../features/foundation/public';
import { t } from '../../../shared/i18n/t';

export const meta = () => [{ title: t('legal.privacy.docTitle') }];

/** 개인정보 처리방침 — 시행 중인 판과 변경 이력 */
export default function PrivacyRoute() {
  return <LegalPage kind="개인정보 처리방침" />;
}
