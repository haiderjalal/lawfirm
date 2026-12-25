/** Re-mounts on every navigation, so each page gets a short, subtle entrance animation. */
export default function AppTemplate({ children }: { children: React.ReactNode }) {
  return <div className="page-enter">{children}</div>;
}
