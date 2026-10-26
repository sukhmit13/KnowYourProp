import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import React from "react";
import { renderToString } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useZbaCitySummary } from "../hooks/use-runs";

const pageSource = readFileSync(new URL("../pages/RunDetail.tsx", import.meta.url), "utf8");

// Evaluate the actual page gates without mounting the full, authenticated report.
function pageGate(name: string, parameter: string, value: unknown) {
  const expression = pageSource.match(new RegExp(`const ${name} = ([^\\n]+);`))?.[1];
  assert.ok(expression, `missing ${name} gate`);
  return new Function(parameter, `return (${expression});`)(value);
}

test("missing or PD-specific compatibility produces false, never null", () => {
  for (const compatibility of [null, undefined, { permission: "permitted" }]) {
    assert.equal(pageGate("requiresZoningChange", "effectiveCompatibility", compatibility), false);
  }
  for (const permission of ["special_use", "not_permitted"]) {
    assert.equal(pageGate("requiresZoningChange", "effectiveCompatibility", { permission }), true);
  }
});

test("citywide context stays disabled until the ward summary is available", () => {
  for (const summary of [null, undefined, { totalCases: 10, totalRepresentatives: 3 }]) {
    assert.equal(pageGate("showCitywideContext", "zbaWardData", summary), false);
  }
  for (const summary of [{ totalCases: 9, totalRepresentatives: 3 }, { totalCases: 10, totalRepresentatives: 2 }]) {
    assert.equal(pageGate("showCitywideContext", "zbaWardData", summary), true);
  }
});

test("the real query hook renders safely with null, booleans, and default enablement", () => {
  for (const enabled of [null, false, true, undefined]) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    function Probe() {
      const result = useZbaCitySummary(enabled as boolean | undefined);
      return React.createElement("span", null, String(result.isLoading));
    }
    try {
      const html = renderToString(React.createElement(QueryClientProvider, { client },
        React.createElement(Probe)));
      assert.equal(html, `<span>${enabled === true || enabled === undefined}</span>`);
    } finally {
      client.clear();
    }
  }
});
