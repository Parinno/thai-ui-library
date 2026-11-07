import { libraryInfo } from '@/lib/library';

export default function SampleStrip() {
  if (!libraryInfo().sample) return null;
  return (
    <aside className="sample-strip" aria-label="Sample data">
      <p className="wrap">
        <strong>Sample data</strong>
        <span>These Screens come from a trial capture, not the full library.</span>
      </p>
    </aside>
  );
}
