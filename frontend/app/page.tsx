import { Workspace } from '@/components/workspace/Workspace';
import { WorkspaceProvider } from '@/lib/store';

export default function Page() {
  return (
    <WorkspaceProvider>
      <Workspace />
    </WorkspaceProvider>
  );
}
