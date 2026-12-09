import { client } from '../../../shared/api/client';

/** 프로젝트 전체 내보내기의 주소 — 계약: get_projects_project_id_export */
export function projectExportPath(projectId: string): string {
  return `/api/v1/projects/${encodeURIComponent(projectId)}/export`;
}

/** 파일 이름 — 프로젝트 이름과 받은 날(파일 이름에 못 쓰는 글자는 공백으로) */
export function projectExportFileName(projectName: string, now: Date = new Date()): string {
  const day = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-');
  const name = projectName.replace(/[\\/:*?"<>|\s]+/g, ' ').trim() || '프로젝트';
  return `${name} 전체 ${day}.json`;
}

/** 실패 응답의 본문(문제 응답)만 해석한다 — 성공한 파일은 해석하지 않고 글 그대로 둔다 */
function keepFileParseProblem(data: unknown, _headers: unknown, status?: number): unknown {
  if (status === undefined || status < 400 || typeof data !== 'string') {
    return data;
  }
  try {
    return JSON.parse(data) as unknown;
  } catch {
    return {};
  }
}

/**
 * 프로젝트 전체를 JSON 한 파일로 받는다. 파일이 커서 화면에서 해석하지 않고 받은 글 그대로 저장한다.
 * 실패(권한 · 상한 · 연결)는 HttpError로 던진다 — 서버가 첫 바이트 전에 거절하므로 반쯤 받은 파일은 없다.
 */
export async function downloadProjectExport(projectId: string, fileName: string): Promise<void> {
  const response = await client.get<string>(projectExportPath(projectId), {
    responseType: 'text',
    transformResponse: keepFileParseProblem,
  });
  const url = URL.createObjectURL(new Blob([response.data], { type: 'application/json' }));
  try {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
