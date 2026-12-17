const router = require("express").Router();
const { randomBytes, scrypt, timingSafeEqual, createHash } = require("node:crypto");
const { promisify } = require("node:util");
const prisma = require("../lib/prisma");
const derive = promisify(scrypt);
const sessionAge = 7 * 24 * 60 * 60 * 1000;

function tokenHash(token) {
  return createHash("sha256").update(token).digest("hex");
}

function cookie(req) {
  const match = (req.headers.cookie || "").match(/(?:^|;\s*)qa_session=([a-f0-9]{64})(?:;|$)/);
  return match && match[1];
}

function cookieOptions() {
  return { httpOnly: true, sameSite: "lax", secure: !!process.env.VERCEL, path: "/" };
}

// セッションIDだけをCookieに入れ、ログイン状態はPostgreSQLに保存する。
router.use(async (req, res, next) => {
  const token = cookie(req);
  const session = token && await prisma.session.findUnique({
    where: { tokenHash: tokenHash(token) }, include: { user: true }
  });
  req.user = session && session.expiresAt > new Date() ? session.user : null;
  res.locals.currentUser = req.user;
  next();
});

function requireUser(req, res, next) {
  if (!req.user) return res.status(401).send("ログインしてください。");
  next();
}

router.get("/login", (req, res) => res.render("login"));
router.post("/login", async (req, res) => {
  const { username, password } = req.body || {};
  if (typeof username !== "string" || typeof password !== "string" || password.length > 128) {
    return res.status(400).send("ユーザー名とパスワードを入力してください。");
  }
  const user = await prisma.user.findUnique({ where: { username: username.trim() } });
  if (!user) return res.status(401).send("ユーザー名またはパスワードが違います。");
  const [salt, saved] = user.passwordHash.split(":");
  const hash = await derive(password, salt, 64);
  if (!timingSafeEqual(hash, Buffer.from(saved, "hex"))) {
    return res.status(401).send("ユーザー名またはパスワードが違います。");
  }
  const oldToken = cookie(req);
  if (oldToken) await prisma.session.deleteMany({ where: { tokenHash: tokenHash(oldToken) } });
  const token = randomBytes(32).toString("hex");
  await prisma.session.create({
    data: { tokenHash: tokenHash(token), userId: user.id, expiresAt: new Date(Date.now() + sessionAge) }
  });
  res.cookie("qa_session", token, { ...cookieOptions(), maxAge: sessionAge });
  res.redirect(303, "/");
});

router.post("/register", async (req, res) => {
  const { username, password } = req.body || {};
  if (typeof username !== "string" || !username.trim() || username.trim().length > 50 ||
      typeof password !== "string" || password.length < 8 || password.length > 128) {
    return res.status(400).send("ユーザー名は1〜50文字、パスワードは8〜128文字で入力してください。");
  }
  const salt = randomBytes(16).toString("hex");
  const hash = await derive(password, salt, 64);
  try {
    await prisma.user.create({ data: { username: username.trim(), passwordHash: salt + ":" + hash.toString("hex") } });
  } catch (error) {
    if (error.code === "P2002") return res.status(409).send("そのユーザー名は使われています。");
    throw error;
  }
  res.redirect(303, "/login");
});

router.post("/logout", async (req, res) => {
  const token = cookie(req);
  if (token) await prisma.session.deleteMany({ where: { tokenHash: tokenHash(token) } });
  res.clearCookie("qa_session", cookieOptions());
  res.redirect(303, "/");
});

router.get("/notifications", requireUser, async (req, res) => {
  const notifications = await prisma.notification.findMany({
    where: { userId: req.user.id }, include: { answer: { include: { question: true } } },
    orderBy: { id: "desc" }
  });
  res.render("notifications", { notifications });
});

router.post("/notifications/:id/read", requireUser, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1 || id > 2147483647) return res.sendStatus(404);
  const result = await prisma.notification.updateMany({
    where: { id: id, userId: req.user.id }, data: { read: true }
  });
  if (!result.count) return res.sendStatus(404);
  res.redirect(303, "/notifications");
});

module.exports = { router, requireUser };
