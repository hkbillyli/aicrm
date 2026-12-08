/* Quick end-to-end API smoke test against the local dev server. */
const BASE = "http://localhost:3001/api";

let cookie = "";

async function req(path, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  if (cookie) headers.Cookie = cookie;
  const res = await fetch(BASE + path, { ...opts, headers });
  const setCookie = res.headers.getSetCookie?.() || [];
  for (const c of setCookie) cookie = c.split(";")[0];
  const text = await res.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  return { status: res.status, body };
}

function assert(cond, label) {
  console.log(`${cond ? "PASS" : "FAIL"}  ${label}`);
  if (!cond) process.exitCode = 1;
}

(async () => {
  // health
  let r = await req("/health");
  assert(r.status === 200 && r.body.ok === true, "health check");

  // register (ignore conflict if already exists)
  const email = `e2e-${Date.now()}@example.com`;
  r = await req("/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "E2E User", email, password: "password123" }),
  });
  assert(r.status === 201 && r.body.user?.email === email, "register");

  // me
  r = await req("/auth/me");
  assert(r.status === 200 && r.body.user?.email === email, "me");

  // settings auto-created with 9 default fields
  r = await req("/settings");
  assert(r.status === 200 && r.body.settings?.fields?.length === 9, "default settings (9 fields)");

  // update settings: LLM config + custom field
  r = await req("/settings", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      llmBaseUrl: "https://api.example.com/v1",
      llmApiKey: "sk-test-1234567890abcd",
      llmModel: "test-vl",
    }),
  });
  assert(
    r.status === 200 &&
      r.body.settings.hasApiKey === true &&
      r.body.settings.apiKeyMasked === "****abcd" &&
      r.body.settings.llmBaseUrl === "https://api.example.com/v1",
    "settings update + key masking"
  );

  // create contact with custom field value
  r = await req("/contacts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Alice Smith",
      company: "Acme Corp",
      email: "alice@acme.com",
      tags: ["VIP"],
      custom: { wechat: "alice_wx" },
    }),
  });
  const contactId = r.body?.contact?.id;
  assert(r.status === 201 && !!contactId, "create contact");

  // search
  r = await req("/contacts?q=acme");
  assert(r.status === 200 && r.body.total === 1, "search contacts");

  // update
  r = await req(`/contacts/${contactId}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Alice Smith", company: "Acme2" }),
  });
  assert(r.status === 200 && r.body.contact.company === "Acme2", "update contact");

  // import namecard (LLM endpoint unreachable -> status error, retryable)
  const pngBytes = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
    "base64"
  );
  const fd = new FormData();
  fd.append("image", new Blob([pngBytes], { type: "image/png" }), "test.png");
  r = await req("/namecards/import", { method: "POST", body: fd });
  assert(
    r.status === 201 && r.body.namecard?.status === "error" && !!r.body.namecard?.ocrError,
    `import namecard -> error state (${r.body?.namecard?.ocrError?.slice(0, 60)})`
  );
  const namecardId = r.body?.namecard?.id;

  // queue list + count
  r = await req("/namecards?status=error");
  assert(r.status === 200 && r.body.items.length === 1, "error queue list");
  r = await req("/namecards/count?status=pending");
  assert(r.status === 200 && r.body.count === 0, "pending count");

  // image serving
  r = await req(`/namecards/${namecardId}/image`);
  assert(r.status === 200, "namecard image served");

  // retry (still unreachable)
  r = await req(`/namecards/${namecardId}/retry`, { method: "POST" });
  assert(r.status === 502 && r.body.namecard?.status === "error", "retry -> still error");

  // delete namecard
  r = await req(`/namecards/${namecardId}`, { method: "DELETE" });
  assert(r.status === 200 && r.body.ok === true, "discard namecard");

  // delete contact
  r = await req(`/contacts/${contactId}`, { method: "DELETE" });
  assert(r.status === 200, "delete contact");

  // auth enforcement
  const savedCookie = cookie;
  cookie = "";
  r = await req("/contacts");
  assert(r.status === 401, "unauthenticated request rejected");
  cookie = savedCookie;

  // validation error
  r = await req("/contacts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "" }),
  });
  assert(r.status === 400 && r.body.error?.code === "VALIDATION_ERROR", "validation error");

  console.log(process.exitCode ? "\nSOME TESTS FAILED" : "\nALL TESTS PASSED");
})().catch((err) => {
  console.error("Test runner error:", err);
  process.exit(1);
});