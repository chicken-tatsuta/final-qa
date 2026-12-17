require("dotenv").config();
const express = require("express");
const path = require("node:path");
const questions = require("./routes/questions");

const app = express();
app.set("views", path.join(__dirname, "pages"));
app.set("view engine","ejs");
app.use(express.urlencoded({ extended: false }));
app.use("/", require("./routes/auth").router);
app.use("/", questions);

if (require.main === module) {
  app.listen(3000,"localhost",()=>console.log("http://localhost:3000"));
}

module.exports = app;
