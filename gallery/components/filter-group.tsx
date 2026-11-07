import Link from 'next/link';
import SelectedInView from './selected-in-view';
import { count } from '@/lib/words';

export type FilterOption = { label: string; href: string; isCurrent: boolean; count?: number };

// One row of options. On phones it scrolls sideways instead of wrapping, so it stays one line tall.
export default function FilterGroup({ label, options }: { label: string; options: FilterOption[] }) {
  return (
    <div className="filter-group" role="group" aria-label={label}>
      <span className="filter-label" aria-hidden="true">{label}</span>
      <ul className="filter-options">
        {options.map((option) => (
          <li key={option.label}>
            <Link
              href={option.href}
              className="filter-option"
              aria-current={option.isCurrent ? 'true' : undefined}
              scroll={false}
              replace
            >
              {option.label}
              {option.count !== undefined ? <span className="filter-count">{count(option.count)}</span> : null}
            </Link>
          </li>
        ))}
      </ul>
      <SelectedInView selected={options.find((option) => option.isCurrent)?.label ?? ''} />
    </div>
  );
}
