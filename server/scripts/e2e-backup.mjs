/* E2E test for the backup export/import feature.
 * 1. export demo user's data -> zip
 * 2. inspect zip contents (manifest + images)
 * 3. register a fresh user, import the zip -> all records created
 * 4. verify restored contact fields + namecard image bytes match
 * 5. re-import as the same user -> everything "updated", nothing duplicated
 * 6. import a non-backup zip -> 400 */
import fs from "fs";
import { unzipSync, zipSync, strToU8 } from "fflate";

const BASE = "http://localhost:3001/api";
const TMP = "C:/Users/billylili/AppData/Local/Temp/opencode/crm-backup-test.zip";

let cookie = "";
async function req(path, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  if (cookie) headers.Cookie = cookie;
  const res = await fetch(BASE + path, { ...opts, headers });
  for (const c of res.headers.getSetCookie?.() || []) cookie = c.split(";")[0];
  const ct = res.headers.get("content-type") || "";
  const body = ct.includes("json") ? await res.json().catch(() => null) : await res.arrayBuffer();
  return { status: res.status, headers: res.headers, body };
}
function assert(cond, label) {
  console.log(`${cond ? "PASS" : "FAIL"}  ${label}`);
  if (!cond) process.exitCode = 1;
}

(async () => {
  // login as demo user (has contacts + namecards)
  let r = await req("/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "demo@crm.local", password: "password123" }),
  });
  assert(r.status === 200, "login as demo user");

  // export
  r = await req("/backup/export");
  assert(r.status === 200, "export returns 200");
  assert(
    (r.headers.get("content-type") || "").includes("zip") &&
      /attachment; filename="crm-backup-\d{4}-\d{2}-\d{2}\.zip"/.test(
        r.headers.get("content-disposition") || ""
      ),
    "export has zip content-type + attachment filename"
  );
  fs.writeFileSync(TMP, Buffer.from(r.body));
  const zipBytes = new Uint8Array(r.body);

  // inspect the archive
  const unzipped = unzipSync(zipBytes);
  const manifest = JSON.parse(new TextDecoder().decode(unzipped["backup.json"]));
  assert(manifest.app === "contact-crm" && manifest.version === 1, "manifest app/version");
  assert(
    manifest.contacts.length > 0 && Array.isArray(manifest.namecards),
    `manifest has ${manifest.contacts.length} contacts, ${manifest.namecards.length} namecards`
  );
  const imageEntries = Object.keys(unzipped).filter((k) => k.startsWith("images/"));
  assert(
    imageEntries.length === manifest.namecards.filter((n) => !manifest.missingImages.includes(n.filePath)).length,
    `archive contains ${imageEntries.length} image file(s)`
  );
  // every namecard row carries the fields we restore from
  const nc0 = manifest.namecards[0];
  assert(
    nc0 && "filePath" in nc0 && "mimeType" in nc0 && "status" in nc0 && "ocrRaw" in nc0,
    "namecard rows include filePath/mimeType/status/ocrRaw"
  );

  // fresh user imports the backup
  const email = `restore-${Date.now()}@example.com`;
  r = await req("/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Restore User", email, password: "password123" }),
  });
  assert(r.status === 201, "register fresh user");
  assert(r.body.user?.email === email, "fresh session active");

  const fd = new FormData();
  fd.append("file", new Blob([zipBytes], { type: "application/zip" }), "crm-backup.zip");
  r = await req("/backup/import", { method: "POST", body: fd });
  assert(r.status === 200 && r.body.ok === true, "import returns ok");
  assert(
    r.body.contacts.created === manifest.contacts.length && r.body.contacts.updated === 0,
    `all ${manifest.contacts.length} contacts created for the fresh user`
  );
  assert(
    r.body.namecards.created === manifest.namecards.length,
    `all ${manifest.namecards.length} namecards created`
  );
  assert(r.body.images === imageEntries.length, `${r.body.images} images written`);

  // restored data matches the source
  r = await req("/contacts?pageSize=100");
  const restoredNames = r.body.items.map((c) => c.name).sort();
  const sourceNames = [...manifest.contacts].map((c) => c.name).sort();
  assert(
    JSON.stringify(restoredNames) === JSON.stringify(sourceNames),
    "restored contact names match source"
  );
  const tagsOk = r.body.items.every((c) => {
    const src = manifest.contacts.find((s) => s.name === c.name && s.company === c.company);
    return src && JSON.stringify([...src.tags].sort()) === JSON.stringify([...c.tags].sort());
  });
  assert(tagsOk && r.body.items.length > 0, "restored tags match source");

  // restored namecard image bytes are identical to the archive entry
  const ncList = (await req(`/namecards?status=all`)).body.items;
  const ncRestored = (await req(`/namecards/${ncList[0].id}`)).body.namecard; // full record incl. filePath
  if (ncRestored) {
    const imgRes = await fetch(BASE + `/namecards/${ncRestored.id}/image`, {
      headers: { Cookie: cookie },
    });
    const imgBytes = new Uint8Array(await imgRes.arrayBuffer());
    const srcEntry = unzipped[`images/${ncRestored.filePath}`];
    assert(
      imgRes.status === 200 &&
        srcEntry &&
        imgBytes.length === srcEntry.length &&
        imgBytes.every((b, i) => b === srcEntry[i]),
      "restored namecard image bytes identical to backup"
    );
  }

  // re-importing someone else's backup creates fresh copies (ids were remapped)
  const fd2 = new FormData();
  fd2.append("file", new Blob([zipBytes], { type: "application/zip" }), "crm-backup.zip");
  r = await req("/backup/import", { method: "POST", body: fd2 });
  assert(
    r.status === 200 && r.body.contacts.created === manifest.contacts.length,
    "re-import of an external backup creates fresh copies (by design)"
  );

  // the key scenario: restoring your OWN backup is idempotent
  r = await req("/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "demo@crm.local", password: "password123" }),
  });
  assert(r.status === 200, "login back as owner");
  const fd3 = new FormData();
  fd3.append("file", new Blob([zipBytes], { type: "application/zip" }), "crm-backup.zip");
  r = await req("/backup/import", { method: "POST", body: fd3 });
  assert(
    r.status === 200 &&
      r.body.contacts.created === 0 &&
      r.body.contacts.updated === manifest.contacts.length &&
      r.body.namecards.created === 0 &&
      r.body.namecards.updated === manifest.namecards.length,
    "owner restore updates in place instead of duplicating"
  );
  r = await req("/contacts?pageSize=100");
  assert(
    r.body.items.length === manifest.contacts.length,
    "no duplicate contacts after owner restore"
  );

  // reject a zip that is not a backup
  const badZip = new FormData();
  badZip.append(
    "file",
    new Blob([zipSync({ "readme.txt": strToU8("not a backup") })], { type: "application/zip" }),
    "evil.zip"
  );
  r = await req("/backup/import", { method: "POST", body: badZip });
  assert(r.status === 400, "non-backup zip rejected with 400");

  console.log(process.exitCode ? "\nSOME TESTS FAILED" : "\nALL BACKUP TESTS PASSED");
})().catch((err) => {
  console.error("Test runner error:", err);
  process.exit(1);
});