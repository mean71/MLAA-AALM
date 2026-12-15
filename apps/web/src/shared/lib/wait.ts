/**
 * 기다릴 초를 사람이 읽는 길이로 바꾼다 — 1분이 안 되면 초, 1시간이 안 되면 분, 그 위는 시간과 분.
 * 분은 올린다: 알린 때보다 일찍 다시 하면 또 막히기 때문이다.
 */
export function formatWait(seconds: number): string {
  const whole = Math.max(1, Math.ceil(seconds));
  if (whole < 60) {
    return `${whole}초`;
  }
  const minutes = Math.ceil(whole / 60);
  if (minutes < 60) {
    return `${minutes}분`;
  }
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours}시간` : `${hours}시간 ${rest}분`;
}
