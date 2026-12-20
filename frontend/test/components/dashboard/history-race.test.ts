import { expect, it, vi } from "vitest";

const hook = vi.hoisted(() => ({
  states: [] as unknown[],
  index: 0,
  effects: [] as Array<() => (() => void) | void>,
}));
vi.mock("react", async (original) => {
  const actual = await original<typeof import("react")>();
  return {
    ...actual,
    useState(initial: unknown) {
      const index = hook.index++;
      if (index >= hook.states.length) hook.states[index] = initial;
      return [
        hook.states[index],
        (value: unknown) => {
          hook.states[index] = typeof value === "function" ? value(hook.states[index]) : value;
        },
      ];
    },
    useCallback: (fn: unknown) => fn,
    useEffect: (effect: () => (() => void) | void) => hook.effects.push(effect),
  };
});
import { useLichSu } from "@/components/dashboard/BoLocLichSu";

it("phản hồi cũ không ghi đè bộ lọc hiện tại", async () => {
  vi.useFakeTimers();
  try {
    let first!: (r: Response) => void;
    let second!: (r: Response) => void;
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            first = resolve;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            second = resolve;
          }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const Harness = () => {
      hook.index = 0;
      hook.effects = [];
      return useLichSu<{ total: number; truncated: boolean; rows: string[] }>("/api/sales/invoices", {}, 0);
    };
    const old = Harness();
    const cleanup = hook.effects[0]();
    await vi.advanceTimersByTimeAsync(250);
    old.doi({ chu: "new" });
    cleanup?.();
    const newRender = Harness();
    hook.effects[0]();
    await vi.advanceTimersByTimeAsync(250);
    expect(fetchMock.mock.calls[1][0]).toContain("q=new");

    second(Response.json({ total: 1, truncated: false, rows: ["new"] }));
    await vi.advanceTimersByTimeAsync(0);
    expect(Harness().data?.rows).toEqual(["new"]);
    first(Response.json({ total: 1, truncated: false, rows: ["old"] }));
    await vi.advanceTimersByTimeAsync(0);
    const final = Harness();
    expect(newRender.loc.chu).toBe("new");
    expect(final.loc.chu).toBe("new");
    expect(final.data?.rows).toEqual(["new"]);
  } finally {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});
