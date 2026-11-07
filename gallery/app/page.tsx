import { redirect } from 'next/navigation';
import { kindHref } from '@/lib/links';
import { readDevice } from '@/lib/device-mode';

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

// Website is the only Product Kind with Screens so far, so it is where the gallery opens.
export default async function HomePage({ searchParams }: Props) {
  redirect(kindHref('website', readDevice(await searchParams)));
}
