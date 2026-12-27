import Link from 'next/link';

const PAGES = [['/', 'Quick mix'], ['/manual', 'Manual mix'], ['/studio', 'Studio']] as const;

/** Links between the three ways to mix. */
export default function SiteNav({ here }: { here: (typeof PAGES)[number][0] }) {
  return (
    <nav aria-label="Pages" className="flex gap-1 text-sm">
      {PAGES.map(([href, name]) => (
        <Link key={href} href={href} aria-current={href === here ? 'page' : undefined}
          className={`rounded-md px-3 py-1.5 ${href === here ? 'bg-[var(--bg-input)] text-[var(--text-primary)]' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}`}>
          {name}
        </Link>
      ))}
    </nav>
  );
}
