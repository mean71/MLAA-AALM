import { t } from '../../../../shared/i18n/t';

/** 가입 단계 — ① ~ ⑤, 지금 단계에 표시. designId는 그 단계 화면의 「가입 단계」 항목 */
export function SignupSteps({
  current,
  designId,
}: {
  current: 1 | 2 | 3 | 4 | 5;
  designId: string;
}) {
  const steps = [
    t('signup.steps.1'),
    t('signup.steps.2'),
    t('signup.steps.3'),
    t('signup.steps.4'),
    t('signup.steps.5'),
  ];
  return (
    <ol
      data-design-id={designId}
      aria-label={t('signup.steps.label')}
      className="flex flex-wrap gap-x-4 gap-y-1 text-md"
    >
      {steps.map((label, index) => {
        const now = index + 1 === current;
        return (
          <li
            key={label}
            aria-current={now ? 'step' : undefined}
            className={now ? 'font-bold text-text-strong' : 'text-text-subtle'}
          >
            {index + 1}. {label}
          </li>
        );
      })}
    </ol>
  );
}
