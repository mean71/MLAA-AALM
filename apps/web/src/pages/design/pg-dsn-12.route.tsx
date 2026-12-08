import { useParams } from 'react-router';
import { ScreenDesignPage } from '../../features/design';

/** 화면 상세 설계 */
export default function ScreenDesignRoute() {
  const { projectId = '', screenId = '' } = useParams();
  return <ScreenDesignPage key={screenId} projectId={projectId} screenId={screenId} />;
}
