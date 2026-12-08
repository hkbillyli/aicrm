/* Remove throwaway users created by the e2e backup test runs
 * (emails like restore-<ts>@example.com / dbg-<ts>@example.com). */
const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

(async () => {
  const victims = await prisma.user.findMany({
    where: { email: { startsWith: "restore-" } },
    select: { id: true, email: true },
  });
  const dbg = await prisma.user.findMany({
    where: { email: { startsWith: "dbg-" } },
    select: { id: true, email: true },
  });
  const all = [...victims, ...dbg].filter((u) => /^(restore|dbg)-\d+@example\.com$/.test(u.email));
  for (const u of all) {
    await prisma.user.delete({ where: { id: u.id } }); // cascades contacts/namecards/settings
    console.log("deleted", u.email);
  }
  if (!all.length) console.log("nothing to clean up");
})().finally(() => prisma.$disconnect());