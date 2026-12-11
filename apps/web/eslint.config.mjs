// 린트 설정. 화면 코드(src)는 TypeScript만 쓴다 — src 안의 JS 파일은 오류로 잡는다
import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['build/', '.react-router/', 'coverage/', 'src/shared/api/generated/'] },
  {
    files: ['src/**/*.{ts,tsx}'],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    plugins: { 'react-hooks': reactHooks },
    languageOptions: { globals: globals.browser },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
      // 글을 코드로 실행하는 길 — 빌드한 화면의 내용 보안 정책이 막는다
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      'no-script-url': 'error',
    },
  },
  {
    // HTTP 라이브러리 가져오기는 shared/api/client.ts만 — 다른 곳은 client가 만든 인스턴스를 받아 쓴다(시험은 예외)
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/shared/api/client.ts', 'src/**/*.test.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [{ name: 'axios', message: 'axios는 shared/api/client.ts에서만 가져온다.' }],
        },
      ],
      'no-restricted-globals': [
        'error',
        { name: 'fetch', message: 'HTTP 호출은 shared/api/client.ts의 client로 한다.' },
      ],
    },
  },
  {
    files: ['src/**/*.{js,jsx,mjs,cjs}'],
    rules: {
      'no-restricted-syntax': [
        'error',
        { selector: 'Program', message: '화면 코드는 TypeScript 파일(.ts·.tsx)로 쓴다.' },
      ],
    },
  },
);
