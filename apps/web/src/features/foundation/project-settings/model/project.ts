import { zPostProjectsBody } from '../../../../shared/api/generated/zod.gen';

/** 프로젝트 이름 — 앞뒤 빈칸은 떼고 본다. 비우지 않고 계약의 길이 한도 안 */
export function validProjectName(value: string): boolean {
  const name = value.trim();
  return name.length > 0 && zPostProjectsBody.shape.name.safeParse(name).success;
}
