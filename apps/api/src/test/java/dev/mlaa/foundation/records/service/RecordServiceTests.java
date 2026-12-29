package dev.mlaa.foundation.records.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.verifyNoMoreInteractions;
import static org.mockito.Mockito.when;

import dev.mlaa.foundation.audit.api.AuditActor;
import dev.mlaa.foundation.audit.api.AuditEntry;
import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.audit.api.ConfirmedActor;
import dev.mlaa.foundation.audit.api.DenyReason;
import dev.mlaa.foundation.records.api.WriteCommand;
import dev.mlaa.foundation.records.domain.KindDefinition;
import dev.mlaa.foundation.records.domain.KindRule;
import dev.mlaa.foundation.records.domain.RecordRow;
import dev.mlaa.foundation.records.dto.RecordDtos.RecordCreate;
import dev.mlaa.foundation.records.dto.RecordDtos.RecordUpdate;
import dev.mlaa.foundation.records.dto.RecordDtos.Saved;
import dev.mlaa.foundation.records.mapper.RecordMapper;
import dev.mlaa.foundation.records.spi.AssignmentReader;
import dev.mlaa.foundation.records.spi.FieldReferences;
import dev.mlaa.foundation.records.spi.RequestLedger;
import dev.mlaa.foundation.records.spi.VersionFollowers;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.AuthorizationPort;
import dev.mlaa.global.port.RequestLedgerPort;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionStatus;

/** 실제 단건 쓰기가 공통 틀에 연결되고 기존 충돌 응답·저장 결과를 유지하는지 검사한다. */
class RecordServiceTests {
  private final UUID id = UUID.fromString("00000000-0000-7000-8000-000000000001");
  private final CurrentAccount current = CurrentAccount.humanSession(id, id, id, id, id, "작업");
  private final RecordMapper mapper = mock(RecordMapper.class);
  private final KindRegistry kinds = mock(KindRegistry.class);
  private final FieldReferences references = mock(FieldReferences.class);
  private final VersionFollowers followers = mock(VersionFollowers.class);
  private final AuthorizationPort permissions = mock(AuthorizationPort.class);
  private final AuditLog audit = mock(AuditLog.class);
  private final DbScope scope = mock(DbScope.class);
  private static final RequestLedgerPort.Key KEY = RequestLedgerPort.Key.of("key", "update", 200);
  private final RequestLedger ledger = mock(RequestLedger.class);
  private final PlatformTransactionManager manager = mock(PlatformTransactionManager.class);
  private final TransactionStatus status = mock(TransactionStatus.class);
  private final LineStores lineStores = mock(LineStores.class);
  private final HeadStores headStores = mock(HeadStores.class);
  private final RecordService records =
      new RecordService(
          mapper,
          kinds,
          followers,
          permissions,
          new WriteTemplateService(
              permissions,
              audit,
              scope,
              ledger,
              mock(dev.mlaa.global.port.ProjectStatePort.class),
              manager),
          scope,
          Clock.systemUTC(),
          mock(AssignmentReader.class),
          new RecordVisibility(mapper, permissions, audit),
          new RecordViews(kinds, lineStores, headStores),
          new RecordQueryService(
              mapper,
              kinds,
              scope,
              audit,
              new RecordVisibility(mapper, permissions, audit),
              new RecordViews(kinds, lineStores, headStores)),
          new KindInput(),
          new KindRules(
              mapper, lineStores, new RecordViews(kinds, lineStores, headStores), List.of()),
          new VersionWriter(
              mapper,
              headStores,
              lineStores,
              references,
              new KindRules(
                  mapper, lineStores, new RecordViews(kinds, lineStores, headStores), List.of())));

  @BeforeEach
  void 준비() {
    when(manager.getTransaction(any())).thenReturn(status);
    when(kinds.find("요구"))
        .thenReturn(new KindDefinition("요구", "1", List.of(), null, null, null, null, null));
    when(mapper.kindRule(id, "요구")).thenReturn(new KindRule("REQ-", 3, "P-REQ-WRITE", true));
    when(permissions.allowed(current, "P-VIEW-CONTENT", id)).thenReturn(true);
    when(permissions.judge(current, "P-REQ-WRITE", id))
        .thenReturn(
            new AuthorizationPort.Judgement(true, new AuthorizationPort.GrantBasis(id, 4), 7));
    when(mapper.record(id, null))
        .thenReturn(
            new RecordRow(
                id,
                id,
                "요구",
                "REQ-001",
                null,
                2,
                2,
                null,
                "기존 제목",
                "{}",
                OffsetDateTime.now(ZoneOffset.UTC),
                id,
                "사람",
                false,
                null,
                null,
                null));
  }

