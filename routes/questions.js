const router = require("express").Router();
const prisma = require("../lib/prisma");

const { requireUser } = require("./auth");

const categories = ["授業", "課外活動", "その他"];

function input(value) {
  return typeof value === "string" ? value.trim() : "";
}

async function findQuestion(value) {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1 || id > 2147483647) return null;
  return prisma.question.findUnique({ where: { id: id } });
}

router.get("/", async (req, res) => {
  const keyword = input(req.query.keyword);
  const category = input(req.query.category);
  const status = input(req.query.status);
  const sort = input(req.query.sort);
  const where = {};
  if (status === "resolved") where.resolved = true;
  if (status === "unresolved") where.resolved = false;
  if (categories.includes(category)) {
    where.category = category;
  }
  if (keyword) {
    // SQLの検索記号を入力された文字として扱う。
    const text = keyword.replaceAll("\\", "\\\\").replaceAll("%", "\\%").replaceAll("_", "\\_");
    where.OR = [
      { title: { contains: text } },
      { content: { contains: text } }
    ];
  }
  let orderBy = [{ createdAt: "desc" }, { id: "desc" }];
  if (sort === "answers") {
    orderBy = [{ answers: { _count: "desc" } }, ...orderBy];
  }
  const questions = await prisma.question.findMany({
    where: where,
    orderBy: orderBy
  });
  res.render("index", { questions, categories, keyword, category, status, sort });
});

router.post("/questions", requireUser, async (req, res) => {
  const form = req.body || {};
  const title = input(form.title);
  const content = input(form.content);
  const author = input(form.author);
  const category = input(form.category);
  if (!title || !content || !author || !categories.includes(category)) {
    return res.status(400).send("タイトル・内容・投稿者名・カテゴリを入力してください。");
  }
  const question = await prisma.question.create({
    data: { title: title, content: content, author: author, category: category, userId: req.user.id }
  });
  res.redirect(303, "/questions/" + question.id);
});

router.get("/questions/:id", async (req, res) => {
  const question = await findQuestion(req.params.id);
  if (!question) return res.status(404).send("その質問は見つかりません。");
  const answers = await prisma.answer.findMany({
    where: { questionId: question.id },
    include: { _count: { select: { likes: true } }, likes: { where: { userId: req.user?.id || 0 } } },
    orderBy: { id: "asc" }
  });
  res.render("detail", { question, answers });
});

router.get("/questions/:id/edit", requireUser, async (req, res) => {
  const question = await findQuestion(req.params.id);
  if (!question) return res.status(404).send("その質問は見つかりません。");
  if (question.userId !== req.user.id) return res.status(403).send("質問者だけが操作できます。");
  res.render("edit", { question, categories });
});

router.post("/questions/:id/edit", requireUser, async (req, res) => {
  const question = await findQuestion(req.params.id);
  if (!question) return res.status(404).send("その質問は見つかりません。");
  if (question.userId !== req.user.id) return res.status(403).send("質問者だけが操作できます。");
  const form = req.body || {};
  const title = input(form.title);
  const content = input(form.content);
  const category = input(form.category);
  if (!title || !content || !categories.includes(category)) {
    return res.status(400).send("タイトル・内容・カテゴリを入力してください。");
  }
  await prisma.question.update({
    where: { id: question.id },
    data: { title: title, content: content, category: category }
  });
  res.redirect(303, "/questions/" + question.id);
});

router.post("/questions/:id/status", requireUser, async (req, res) => {
  const question = await findQuestion(req.params.id);
  if (!question) return res.status(404).send("その質問は見つかりません。");
  if (question.userId !== req.user.id) return res.status(403).send("質問者だけが操作できます。");
  await prisma.question.update({
    where: { id: question.id },
    data: { resolved: !question.resolved }
  });
  res.redirect(303, "/questions/" + question.id);
});

router.post("/questions/:id/delete", requireUser, async (req, res) => {
  const question = await findQuestion(req.params.id);
  if (!question) return res.status(404).send("その質問は見つかりません。");
  if (question.userId !== req.user.id) return res.status(403).send("質問者だけが操作できます。");
  // DBの ON DELETE CASCADE で、この質問に属する回答も削除される。
  await prisma.question.delete({ where: { id: question.id } });
  res.redirect(303, "/");
});

router.post("/questions/:id/answers", requireUser, async (req, res) => {
  const question = await findQuestion(req.params.id);
  if (!question) return res.status(404).send("その質問は見つかりません。");
  const form = req.body || {};
  const author = input(form.author);
  const content = input(form.content);
  if (!author || !content) {
    return res.status(400).send("回答者名と回答内容を入力してください。");
  }
  await prisma.answer.create({
    data: {
      author: author, content: content, questionId: question.id, userId: req.user.id,
      notification: question.userId && question.userId !== req.user.id
        ? { create: { userId: question.userId } } : undefined
    }
  });
  res.redirect(303, "/questions/" + question.id);
});

router.post("/questions/:id/answers/:answerId/delete", requireUser, async (req, res) => {
  const question = await findQuestion(req.params.id);
  if (!question) return res.status(404).send("その質問は見つかりません。");
  const answerId = Number(req.params.answerId);
  if (!Number.isInteger(answerId) || answerId < 1 || answerId > 2147483647) {
    return res.status(404).send("その回答は見つかりません。");
  }
  const answer = await prisma.answer.findFirst({ where: { id: answerId, questionId: question.id } });
  if (!answer) return res.status(404).send("その回答は見つかりません。");
  if (answer.userId !== req.user.id) return res.status(403).send("回答者だけが削除できます。");
  const result = await prisma.answer.deleteMany({
    where: { id: answerId, questionId: question.id, userId: req.user.id }
  });
  if (result.count === 0) return res.status(404).send("その回答は見つかりません。");
  res.redirect(303, "/questions/" + question.id);
});

router.post("/questions/:id/answers/:answerId/best", requireUser, async (req, res) => {
  const question = await findQuestion(req.params.id);
  if (!question) return res.sendStatus(404);
  if (question.userId !== req.user.id) return res.sendStatus(403);
  const answerId = Number(req.params.answerId);
  if (!Number.isInteger(answerId) || answerId < 1 || answerId > 2147483647) return res.sendStatus(404);
  const answer = await prisma.answer.findFirst({ where: { id: answerId, questionId: question.id } });
  if (!answer) return res.sendStatus(404);
  await prisma.question.update({
    where: { id: question.id }, data: { bestAnswerId: answer.id }
  });
  res.redirect(303, "/questions/" + question.id);
});

router.post("/questions/:id/answers/:answerId/like", requireUser, async (req, res) => {
  const question = await findQuestion(req.params.id);
  if (!question) return res.sendStatus(404);
  const answerId = Number(req.params.answerId);
  if (!Number.isInteger(answerId) || answerId < 1 || answerId > 2147483647) return res.sendStatus(404);
  const answer = await prisma.answer.findFirst({ where: { id: answerId, questionId: question.id } });
  if (!answer) return res.sendStatus(404);
  const key = { userId: req.user.id, answerId: answer.id };
  if (req.body?.action === "remove") {
    await prisma.like.deleteMany({ where: key });
  } else {
    await prisma.like.createMany({ data: [key], skipDuplicates: true });
  }
  res.redirect(303, "/questions/" + question.id);
});

module.exports = router;
