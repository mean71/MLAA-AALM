import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DocText, parseDoc } from './doc-text';

const SAMPLE = `**제1조 (목적)** 이 약관은 서비스 이용 조건을 정합니다.
문의: ask@example.test

**1. 처리하는 개인정보**

| 언제 | 항목 | 필수 · 선택 |
|---|---|---|
| 가입 | 이메일 주소 | 필수 |
| 선택 동의 | 소식 메일 | 선택 |

- 첫째 목록
- 둘째 목록

<script>alert(1)</script>`;

describe('parseDoc', () => {
  it('빈 줄로 문단을 가르고 표 · 목록을 알아본다', () => {
    const blocks = parseDoc(SAMPLE);
    expect(blocks.map((b) => b.kind)).toEqual([
      'paragraph',
      'paragraph',
      'table',
      'list',
      'paragraph',
    ]);
    const table = blocks[2];
    expect(table).toEqual({
      kind: 'table',
      head: ['언제', '항목', '필수 · 선택'],
      rows: [
        ['가입', '이메일 주소', '필수'],
        ['선택 동의', '소식 메일', '선택'],
      ],
    });
  });

  it('줄바꿈 글(CRLF)도 같게 읽고 머리 없는 표도 받는다', () => {
    expect(parseDoc('| a | b |\r\n| c | d |')).toEqual([
      {
        kind: 'table',
        head: null,
        rows: [
          ['a', 'b'],
          ['c', 'd'],
        ],
      },
    ]);
  });
});

describe('DocText', () => {
  it('굵게 · 표 · 목록을 그리고 HTML은 글자 그대로 둔다', () => {
    const { container } = render(<DocText text={SAMPLE} />);
    expect(screen.getByText('제1조 (목적)').tagName).toBe('STRONG');
    const table = screen.getByRole('table');
    expect(within(table).getAllByRole('columnheader')).toHaveLength(3);
    expect(within(table).getAllByRole('row')).toHaveLength(3);
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(container.querySelector('script')).toBeNull();
    expect(screen.getByText('<script>alert(1)</script>')).toBeInTheDocument();
  });
});
