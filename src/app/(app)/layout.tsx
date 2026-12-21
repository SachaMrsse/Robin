import { PageFade } from "@/components/motion/fade-in";
import { Sidebar } from "@/components/layout/sidebar";
import { requireUser } from "@/lib/auth/session";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <Sidebar userName={user.name || user.email} userEmail={user.email} userImage={user.image} />
      {/* The page sits on a sheet of paper, a step above the desk the sidebar lies on. */}
      <main className="min-w-0 flex-1 overflow-x-clip bg-surface/60 px-4 py-6 ring-border/50 md:my-3 md:mr-3 md:rounded-3xl md:px-12 md:py-11 md:ring-1">
        <div className="mx-auto max-w-6xl">
          <PageFade>{children}</PageFade>
        </div>
      </main>
    </div>
  );
}
