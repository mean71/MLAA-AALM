/** 관리 승인의 입력 지문 — 키를 이름 차례로 놓은 압축 JSON의 UTF-8 바이트를 SHA-256으로 묶는다. */
export async function managementDigest(
  input: Record<string, string | number | boolean | null>,
): Promise<string> {
  const canonical = JSON.stringify(
    Object.fromEntries(
      Object.keys(input)
        .sort()
        .map((key) => [key, input[key]]),
    ),
  );
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
