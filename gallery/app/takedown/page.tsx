import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Request removal',
  description: 'How to ask for a product\'s Screens to be removed from Thai UI Library',
};

export default function TakedownPage() {
  return (
    <div className="wrap page prose">
      <header className="page-head">
        <h1>Request removal</h1>
      </header>
      <p className="notice">The removal request form is not open yet.</p>
    </div>
  );
}
