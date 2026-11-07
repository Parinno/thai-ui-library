import type { Metadata } from 'next';
import Link from 'next/link';
import ScreenGrid from '@/components/screen-grid';
import PublicLimit from '@/components/public-limit';
import { ACCESS, orNotFound, query } from '@/lib/library';
import { applyFlavorFilters, flavorHref, flavorSample, readFlavorFilters, type FlavorFilters } from '@/lib/browse-context';
import { flavorTitle, viewportLabel } from '@/lib/words';

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const flavor = orNotFound(() => query.getFlavor({ access: ACCESS, id }));
  return {
    title: `${flavorTitle(flavor)} — ตัวอย่างหน้าจอ UI ไทย`,
    description: `ตัวอย่าง${flavorTitle(flavor)}จากผลิตภัณฑ์ดิจิทัลไทย ${flavor.screenCount.toLocaleString('th-TH')} หน้าจอในคลัง`,
    // Filtered views repeat the same Screens; point search engines at the plain page.
    alternates: { canonical: flavorHref(id) },
  };
}

type Option = { label: string; count: number; filters: FlavorFilters; isCurrent: boolean };

function FilterGroup({ label, options, flavorId }: { label: string; options: Option[]; flavorId: string }) {
  return (
    <div className="filter-group" role="group" aria-label={label}>
      <span className="filter-label" aria-hidden="true">{label}</span>
      <ul className="filter-options">
        {options.map((option) => (
          <li key={option.label}>
            <Link
              href={flavorHref(flavorId, option.filters)}
              className="filter-option"
              aria-current={option.isCurrent ? 'true' : undefined}
              scroll={false}
              replace
            >
              {option.label}
              <span className="filter-count">{option.count.toLocaleString('th-TH')}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default async function FlavorPage({ params, searchParams }: Props) {
  const { id } = await params;
  const flavor = orNotFound(() => query.getFlavor({ access: ACCESS, id }));
  const filters = readFlavorFilters(await searchParams);
  const { total, results: sample } = flavorSample(id);
  const shown = applyFlavorFilters(sample, filters);
  const isFiltered = filters.device !== undefined || filters.product !== undefined;

  // Options come from the public sample, each counted with the other filter still applied.
  const devices = (['desktop', 'mobile'] as const).filter((device) => sample.some((screen) => screen.viewport === device));
  const deviceOptions: Option[] = [
    { label: 'ทั้งหมด', count: applyFlavorFilters(sample, { product: filters.product }).length, filters: { product: filters.product }, isCurrent: !filters.device },
    ...devices.map((device) => ({
      label: viewportLabel[device],
      count: applyFlavorFilters(sample, { ...filters, device }).length,
      filters: { ...filters, device },
      isCurrent: filters.device === device,
    })),
  ];
  const productIds = [...new Set(sample.map((screen) => screen.product))];
  const productOptions: Option[] = [
    { label: 'ทั้งหมด', count: applyFlavorFilters(sample, { device: filters.device }).length, filters: { device: filters.device }, isCurrent: !filters.product },
    ...productIds.map((productId) => ({
      label: query.getProduct({ access: ACCESS, id: productId }).name,
      count: applyFlavorFilters(sample, { ...filters, product: productId }).length,
      filters: { ...filters, product: productId },
      isCurrent: filters.product === productId,
    })),
  ];

  return (
    <div className="wrap page">
      <nav aria-label="เส้นทาง" className="breadcrumb">
        <Link href="/flavors">ประเภทหน้า</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{flavorTitle(flavor)}</span>
      </nav>
      <header className="page-head">
        <h1>{flavorTitle(flavor)}</h1>
        {flavor.nameTh ? <p className="page-alt" lang="en">{flavor.name}</p> : null}
        <p className="page-lead">{total.toLocaleString('th-TH')} หน้าจอในคลัง</p>
      </header>

      {devices.length > 1 || productIds.length > 1 ? (
        <section className="filters" aria-label="กรองหน้าจอ">
          {devices.length > 1 ? <FilterGroup label="อุปกรณ์" options={deviceOptions} flavorId={id} /> : null}
          {productIds.length > 1 ? <FilterGroup label="ผลิตภัณฑ์" options={productOptions} flavorId={id} /> : null}
        </section>
      ) : null}

      <div className="results-bar">
        <p aria-live="polite">
          {isFiltered
            ? `${shown.length.toLocaleString('th-TH')} จาก ${sample.length.toLocaleString('th-TH')} หน้าจอ`
            : `${sample.length.toLocaleString('th-TH')} หน้าจอ`}
        </p>
        {isFiltered ? <Link href={flavorHref(id)} className="text-link" scroll={false} replace>ล้างตัวกรอง</Link> : null}
      </div>

      {shown.length === 0 ? (
        <div className="empty">
          <p>ไม่มีหน้าจอที่ตรงกับตัวกรองนี้</p>
          <Link href={flavorHref(id)} className="button button-quiet" scroll={false} replace>ล้างตัวกรอง</Link>
        </div>
      ) : (
        <ScreenGrid screens={shown} context={{ kind: 'flavor', flavorId: id, filters }} />
      )}

      {total > sample.length ? (
        <PublicLimit
          title={`ตัวอย่างสาธารณะ ${sample.length.toLocaleString('th-TH')} จาก ${total.toLocaleString('th-TH')} หน้าจอ`}
          detail="ส่วนที่เหลือสำหรับสมาชิก ซึ่งยังไม่เปิดให้บริการ"
        />
      ) : null}
    </div>
  );
}
