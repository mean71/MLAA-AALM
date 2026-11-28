import { postProjects } from '../../../../shared/api/generated/sdk.gen';
import { writeHeaders } from '../../../../shared/api/write-headers';
export async function createProject(name: string, requestKey: string): Promise<string> {
  const { data } = await postProjects({
    headers: writeHeaders(requestKey),
    body: { name: name.trim() },
    throwOnError: true,
  });
  if (!data.id) throw new Error('만든 프로젝트의 ID가 응답에 없다');
  return data.id;
}
