import { redirect } from 'next/navigation';
import { kindHref } from '@/lib/links';

// Website is the only Product Kind with Screens so far, so it is where the gallery opens. A Kind's page has
// no device mode (only a Product's page does), so nothing from the address is carried over.
export default async function HomePage() {
  redirect(kindHref('website'));
}
