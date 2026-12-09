package dev.mlaa.foundation.changerequest.api;

import dev.mlaa.foundation.changerequest.dto.ChangeRequestDtos.Changed;
import dev.mlaa.foundation.changerequest.dto.ChangeRequestDtos.Create;
import dev.mlaa.foundation.changerequest.dto.ChangeRequestDtos.Page;
import dev.mlaa.foundation.changerequest.dto.ChangeRequestDtos.View;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.port.RequestLedgerPort;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 다른 모듈이 변경 요청을 올리고 읽는 자리 — 화면과 같은 연산이다. 반영 · 반려는 사람의 일이라 여기에 없다. */
public interface ChangeRequests {

  /** 변경 요청 올리기 */
  Changed create(
      CurrentAccount current,
      UUID projectId,
      Create request,
      RequestLedgerPort.@Nullable Key requestKey);

  /** 변경 요청 한 건 */
  View get(CurrentAccount current, UUID id);

  /** 변경 요청 목록 */
  Page list(CurrentAccount current, UUID projectId, ListQuery query);

  /**
   * 목록 조건 — 대상 종류 · 대상 기록 · 상태와 공통 목록 조건.
   *
   * @param kind 대상 기록 종류(대상 줄 가운데 하나라도 그 종류면)
   * @param targetId 대상 기록(대상 줄 가운데 하나라도 그 기록이면)
   * @param status 상태(열림 · 낡음 · 반영됨 · 반려됨)
   * @param search 찾기 글자
   * @param filter 열 규칙(받지 않음)
   * @param sort 정렬
   * @param group 묶기(받지 않음)
   * @param page 쪽 번호
   * @param size 쪽 크기
   */
  public record ListQuery(
      @Nullable String kind,
      @Nullable UUID targetId,
      @Nullable String status,
      @Nullable String search,
      @Nullable List<String> filter,
      @Nullable String sort,
      @Nullable String group,
      int page,
      int size) {}
}
