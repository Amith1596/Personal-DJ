import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Personal DJ Studio' };

export default function StudioPage() {
  return (
    <main className="mx-auto max-w-3xl p-10">
      <h1 className="text-2xl font-semibold">Personal DJ Studio</h1>
      <p className="mt-2">Build a DJ set on a timeline, with every song opened into its parts. In progress.</p>
    </main>
  );
}
