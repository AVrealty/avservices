import { useLocation } from "react-router-dom";
import { LoadingProgress } from "./LoadingProgress";

const block = "rounded bg-slate-200/70 motion-safe:animate-pulse";
export function SectionLoadingSkeleton({ label = "Loading settings…" }: { label?: string }) {
  return (
    <div role="status" aria-label={label} aria-busy="true" className="space-y-5 p-5">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className="space-y-5">
        <div className={`${block} h-4 w-1/3`} />
        <div className="grid gap-5 sm:grid-cols-2">
          <div className={`${block} h-12`} />
          <div className={`${block} h-12`} />
        </div>
        <div className={`${block} h-10 w-28`} />
      </div>
    </div>
  );
}
function Lines() {
  return (
    <div className="space-y-3">
      <div className={`${block} h-4 w-2/5`} />
      <div className={`${block} h-3 w-3/4`} />
      <div className={`${block} h-3 w-1/2`} />
    </div>
  );
}
export function PageLoadingSkeleton({ label = "Loading page…" }: { label?: string }) {
  const { pathname } = useLocation();
  const profile = pathname.endsWith("/profile");
  const calendar = /\/(appointments|calendar|schedule)$/.test(pathname);
  return (
    <div role="status" aria-label={label} aria-busy="true">
      <span className="sr-only">{label}</span>
      <LoadingProgress label={label} announce={false} />
      <div
        aria-hidden="true"
        className={`grid gap-6 ${profile ? "lg:grid-cols-[200px_minmax(0,1fr)]" : calendar ? "lg:grid-cols-[minmax(0,1fr)_300px]" : ""}`}
      >
        {profile && (
          <div className="space-y-6 self-start rounded-xl border border-line bg-white p-6">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className={`${block} h-4 w-full`} />
            ))}
          </div>
        )}
        <div className="space-y-5">
          <div className="rounded-xl border border-line bg-white p-6 sm:p-8">
            {profile ? (
              <>
                <div className="mb-8 flex items-center gap-4">
                  <div className={`${block} size-12 rounded-full`} />
                  <div className="flex-1">
                    <Lines />
                  </div>
                </div>
                <div className="grid gap-6 border-t border-line pt-6 sm:grid-cols-2">
                  {[0, 1, 2].map((i) => (
                    <div className="space-y-3" key={i}>
                      <div className={`${block} h-3 w-24`} />
                      <div className={`${block} h-12 w-full`} />
                    </div>
                  ))}
                </div>
                <div className={`${block} mt-6 h-11 w-32`} />
                <div className="mt-8 border-t border-line pt-6">
                  <Lines />
                  <div className={`${block} mt-5 h-12 w-full`} />
                </div>
              </>
            ) : calendar ? (
              <>
                <div className="mb-6 flex justify-between gap-5">
                  <div className={`${block} h-7 w-40`} />
                  <div className={`${block} h-9 w-32`} />
                </div>
                <div className="grid grid-cols-7 gap-px bg-line">
                  {Array.from({ length: 35 }, (_, i) => (
                    <div key={i} className="h-20 bg-white p-3 sm:h-24">
                      <div className={`${block} h-3 w-4`} />
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="space-y-7">
                {[0, 1, 2].map((i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between gap-8 border-b border-line py-5 last:border-0"
                  >
                    <div className="flex-1">
                      <Lines />
                    </div>
                    <div className={`${block} h-9 w-24`} />
                  </div>
                ))}
              </div>
            )}
          </div>
          {profile &&
            [0, 1, 2].map((i) => (
              <div className="rounded-xl border border-line bg-white p-6" key={i}>
                <Lines />
              </div>
            ))}
        </div>
        {calendar && (
          <div className="self-start rounded-xl border border-line bg-white p-6">
            <Lines />
            <div className={`${block} mt-6 h-24 w-full`} />
          </div>
        )}
      </div>
    </div>
  );
}