  @Test
  void 본_버전이_낡으면_잘못된_값보다_기존_충돌을_먼저_돌려준다() {
    var request = new RecordUpdate(1, " ", Map.of("unknown", "잘못된 칸"));
    assertThatThrownBy(() -> records.update(current, id, request, KEY))
        .isInstanceOfSatisfying(
            MlaaException.class,
            e -> assertThat(e.errorCode()).isEqualTo(ErrorCode.VERSION_CONFLICT));
    verifyNoInteractions(references);
    verify(audit, never()).allowed(any(AuditActor.class), any(AuditEntry.class));
    // 버전 충돌은 판정 「버전 불일치」로, 잠근 뒤 확인한 기준 판과 함께 한 번 남긴다
    verify(audit)
        .denied(
            any(ConfirmedActor.class),
            argThat(entry ->
                id.equals(entry.targetId())
                    && Integer.valueOf(2).equals(entry.fromVersion())
                    && entry.toVersion() == null),
            eq(DenyReason.VERSION_MISMATCH));
    verify(manager).rollback(status);
    verify(mapper, never())
        .insertVersion(
            any(), anyInt(), any(), any(), any(), any(), any(), any(), any(), any(), any(), any());
  }

  @Test
  void 최신_버전의_잘못된_값은_저장_없이_거부하고_거부_감사만_남긴다() {
    assertThatThrownBy(() -> records.update(current, id, new RecordUpdate(2, " ", Map.of()), KEY))
        .isInstanceOfSatisfying(
            MlaaException.class,
            e -> assertThat(e.errorCode()).isEqualTo(ErrorCode.SCHEMA_VIOLATION));
    verifyNoInteractions(references);
    verify(audit)
        .denied(
            any(ConfirmedActor.class),
            argThat(entry -> entry.actionId().equals("P-REQ-WRITE") && id.equals(entry.targetId())),
            isNull());
    verify(audit, never()).allowed(any(AuditActor.class), any(AuditEntry.class));
    verifyNoMoreInteractions(audit);
    verify(mapper, never())
        .insertVersion(
            any(), anyInt(), any(), any(), any(), any(), any(), any(), any(), any(), any(), any());
    verify(manager).rollback(status);
  }

  @Test
  void 새_기록의_거부_감사는_요청의_미커밋_대상_ID를_넘기지_않는다() {
    when(mapper.projectExists(id)).thenReturn(true);
    var request = new RecordCreate(dev.mlaa.global.common.Ids.next(), "요구", " ", Map.of());
    assertThatThrownBy(() -> records.create(current, id, request, KEY))
        .isInstanceOf(MlaaException.class);
    // 요청이 준 새 ID 대신 시도한 프로젝트(여기서는 같은 시험 ID)를 대상으로 둔다
    verify(audit)
        .denied(
            any(ConfirmedActor.class),
            argThat(entry -> entry.actionId().equals("P-REQ-WRITE") && id.equals(entry.targetId())),
            isNull());
    verify(audit, never()).allowed(any(AuditActor.class), any(AuditEntry.class));
    verifyNoMoreInteractions(audit);
    verify(manager).rollback(status);
  }

  @Test
  void 수정은_새_버전과_감사를_한_번_쓰고_요청_열쇠를_전달한다() {
    var saved = records.update(current, id, new RecordUpdate(2, " 새 제목 ", Map.of()), KEY);
    assertThat(saved.id()).isEqualTo(id);
    assertThat(saved.version()).isEqualTo(3);
    assertThat(saved.lineKeys()).isEmpty();
    verify(mapper).insertVersion(id, 3, id, "새 제목", "1", id, "{}", null, null, null, "웹", null);
    verify(references).sync(id, id, 3, List.of());
    verify(audit)
        .allowed(
            eq(AuditActor.of(current)),
            argThat(entry ->
                id.equals(entry.targetId())
                    && Integer.valueOf(2).equals(entry.fromVersion())
                    && Integer.valueOf(3).equals(entry.toVersion())
                    && ("할당=" + id + ";역할판=4").equals(entry.basis())
                    && Integer.valueOf(7).equals(entry.sourceVersion())));
    var command = ArgumentCaptor.forClass(WriteCommand.class);
    verify(ledger).begin(command.capture(), eq(Saved.class));
    assertThat(command.getValue().requestKey()).isEqualTo(KEY);
    verify(ledger).complete(command.getValue(), saved);
    verify(manager).commit(status);
  }

  @Test
  void 만들기는_번호와_첫_버전을_유지하고_같은_틀을_탄다() {
    when(mapper.projectExists(id)).thenReturn(true);
    when(mapper.takeNumber(id, "요구")).thenReturn(1);
    var saved =
        records.create(
            current,
            id,
            new RecordCreate(null, "요구", " 새 요구 ", Map.of()),
            RequestLedgerPort.Key.of("create-key", "create", 201));
    assertThat(saved.version()).isEqualTo(1);
    assertThat(saved.lineKeys()).isEmpty();
    verify(mapper).insertRecord(saved.id(), id, "요구", id, "REQ-001");
    verify(mapper)
        .insertVersion(saved.id(), 1, id, "새 요구", "1", id, "{}", null, null, null, "웹", null);
    verify(audit)
        .allowed(
            eq(AuditActor.of(current)),
            argThat(entry ->
                saved.id().equals(entry.targetId())
                    && entry.fromVersion() == null
                    && Integer.valueOf(1).equals(entry.toVersion())));
    verify(manager).commit(status);
  }
}
