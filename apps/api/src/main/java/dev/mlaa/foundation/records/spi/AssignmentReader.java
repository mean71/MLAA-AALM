package dev.mlaa.foundation.records.spi;

import java.util.Collection;
import java.util.Map;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 기록의 담당 읽기 — 담당을 가진 모듈이 채운다. 종류 모듈의 목록 · 미리보기가 직접 담당과 보이는 담당을 실을 때 쓴다.
 *
 * <p>담당은 권한을 주지 않고 기록 버전과 생애가 다르다. 보이는 담당은 저장하지 않고 계산한다 — {@link #shown}.
 */
public interface AssignmentReader {

  /**
   * 기록의 지금 담당 한 줄.
   *
   * @param id 담당 줄
   * @param targetId 담당하는 기록
   * @param memberId 담당 구성원
   * @param connected 그 구성원이 지금 작업 계정에 이어져 있는가(탈퇴 · 파기 표지면 아니오)
   */
  record Current(UUID id, UUID targetId, UUID memberId, boolean connected) {}

  /**
   * 보이는 담당(계산).
   *
   * @param memberId 담당 구성원
   * @param sourceRecordId 담당을 가져온 기록(자기 자신 또는 담당을 물려주는 상위 기록)
   * @param inherited 물려받음 표지
   */
  record Shown(UUID memberId, UUID sourceRecordId, boolean inherited) {}

  /** 기록마다 지금 담당 — 없는 기록은 맵에 없다. 부르는 쪽이 조직 맥락을 건 트랜잭션 안이어야 한다 */
  Map<UUID, Current> current(Collection<UUID> recordIds);

  /**
   * 보이는 담당 — 직접 담당이 있으면 그것, 없으면 상위 기록(종류가 정함)의 직접 담당을 물려받는다. 담당 구성원의 연결이 끊겼으면 「담당 없음 — 재지정 필요」로 보아
   * 비운다(직접 담당이 있으면 물려받지도 않는다).
   *
   * @param direct 그 기록의 지금 담당(없으면 null)
   * @param area 상위 기록의 지금 담당(없거나 상위가 없으면 null)
   */
  static @Nullable Shown shown(@Nullable Current direct, @Nullable Current area) {
    if (direct != null) {
      return direct.connected() ? new Shown(direct.memberId(), direct.targetId(), false) : null;
    }
    if (area != null && area.connected()) {
      return new Shown(area.memberId(), area.targetId(), true);
    }
    return null;
  }
}
