package dev.mlaa.foundation.records.service;

import dev.mlaa.foundation.records.api.WriteCommand;
import dev.mlaa.foundation.records.domain.RequestLogRow;
import dev.mlaa.foundation.records.mapper.RequestLedgerMapper;
import dev.mlaa.foundation.records.spi.RequestLedger;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.RequestLedgerPort;
import java.util.Objects;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

/**
 * 요청 기록 — 주체 × 요청 ID마다 처음 결과 요지 한 줄(끝남으로만 넣는다 — 처리 중은 저장하지 않고 트랜잭션 잠금으로 막는다).
 *
 * <p>주체는 사람 세션이면 계정, 프로젝트 연결이면 연결이다 — 같은 요청 ID라도 주체가 다르면 다른 요청이다. 결과 요지는 응답을 다시 만들 칸(ID · 버전 · 줄
 * 열쇠)만 담는다.
 */
@Service
public class RequestLedgerService implements RequestLedger, RequestLedgerPort {

  private final RequestLedgerMapper mapper;
  private final JsonMapper json = JsonMapper.builder().build();

  RequestLedgerService(RequestLedgerMapper mapper) {
    this.mapper = mapper;
  }

  @Override
  public <T> @Nullable T begin(WriteCommand command, Class<T> resultType) {
    return begin(command.current(), command.requestKey(), resultType);
  }

  @Override
  public void complete(WriteCommand command, Object result) {
    complete(command.current(), command.requestKey(), result);
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public <T> @Nullable T begin(CurrentAccount current, @Nullable Key key, Class<T> resultType) {
    if (key == null) {
      return null;
    }
    UUID subject = subject(current);
    if (!mapper.tryLock(subject, key.value())) {
      throw new MlaaException(ErrorCode.REQUEST_IN_PROGRESS);
    }
    RequestLogRow row = mapper.find(subject, key.value());
    if (row == null) {
      return null;
    }
    if (!row.operationId().equals(key.operationId())
        || !row.digestHex().equalsIgnoreCase(key.digestHex())) {
      // 처음 요청은 그대로 둔다 — 같은 열쇠는 같은 내용으로만 다시 보낸다
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED, "Idempotency-Key", "같은 요청 ID로 다른 내용을 보냈습니다");
    }
    return json.readValue(row.result(), resultType);
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public void complete(CurrentAccount current, @Nullable Key key, Object result) {
    if (key == null) {
      return;
    }
    mapper.insert(
        subject(current),
        key.value(),
        current.organizationId(),
        key.operationId(),
        key.digest(),
        key.status(),
        json.writeValueAsString(result));
  }

  private static UUID subject(CurrentAccount current) {
    return current.human()
        ? current.accountId()
        : Objects.requireNonNull(current.connectionId(), "프로젝트 연결 주체의 연결");
  }
}
