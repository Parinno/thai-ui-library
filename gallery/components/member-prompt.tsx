import Link from 'next/link';

// Stands where a member-only feature would be.
export default function MemberPrompt({ title, detail }: { title: string; detail?: string }) {
  return (
    <aside className="member-prompt">
      <div>
        <p className="member-prompt-title">{title}</p>
        {detail ? <p className="member-prompt-detail">{detail}</p> : null}
      </div>
      <Link href="/login" className="button">เข้าสู่ระบบ</Link>
    </aside>
  );
}
