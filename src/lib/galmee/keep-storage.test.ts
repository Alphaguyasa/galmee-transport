import { expect, it, vi } from "vitest";
import { askToKeep } from "./keep-storage";

it("asks once to keep what waits on the phone, and a refusal or an old browser does no harm", async () => {
  askToKeep(undefined);
  askToKeep({} as StorageManager);
  const persist = vi.fn(() => Promise.reject(new Error("no")));
  askToKeep({ persist });
  askToKeep({ persist });
  await Promise.resolve();
  expect(persist).toHaveBeenCalledTimes(1);
});
