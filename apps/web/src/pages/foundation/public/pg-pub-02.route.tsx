import { LegalPage } from '../../../features/foundation/public';
import { t } from '../../../shared/i18n/t';

export const meta = () => [{ title: t('legal.terms.docTitle') }];

/** 이용약관 — 시행 중인 판과 변경 이력 */
export default function TermsRoute() {
  return <LegalPage kind="이용약관" />;
}
