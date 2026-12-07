import { useParams } from 'react-router';
import { TableDetailPage } from '../../features/design/data';

/** 테이블 상세 */
export default function TableDetailRoute() {
  const { projectId = '', tableId = '' } = useParams();
  return <TableDetailPage key={tableId} projectId={projectId} tableId={tableId} />;
}
