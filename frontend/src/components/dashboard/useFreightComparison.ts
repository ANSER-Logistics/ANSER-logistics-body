import { useRef, useState } from "react";
import type { BrainRateComparison } from "@/server/brain";

export function useFreightComparison() {
  const [kq, setKq] = useState<BrainRateComparison | null>(null);
  const revision = useRef(0);
  function clearComparison() {
    revision.current++;
    setKq(null);
  }
  function startComparison() {
    clearComparison();
    const id = revision.current;
    const isCurrent = () => revision.current === id;
    return {
      isCurrent,
      complete(result: BrainRateComparison) {
        if (isCurrent()) setKq(result);
      },
    };
  }
  return { kq, clearComparison, startComparison };
}
