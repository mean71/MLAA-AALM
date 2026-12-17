import { useSearchParams } from 'react-router';

import { SelectField } from '../../../shared/ui/base/select-field';

/** 문서 탭의 「구성」 — 처음은 데이터베이스 설계서, 물리 장만 빨리 넘길 때 테이블 정의서. 고른 것은 주소에 남는다 */
export function DocumentPicker() {
  const [search, setSearch] = useSearchParams();
  return (
    <div className="print:hidden">
      <SelectField
        label="구성"
        value={search.get('form') === 'table-spec' ? 'table-spec' : ''}
        onChange={(event) => {
          const next = new URLSearchParams(search);
          if (event.target.value) next.set('form', event.target.value);
          else next.delete('form');
          setSearch(next, { replace: true });
        }}
      >
        <option value="">데이터베이스 설계서</option>
        <option value="table-spec">테이블 정의서</option>
      </SelectField>
    </div>
  );
}
