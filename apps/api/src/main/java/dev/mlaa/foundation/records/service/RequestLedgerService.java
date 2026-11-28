package dev.mlaa.foundation.records.service;

import dev.mlaa.foundation.records.api.WriteCommand;
import dev.mlaa.foundation.records.spi.RequestLedger;
import org.springframework.stereotype.Service;

/** 요청 원장 저장을 연결할 자리. 내용 해시·결과 보관·충돌 계약이 정해질 때까지 저장과 중복 판정은 하지 않는다. */
@Service
public class RequestLedgerService implements RequestLedger {
  @Override
  public void begin(WriteCommand command) {
    // 내용 해시와 결과 재사용 계약이 정해지면 이 자리에 연결한다.
  }

  @Override
  public void complete(WriteCommand command, Object result) {
    // 저장 결과를 원장에 채우는 구현은 결과 보관 계약이 정해진 뒤에 둔다.
  }
}
