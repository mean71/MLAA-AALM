package dev.mlaa.alm.planning.work.domain;

/**
 * 끝나지 않은 앞 작업 하나(기다리는 것 한 줄에 쓴다).
 *
 * @param no 앞 작업의 번호
 * @param name 앞 작업의 이름
 */
public record WorkWait(String no, String name) {}
