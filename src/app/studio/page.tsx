import type { Metadata } from 'next';
import { Studio } from '@/studio/ui/Studio';

export const metadata: Metadata = { title: 'Personal DJ Studio' };

export default function StudioPage() {
  return <Studio />;
}
