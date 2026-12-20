import Link from 'next/link';
import { count } from '@/lib/words';
import Disclosure from './disclosure';
import { TreeIcon } from './icons';

export type FilterOption = { label: string; href: string; isCurrent: boolean; count?: number };

export default function FilterGroup({ label, options }: { label: string; options: FilterOption[] }) {
  const [all, ...choices] = options;
  const selected = choices.find(option => option.isCurrent);
  return (
    <div className="filter-group" role="group" aria-label={label}>
      <Disclosure className="filter-menu" summary={<><TreeIcon name="group" />{label}</>}>
        {options.map(option => (
          <li key={option.href}>
            <Link href={option.href} className="filter-option" aria-current={option.isCurrent ? 'true' : undefined} scroll={false} replace>
              {option.label}
              {option.count !== undefined ? <span className="filter-count">{count(option.count)}</span> : null}
            </Link>
          </li>
        ))}
      </Disclosure>
      {selected ? (
        <Link className="filter-clear" href={all.href} replace scroll={false} aria-label={`Clear ${selected.label} filter`}>
          <span>{selected.label}</span><span aria-hidden="true">×</span>
        </Link>
      ) : null}
    </div>
  );
}
