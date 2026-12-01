package dev.mlaa.admin.operator.mapper;

import dev.mlaa.admin.operator.domain.OperatorStateRow;
import org.apache.ibatis.annotations.Mapper;

/** 설치 명령의 잠금과 설치 상태(Q-0040-10) */
@Mapper
public interface OperatorBootstrapMapper {

  /** 설치 잠금 — 트랜잭션이 끝날 때 풀린다. 함께 돈 두 번째 실행은 첫 실행이 끝난 뒤 상태를 다시 읽는다 */
  String lock();

  /** 운영 조직이 있나 · 서비스 관리자 계정의 쓰는 패스키 수 — DB 함수(조직 줄 내용은 돌려주지 않음) */
  OperatorStateRow state();
}
