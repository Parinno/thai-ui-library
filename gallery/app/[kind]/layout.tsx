import { KindSections } from '@/components/kind-nav';
import { kindOrNotFound } from '@/lib/kind-route';

export default async function KindLayout({ params, children }: { params: Promise<{ kind: string }>; children: React.ReactNode }) {
  const kind = kindOrNotFound((await params).kind);
  return (
    <>
      <KindSections kind={kind} />
      {children}
    </>
  );
}
