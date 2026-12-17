import Link from "next/link";

export function LogoMark({ className = "size-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <defs>
        <linearGradient id="c4y-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8b5cf6" />
          <stop offset="1" stopColor="#f472b6" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill="url(#c4y-g)" />
      <rect x="7" y="9" width="11" height="14" rx="2.5" fill="white" fillOpacity="0.35" />
      <rect x="15" y="7" width="10" height="18" rx="2.5" fill="white" />
      <path d="M18.5 13.2v5.6l4.4-2.8-4.4-2.8Z" fill="#7c3aed" />
    </svg>
  );
}

export function Logo({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="flex items-center gap-2 font-semibold tracking-tight">
      <LogoMark />
      <span>
        Content<span className="text-gradient">4You</span>
      </span>
    </Link>
  );
}
