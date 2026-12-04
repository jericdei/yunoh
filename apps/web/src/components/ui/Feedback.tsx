import { LoaderCircle } from "lucide-react";
import type { ReactNode } from "react";

export function Spinner() {
  return <LoaderCircle className="mx-auto size-8 animate-spin text-sun" />;
}

export function FullScreenMessage({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center p-6 text-center">
      <div className="animate-pop-in space-y-4">
        <h1 className="font-display text-3xl font-bold">{title}</h1>
        {children}
      </div>
    </main>
  );
}
