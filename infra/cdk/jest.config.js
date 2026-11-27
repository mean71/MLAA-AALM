module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/test'],
  testMatch: ['**/*.test.ts'],
  // 형 검사는 `tsc --noEmit`이 따로 한다. 시험에서는 변환만 한다(aws-cdk-lib 형 파일이 커서 느림).
  transform: { '^.+\.tsx?$': ['ts-jest', { diagnostics: false }] },
};
