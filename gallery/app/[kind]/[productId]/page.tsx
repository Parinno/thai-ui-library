import { redirect } from 'next/navigation';
import { ACCESS, openLibrary, orNotFound, query } from '@/lib/library';
import { readDevice } from '@/lib/device-mode';
import { kindOrNotFound } from '@/lib/kind-route';
import { productHref } from '@/lib/links';

type Props = {
  params: Promise<{ kind: string; productId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

// A Product with no month in the address opens at its latest capture month.
export default async function ProductLatestPage({ params, searchParams }: Props) {
  const { kind: kindName, productId: encodedId } = await params;
  const kind = kindOrNotFound(kindName);
  const productId = decodeURIComponent(encodedId);
  await openLibrary();
  const [latest] = orNotFound(() => query.listProductMonths({ access: ACCESS, id: productId, kind }));
  redirect(productHref(kind, productId, readDevice(await searchParams), latest));
}
