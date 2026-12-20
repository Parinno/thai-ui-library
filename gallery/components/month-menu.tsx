import Link from 'next/link';
import { monthName } from '@/lib/words';
import Disclosure from './disclosure';

export default function MonthMenu({ month, months, hrefs }: { month: string; months: string[]; hrefs: Record<string, string> }) {
  return (
    <Disclosure className="month-menu" summary={monthName(month)}>
      {months.map((candidate) => (
        <li key={candidate}><Link href={hrefs[candidate]} aria-current={candidate === month ? 'true' : undefined}>{monthName(candidate)}</Link></li>
      ))}
    </Disclosure>
  );
}
