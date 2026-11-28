package dev.mlaa.foundation.permission.domain;

/** 역할 버전의 허용 행위와 범위. 저장소와 업무 흐름 사이의 값이다. */
public record RoleActionRow(String actionId, String scope) {}
