package dev.mlaa.global.common;

/** 메일을 내보내는 자리. 보내는 방식(로그에만 · 실제 발송)은 환경 설정이 고른다. */
public interface MailPort {

  /**
   * 보낼 메일 한 통.
   *
   * @param to 받는 주소
   * @param subject 제목
   * @param body 본문
   */
  record Message(String to, String subject, String body) {}

  /** 보낸다. 보내지 못하면 예외 */
  void send(Message message);
}
