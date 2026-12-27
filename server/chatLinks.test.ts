import test from "node:test";
import assert from "node:assert/strict";
import { keepWorkingLinks, officialLink } from "./chatLinks";

test("only government pages over https are opened", () => {
  assert.ok(officialLink("https://www.chicago.gov/city/en/depts/dcd.html"));
  for (const bad of ["http://www.chicago.gov/", "https://chicago.gov.example.com/", "https://localhost/", "https://10.0.0.1/", "https://chicago.gov:8080/", "https://user@chicago.gov/", "javascript:alert(1)", "not a link"]) assert.equal(officialLink(bad), null, bad);
});

test("a link that does not open is taken out and the rest of the answer stays", async () => {
  const text = `:::report cite="TIF field"\nIn a TIF.\n\n:::outside source="City of Chicago" url="https://www.chicago.gov/good"\nA.\n\n:::outside source="City" url="https://www.chicago.gov/gone"\nB.\n\n:::outside source="A blog" url="https://blog.example.com/x"\nC.\n\n:::outside source="General knowledge"\nD.`;
  const asked: string[] = [];
  const out = await keepWorkingLinks(text, async (url) => { asked.push(url.pathname); if (url.pathname === "/gone") throw new Error("timed out"); return true; });
  assert.equal(out, text.replace(' url="https://www.chicago.gov/gone"', "").replace(' url="https://blog.example.com/x"', ""));
  assert.deepEqual(asked.sort(), ["/gone", "/good"]);
  assert.equal(await keepWorkingLinks("No links here."), "No links here.");
});
