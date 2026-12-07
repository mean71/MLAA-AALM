import { useParams } from 'react-router';
import { InterfacesPage } from '../../features/design';

/** 인터페이스 설계 */
export default function InterfacesRoute() {
  const { projectId = '' } = useParams();
  return <InterfacesPage key={projectId} projectId={projectId} />;
}
