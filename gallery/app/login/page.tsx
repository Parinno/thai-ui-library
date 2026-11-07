import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Sign in',
  description: 'Member sign-in for Thai UI Library',
};

export default function LoginPage() {
  return (
    <div className="wrap page prose">
      <header className="page-head">
        <h1>Sign in</h1>
      </header>
      <p className="notice">Membership is not open yet.</p>
    </div>
  );
}
