"use client";

import { useState } from "react";
import LegalUpdatesPanel from "@/components/dashboard/LegalUpdatesPanel";
import ObligationsPanel from "@/components/dashboard/ObligationsPanel";

const TAB = [
  ["han", "Hạn sắp tới"],
  ["vanban", "Văn bản mới"],
] as const;

export default function LegalTabs() {
  const [tab, setTab] = useState<(typeof TAB)[number][0]>("han");
  return (
    <div className="space-y-5">
      <div role="tablist" className="flex gap-2 border-b border-white/[0.08]">
        {TAB.map(([ma, nhan]) => (
          <button
            key={ma}
            type="button"
            role="tab"
            aria-selected={tab === ma}
            onClick={() => setTab(ma)}
            className={`px-4 py-2.5 text-sm font-semibold transition-colors ${
              tab === ma ? "border-b-2 border-sky-500 text-white" : "text-zinc-500 hover:text-zinc-300"
            }`}
          >
            {nhan}
          </button>
        ))}
      </div>
      {tab === "han" ? <ObligationsPanel /> : <LegalUpdatesPanel />}
    </div>
  );
}
