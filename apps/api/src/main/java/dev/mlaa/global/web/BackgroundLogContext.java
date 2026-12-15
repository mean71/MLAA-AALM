package dev.mlaa.global.web;

import dev.mlaa.global.common.LogFields;
import java.util.Map;
import org.slf4j.MDC;
import org.springframework.core.task.TaskDecorator;
import org.springframework.stereotype.Component;

/**
 * 요청 밖에서 도는 일의 로그 칸 — 스케줄러 · 실행기에 공통으로 걸려(스프링 부트가 이 빈을 둘 다에 단다), 주기 일 · 뒤처리 일꾼이 한 번 돌 때마다 새 요청 번호와
 * 주체 종류 「server」를 붙인다. 일마다 손으로 번호를 넣지 않아도 그 일이 낸 모든 줄을 번호 하나로 찾는다.
 *
 * <p>요청 안에서 넘긴 일(요청 번호가 있는 스레드에서 맡긴 일)은 그 요청의 칸을 그대로 이어 쓴다. 끝나면 스레드의 칸을 맡기 전으로 되돌린다 — 풀의 다음 일에 새지
 * 않는다.
 */
@Component
public class BackgroundLogContext implements TaskDecorator {

  @Override
  public Runnable decorate(Runnable task) {
    Map<String, String> caller = MDC.getCopyOfContextMap();
    Map<String, String> inherited =
        caller != null && caller.containsKey(LogFields.REQUEST_ID) ? caller : Map.of();
    return () -> {
      Map<String, String> before = MDC.getCopyOfContextMap();
      MDC.clear();
      if (!inherited.isEmpty()) {
        MDC.setContextMap(inherited);
      } else {
        // 주기 일은 한 번 맡겨 두고 여러 번 돈다 — 번호는 돌 때마다 여기서 새로 만든다
        LogFields.openBackground();
      }
      try {
        task.run();
      } finally {
        MDC.clear();
        if (before != null) {
          MDC.setContextMap(before);
        }
      }
    };
  }
}
