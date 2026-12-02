package dev.mlaa.admin.operator.domain;

import java.util.Arrays;
import java.util.Optional;

/**
 * 공개 전 관문 — 가입 문을 열림으로 바꾸는 확인 창에 보이는 줄. 줄마다 결과(통과 · 줄임 · 해당 없음)를 고르고, 줄임이면 줄여서 한 것 · 남는 위험 · 책임자 ·
 * 다시 볼 날을 적는다. 줄이지 못하는 관문은 줄임을 고를 수 없다. 목록을 바꾸는 것은 사람의 결정이다.
 */
public enum PublicGate {
  ISOLATION(
      "isolation", "조직 간 접근 차단", "다른 조직의 기록 · 파일 · 내보내기에 닿는 요청과 권한 우회 요청이 실제 API로 모두 거부된다", true),
  ABUSE(
      "abuse",
      "남용 · 비용 방어",
      "병렬 가입 · 같은 주소 메일 폭탄 · 동시 올리기 · 재시도 중복을 실제 요청으로 보내 차단과 안내가 동작한다",
      true),
  USER_FLOW("user-flow", "사용자 업무 완주", "새 사용자가 공개 주소와 실제 메일로 가입부터 작성 · 저장 · 다시 접속까지 끝낸다", true),
  PRIVACY("privacy", "개인정보 처리", "탈퇴 · 삭제 · 권리 요청을 접수부터 조치 · 결과 통지까지 끝낸다", true),
  OPERATIONS(
      "operations", "운영 대응", "오류 · 보안 신고가 서비스 관리자에게 닿고, 신규 가입을 멈추고 풀 수 있고, 장애 안내 길이 열려 있다", true),
  LEGAL(
      "legal", "법적 고지 · 동의", "공개 페이지 · 이용약관 · 처리방침이 실제 본문으로 게시되고 가입 동의 기록과 만 14세 확인이 동작한다", false),
  MAIL(
      "mail",
      "메일 발송 제한 해제",
      "발송 제한 해제 승인을 받았고, 확인하지 않은 외부 주소로 인증번호가 실제로 가며 반송 · 불만 알림이 사람에게 간다",
      false),
  RESTORE("restore", "백업 복구", "시점 복구를 임시 인스턴스에서 한 번 해 보고 데이터가 맞다", true),
  SCHEMA("schema", "스키마 변경 먼저 시험", "변경 파일은 로컬 · 시험 환경에서 먼저 통과하고, 배포 전 스냅숏을 남긴다", true),
  BACKUP("backup", "백업이 DB와 함께 사라지지 않음", "삭제 보호와 자동 백업이 켜져 있다", true),
  PERFORMANCE("performance", "성능 측정", "공개 전에 응답 시간 기준선을 한 번 잰다", true),
  ROOT("root", "루트 탈취 점검", "클라우드 루트 계정과 소유자 계정의 점검 항목을 확인했고 빨강이 없다", true),
  DISPOSAL("disposal", "파기 준비", "개인정보가 남는 자리마다 지우는 방법과 확인 방법을 한 장에 적었다", false),
  LOG_PRIVACY(
      "log-privacy", "로그의 개인정보", "공개할 판으로 가입을 한 번 해 보고 로그에 원문 이메일 · 이름 · 인증번호가 없는지 확인했다", false);

  private final String key;
  private final String label;
  private final String criterion;
  private final boolean reducible;

  PublicGate(String key, String label, String criterion, boolean reducible) {
    this.key = key;
    this.label = label;
    this.criterion = criterion;
    this.reducible = reducible;
  }

  /** 요청 · 기록에 쓰는 열쇠 */
  public String key() {
    return key;
  }

  /** 화면에 보이는 이름 */
  public String label() {
    return label;
  }

  /** 통과의 기준 */
  public String criterion() {
    return criterion;
  }

  /** 날짜 때문에 줄일 수 있는 관문인가 */
  public boolean reducible() {
    return reducible;
  }

  public static Optional<PublicGate> of(String key) {
    return Arrays.stream(values()).filter(g -> g.key.equals(key)).findFirst();
  }
}
