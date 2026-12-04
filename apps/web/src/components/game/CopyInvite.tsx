"use client";

import { Check, Link2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";

export function CopyInvite({ code, label = "Copy invite" }: { code: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    await navigator.clipboard.writeText(`${window.location.origin}/room/${code}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <Button variant="secondary" size="sm" onClick={copy}>
      {copied ? <Check className="size-4 text-sun" /> : <Link2 className="size-4" />}
      {copied ? "Copied!" : label}
    </Button>
  );
}
