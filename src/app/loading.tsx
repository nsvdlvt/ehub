import { WorkspaceSkeleton } from "@/components/shared/loading-skeleton";

export default function RootLoading() {
  return (
    <div className="mx-auto max-w-7xl p-6">
      <WorkspaceSkeleton />
    </div>
  );
}
