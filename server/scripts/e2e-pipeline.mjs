/* Tests the full namecard pipeline against the mock LLM:
 * settings -> import -> pending queue -> review data -> submit as contact. */
const BASE = "http://localhost:3001/api";
let cookie = "";

async function req(path, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  if (cookie) headers.Cookie = cookie;
  const res = await fetch(BASE + path, { ...opts, headers });
  for (const c of res.headers.getSetCookie?.() || []) cookie = c.split(";")[0];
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
  // login as the UI demo user so we can inspect the same data in the browser
  let r = await req("/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "demo@crm.local", password: "password123" }),
  });
  assert(r.status === 200, "login as demo user");

  // point settings at the mock LLM
  r = await req("/settings", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      llmBaseUrl: "http://localhost:3002/v1",
      llmApiKey: "sk-mock-key",
      llmModel: "mock-vision",
    }),
  });
  assert(r.status === 200 && r.body.settings.hasApiKey, "settings -> mock LLM");

  // import a namecard image (tiny PNG; mock LLM ignores content)
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
    "base64"
  );
  const fd = new FormData();
  fd.append("image", new Blob([png], { type: "image/png" }), "namecard.png");
  r = await req("/namecards/import", { method: "POST", body: fd });
  const nc = r.body?.namecard;
  assert(
    r.status === 201 && nc?.status === "pending" && nc?.ocrRaw?.values?.name === "Michael Chen",
    `import -> pending with OCR values (name=${nc?.ocrRaw?.values?.name})`
  );
  const namecardId = nc?.id;

  // pending count
  r = await req("/namecards/count?status=pending");
  assert(r.body?.count === 1, "pending count = 1");

  // submit as contact (simulates the review screen's Save button)
  const values = nc.ocrRaw.values;
  r = await req("/contacts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: values.name,
      title: values.title,
      company: values.company,
      email: values.email,
      phone: values.phone,
      mobile: values.mobile,
      address: values.address,
      website: values.website,
      notes: values.notes,
      tags: [],
      custom: {},
      source: "namecard",
      namecardId,
    }),
  });
  assert(r.status === 201 && r.body?.contact?.name === "Michael Chen", "submit -> contact created");
  const contactId = r.body?.contact?.id;

  // namecard should now be approved + linked
  r = await req(`/namecards/${namecardId}`);
  assert(
    r.body?.namecard?.status === "approved" && r.body?.namecard?.contactId === contactId,
    "namecard approved + linked to contact"
  );

  // double-submit must be rejected
  r = await req("/contacts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Dup",
      source: "namecard",
      namecardId,
    }),
  });
  assert(r.status === 409, "double-submit rejected (409)");

  // settings test endpoint against mock
  r = await req("/settings/test", { method: "POST" });
  assert(r.status === 200 && r.body?.ok === true, "settings/test OK against mock LLM");

  console.log(`\nContact id for browser check: ${contactId}`);
  console.log(process.exitCode ? "\nSOME TESTS FAILED" : "\nALL PIPELINE TESTS PASSED");
})().catch((err) => {
  console.error("Test runner error:", err);
  process.exit(1);
});