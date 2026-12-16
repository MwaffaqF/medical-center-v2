// A template re-mounts on every page change, so each page glides in (no motion under reduced motion).
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="page-enter flex flex-1 flex-col gap-6">{children}</div>;
}
