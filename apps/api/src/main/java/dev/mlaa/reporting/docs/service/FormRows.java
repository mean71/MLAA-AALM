package dev.mlaa.reporting.docs.service;

import dev.mlaa.reporting.docs.domain.DocumentForm;
import dev.mlaa.reporting.docs.domain.FormRow;
import java.util.List;
import java.util.UUID;

/** 양식의 줄 공급 — 그 프로젝트의 지금 기록을 양식의 열쇠마다 값으로(번호 순) */
interface FormRows {

  /** 공급 이름(양식 정의의 rows) */
  String name();

  List<FormRow> rows(UUID projectId, DocumentForm form);
}
