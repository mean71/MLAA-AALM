# 실행 이미지는 담당이 확인한 Java 21 이미지의 지문을 명시한다. 기본값은 없다.
ARG JAVA_RUNTIME_IMAGE
FROM ${JAVA_RUNTIME_IMAGE}
WORKDIR /app
COPY api.jar /app/api.jar
USER 10001:10001
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "/app/api.jar"]
