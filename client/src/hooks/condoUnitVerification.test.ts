import assert from "node:assert/strict";
import test from "node:test";
import { QueryClient } from "@tanstack/react-query";
import { fetchCondoIdentity, uniquelyVerifiedUnit } from "./condoUnitVerification";

test("exact unique unit identity never drops prefixes, leading zeros, or duplicate PINs", () => {
  const options = [
    { unit: "02", pin: "17063230431004", address: "2024 W IOWA ST 02" },
    { unit: "UNITPH", pin: "17063230431005", address: "2024 W IOWA ST UNITPH" },
  ];
  assert.equal(uniquelyVerifiedUnit(options, "02")?.pin, options[0].pin);
  assert.equal(uniquelyVerifiedUnit(options, "2"), null);
  assert.equal(uniquelyVerifiedUnit(options, "PH"), null);
  assert.equal(uniquelyVerifiedUnit(options, "UNITPH")?.pin, options[1].pin);
  assert.equal(uniquelyVerifiedUnit([...options, { ...options[0], unit: "2" }], "02"), null);
  assert.equal(uniquelyVerifiedUnit([...options, { ...options[0], pin: "17063230431999" }], "02"), null);
});

test("a building-only result cannot silently authorize a typed or conflicting unit", async () => {
  const originalFetch = globalThis.fetch;
  try {
    for (const suffix of ["Unit 2", "Unit 2 Apt 3", "Apt #"]) {
      const requests: string[] = [];
      globalThis.fetch = async (_input, init) => {
        const address = JSON.parse(init?.body as string).address;
        requests.push(address);
        return new Response(JSON.stringify(requests.length === 1
          ? { applies: false }
          : { applies: true, error: "Unit not verified" }), { status: 200 });
      };
      const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
      const address = `2024 W Iowa St ${suffix}, Chicago, IL 60622`;
      const identity = await fetchCondoIdentity(client, address);
      assert.equal(identity.applies, true);
      assert.equal(requests.length, 2);
      assert.equal(requests[1], address);
      client.clear();
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});
