import { useQuery } from '@tanstack/react-query';
import { READ_CALLS } from '../../../../shared/api/queries.generated';
import {
  postAuthEmailCodes,
  postAuthEmailCodesVerify,
} from '../../../../shared/api/generated/sdk.gen';
import { writeHeaders } from '../../../../shared/api/write-headers';
/** POST 조회·민감 코드: 화면 수명 동안만 메모리에 둔다. */
export function useActivationCheck(code: string) {
  return useQuery({
    queryKey: ['activation-check', code],
    queryFn: async () =>
      (
        await READ_CALLS['Q-0019-06']({
          headers: writeHeaders(),
          body: { activation_code: code },
          throwOnError: true,
        })
      ).data,
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
  });
}
export function sendActivationCode(code: string) {
  return postAuthEmailCodes({
    headers: writeHeaders(),
    body: { purpose: '활성화', activation_code: code },
    throwOnError: true,
  });
}
export function verifyActivationCode(flowToken: string, number: string, code: string) {
  return postAuthEmailCodesVerify({
    headers: writeHeaders(),
    body: { flow_token: flowToken, code: number.trim(), activation_code: code },
    throwOnError: true,
  });
}
