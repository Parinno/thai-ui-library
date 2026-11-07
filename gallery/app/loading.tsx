export default function Loading() {
  return (
    <div className="wrap page" role="status" aria-label="กำลังโหลด">
      <div className="skeleton skeleton-title" />
      <div className="screen-grid">
        {Array.from({ length: 8 }, (_, index) => <div key={index} className="skeleton skeleton-card" />)}
      </div>
    </div>
  );
}
