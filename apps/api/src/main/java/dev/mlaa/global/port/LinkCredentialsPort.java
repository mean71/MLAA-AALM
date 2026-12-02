package dev.mlaa.global.port;

import java.util.UUID;

/**
 * 끊는 연결의 로그인 수단을 함께 무효로 하는 자리. 인증 모듈이 채운다.
 *
 * <p>계정 연결 해제와 계정 폐기가 같은 트랜잭션(조직 맥락이 걸린) 안에서 부른다. 그 연결로 등록한 패스키는 삭제 시각을, 열린 세션은 철회 시각을 받는다.
 */
public interface LinkCredentialsPort {

  /**
   * 그 연결의 패스키와 열린 세션을 무효로 한다.
   *
   * @param linkId 끊는 계정 연결
   * @return 무효로 한 패스키 수와 세션 수
   */
  Revoked revoke(UUID linkId);

  /**
   * 무효로 한 것의 수.
   *
   * @param passkeys 패스키
   * @param sessions 세션
   */
  record Revoked(int passkeys, int sessions) {}
}
