// States what a signed-out visitor sees and what is held back. Membership is not open yet,
// so this offers no sign-in action.
export default function PublicLimit({ title, detail }: { title: string; detail?: string }) {
  return (
    <aside className="public-limit" aria-label="Public sample">
      <p className="public-limit-title">{title}</p>
      {detail ? <p className="public-limit-detail">{detail}</p> : null}
    </aside>
  );
}
