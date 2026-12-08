const express = require("express");
const path = require("path");
const { randomBytes, timingSafeEqual } = require("node:crypto");
const checklist = require("./config/checklist");
const Inspection = require("./models/Inspection");
const session = require("express-session");
const bcrypt = require("bcryptjs");
const User = require("./models/user");
const generateInspectionSummary = require("./services/aiSummary");
const { PDFDocument } = require("pdfkit");

require("dotenv").config();
const connectDB = require("./config/db");
const College = require("./models/college");

const app = express();
const PORT = 3000;

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "../views"));
app.use(express.static(path.join(__dirname, "../public")));

app.get("/", (req, res) => {
  res.render("index", { title: "Institution Inspection" });
});

app.use(express.urlencoded({ extended: false }));

if (!process.env.SESSION_SECRET) {
  throw new Error("SESSION_SECRET is missing from .env");
}

app.use(session({
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: "lax",
    maxAge: 60 * 60 * 1000
  }
}));


app.use((req, res, next) => {
  if (!req.session.csrfToken) {
    req.session.csrfToken = randomBytes(32).toString("hex");
  }
  res.locals.csrfToken = req.session.csrfToken;

  if (req.method !== "POST") return next();
  const supplied = req.body?._csrf;
  if (typeof supplied !== "string") return res.status(403).send("Invalid form token");
  const expected = Buffer.from(req.session.csrfToken, "utf8");
  const actual = Buffer.from(supplied, "utf8");
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    return res.status(403).send("Invalid form token");
  }
  next();
});

app.get("/login", (req, res) => {
  res.render("auth/login", { error: null });
});

app.post("/login", async (req, res) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");

    const user = await User.findOne({ email });
    const validPassword = user &&
      await bcrypt.compare(password, user.passwordHash);

    if (!validPassword) {
      return res.status(401).render("auth/login", {
        error: "Invalid email or password"
      });
    }

    req.session.regenerate((error) => {
      if (error) {
        return res.status(500).send("Could not start session");
      }

      req.session.userId = user.id;
      req.session.role = user.role;

      req.session.save((error) => {
        if (error) {
          return res.status(500).send("Could not save session");
        }
        res.redirect("/colleges");
      });
    });
  } catch (error) {
    res.status(500).send("Login failed");
  }
});

app.post("/logout", (req, res) => {
  req.session.destroy((error) => {
    if (error) {
      return res.status(500).send("Could not log out");
    }

    res.clearCookie("connect.sid");
    res.redirect("/login");
  });
});

function requireAuth(req, res, next) {
  if (!req.session.userId) {
    return res.redirect("/login");
  }
  next();
}

function requireAdmin(req, res, next) {
  if (req.session.role !== "admin") {
    return res.status(403).send("Admin access required");
  }
  next();
}

function requireInspector(req, res, next) {
  if (req.session.role !== "inspector") {
    return res.status(403).send("Inspector access required");
  }
  next();
}

app.get("/colleges/new", requireAuth, requireAdmin, (req, res) => {
  res.render("colleges/new");
});

app.post("/colleges", requireAuth, requireAdmin, async (req, res) => {
  try {
    await College.create({
      name: req.body.name,
      address: req.body.address
    });

    res.redirect("/colleges");
  } catch (error) {
    res.status(400).send(`Could not save college: ${error.message}`);
  }
});

app.get("/colleges", requireAuth, async (req, res) => {
  try {
    const colleges = await College.find().sort({ createdAt: -1 });
    res.render("colleges/index", {
      colleges,
      isAdmin: req.session.role === "admin"
    });
  } catch (error) {
    res.status(500).send("Could not load colleges");
  }
});

app.post("/colleges/:id/edit", requireAuth, requireAdmin, async (req, res) => {
  try {
    const college = await College.findByIdAndUpdate(
      req.params.id,
      {
        name: req.body.name,
        address: req.body.address
      },
      { returnDocument: "after", runValidators: true }
    );

    if (!college) {
      return res.status(404).send("College not found");
    }

    res.redirect("/colleges");
  } catch (error) {
    res.status(400).send(`Could not update college: ${error.message}`);
  }
});

app.get("/colleges/:id/edit", requireAuth, requireAdmin, async (req, res) => {
  try {
    const college = await College.findById(req.params.id);

    if (!college) {
      return res.status(404).send("College not found");
    }

    res.render("colleges/edit", { college });
  } catch (error) {
    res.status(400).send("Invalid college ID");
  }
});

app.get("/users/new", requireAuth, requireAdmin, (req, res) => {
  res.render("auth/new-inspector", { error: null });
});

app.post("/users", requireAuth, requireAdmin, async (req, res) => {
  const name = String(req.body.name || "").trim();
  const email = String(req.body.email || "").trim().toLowerCase();
  const password = String(req.body.password || "");

  if (!name || !email || password.length < 8) {
    return res.status(400).render("auth/new-inspector", {
      error: "Enter a name, email, and password of at least 8 characters."
    });
  }

  try {
    const passwordHash = await bcrypt.hash(password, 12);

    await User.create({
      name,
      email,
      passwordHash,
      role: "inspector"
    });

    res.redirect("/colleges");
  } catch (error) {
    res.status(400).render("auth/new-inspector", {
      error: "Could not create account. Check whether the email is already used."
    });
  }
});

app.get("/inspections/new", requireAuth, requireInspector, async (req, res) => {
  try {
    const colleges = await College.find({status: { $ne: "archived" }}).sort({ name: 1 });
    res.render("inspections/new", { colleges, checklist });
  } catch (error) {
    res.status(500).send("Could not load inspection form");
  }
});

app.post("/inspections", requireAuth, requireInspector, async (req, res) => {
  try {
    const college = await College.findById(req.body.collegeId);

    if (!college) {
      return res.status(400).send("Select a valid college");
    }
    if (college.status === "archived") {
      return res.status(400).send("Archived colleges cannot be inspected");
    }
    
    const answers = checklist.map((item) => ({
      questionId: item.id,
      section: item.section,
      questionText: item.question,
      response: req.body[`answer_${item.id}`],
      remark: String(req.body[`remark_${item.id}`] || "").trim()
    }));

    const validResponses = ["yes", "no", "na"];

    if (answers.some((answer) => !validResponses.includes(answer.response))) {
      return res.status(400).send("Answer all 20 questions");
    }

    if (answers.some((answer) => answer.response === "na" && !answer.remark)) {
      return res.status(400).send(
        "Explain every Not applicable answer in its remark"
      );
    }

    const yesCount = answers.filter((answer) => answer.response === "yes").length;
    const applicableCount = answers.filter(
      (answer) => answer.response !== "na"
    ).length;

    if (applicableCount === 0) {
      return res.status(400).send("At least one question must be applicable");
    }

    const percentage = Math.round((yesCount / applicableCount) * 1000) / 10;

    const inspection = await Inspection.create({
      collegeId: college._id,
      collegeSnapshot: {
        name: college.name,
        address: college.address
      },
      inspectorId: req.session.userId,
      answers,
      score: { yesCount, applicableCount, percentage }
    });

    res.redirect(`/inspections/${inspection.id}`);
  } catch (error) {
    console.error(error);
    res.status(400).send("Could not save inspection");
  }
});

app.get("/inspections/:id", requireAuth, async (req, res) => {
  try {
    const inspection = await Inspection.findById(req.params.id);

    if (!inspection) {
      return res.status(404).send("Inspection not found");
    }

    res.render("inspections/show", {
      inspection,
      canGenerateSummary: req.session.role === "inspector" &&
        String(inspection.inspectorId) === req.session.userId
    });
  } catch (error) {
    res.status(400).send("Invalid inspection ID");
  }
});

app.get("/colleges/:id/inspections", requireAuth, async (req, res) => {
  try {
    const college = await College.findById(req.params.id);

    if (!college) {
      return res.status(404).send("College not found");
    }

    const inspections = await Inspection.find({
      collegeId: college._id
    }).sort({ createdAt: -1 });

    res.render("inspections/history", { college, inspections });
  } catch (error) {
    res.status(400).send("Invalid college ID");
  }
});

app.post(
  "/inspections/:id/ai-summary",
  requireAuth,
  requireInspector,
  async (req, res) => {
    try {
      const inspection = await Inspection.findById(req.params.id);

      if (!inspection) {
        return res.status(404).send("Inspection not found");
      }

      if (String(inspection.inspectorId) !== req.session.userId) {
        return res.status(403).send("You cannot edit this inspection");
      }

      const draft = await generateInspectionSummary(inspection);

      inspection.aiSummaryStatus = "draft";
      inspection.aiDraft = draft;
      await inspection.save();
      res.render("inspections/ai-review", { inspection, draft });
    } catch (error) {
      console.error("AI summary failed:", {
  name: error.name,
  message: error.message,
  causeCode: error.cause?.code,
  causeMessage: error.cause?.message
});
      res.status(502).send(
        "Could not generate a summary. The inspection is still saved; try again."
      );
    }
  }
);

app.post(
  "/inspections/:id/ai-summary/approve",
  requireAuth,
  requireInspector,
  async (req, res) => {
    try {
      const inspection = await Inspection.findById(req.params.id);

      if (!inspection) {
        return res.status(404).send("Inspection not found");
      }

      if (String(inspection.inspectorId) !== req.session.userId) {
        return res.status(403).send("You cannot edit this inspection");
      }

      if (inspection.aiSummaryStatus !== "draft" || !inspection.aiDraft) {
        return res.status(400).send("Generate a draft before approving it");
      }

      const summary = String(req.body.summary || "").trim();

      if (!summary || summary.length > 4000) {
        return res.status(400).send(
          "Summary must contain 1 to 4000 characters"
        );
      }

      inspection.aiSummary = summary;
      inspection.aiSummaryStatus = "approved";
      await inspection.save();

      res.redirect(`/inspections/${inspection.id}`);
    } catch (error) {
      console.error("Could not save summary:", error);
      res.status(400).send("Could not save summary");
    }
  }
);

app.get("/inspections/:id/export.json", requireAuth, async (req, res) => {
  try {
    const inspection = await Inspection.findById(req.params.id);

    if (!inspection) {
      return res.status(404).send("Inspection not found");
    }

    const report = {
      inspectionId: inspection.id,
      college: inspection.collegeSnapshot,
      inspectionDate: inspection.createdAt,
      score: inspection.score,
      answers: inspection.answers.map((answer) => ({
        questionId: answer.questionId,
        section: answer.section,
        question: answer.questionText,
        response: answer.response,
        remark: answer.remark
      })),
      aiSummary:
        inspection.aiSummaryStatus === "approved"
          ? inspection.aiSummary
          : null
    };

    res.attachment(`inspection-${inspection.id}.json`);
    res.json(report);
  } catch (error) {
    res.status(400).send("Could not export inspection");
  }
});

app.get("/inspections/:id/export.pdf", requireAuth, async (req, res) => {
  try {
    const inspection = await Inspection.findById(req.params.id);

    if (!inspection) {
      return res.status(404).send("Inspection not found");
    }

    res.attachment(`inspection-${inspection.id}.pdf`);

    const pdf = new PDFDocument({
      size: "A4",
      margin: 50
    });

    pdf.pipe(res);

    pdf.fontSize(18).text("Institution Inspection Report");
    pdf.moveDown();

    pdf.fontSize(11);
    pdf.text(`College: ${inspection.collegeSnapshot.name}`);
    pdf.text(`Address: ${inspection.collegeSnapshot.address}`);
    pdf.text(`Date: ${inspection.createdAt.toISOString().slice(0, 10)}`);
    pdf.moveDown();

    pdf.fontSize(14).text(`Score: ${inspection.score.percentage}%`);
    pdf.fontSize(11).text(
      `${inspection.score.yesCount} Yes answers out of ` +
      `${inspection.score.applicableCount} applicable questions`
    );
    pdf.moveDown();

    if (inspection.aiSummaryStatus === "approved") {
      pdf.fontSize(14).text("AI-Assisted Summary");
      pdf.fontSize(11).text(inspection.aiSummary);
      pdf.moveDown();
    }

    pdf.fontSize(14).text("Checklist");
    pdf.moveDown(0.5);

    for (const answer of inspection.answers) {
      pdf.fontSize(11).font("Helvetica-Bold")
        .text(`${answer.questionId} - ${answer.section}`);

      pdf.font("Helvetica").text(answer.questionText);
      pdf.text(`Answer: ${answer.response.toUpperCase()}`);

      if (answer.remark) {
        pdf.text(`Remark: ${answer.remark}`);
      }

      pdf.moveDown();
    }

    pdf.end();
  } catch (error) {
    console.error("PDF export failed:", error);

    if (!res.headersSent) {
      res.status(400).send("Could not export PDF");
    } else {
      res.end();
    }
  }
});

app.post("/colleges/:id/archive", requireAuth, requireAdmin, async (req, res) => {
  try {
    const college = await College.findByIdAndUpdate(
      req.params.id,
      { status: "archived" },
      { returnDocument: "after", runValidators: true }
    );

    if (!college) return res.status(404).send("College not found");

    res.redirect("/colleges");
  } catch (error) {
    res.status(400).send("Could not archive college");
  }
});

app.post("/colleges/:id/restore", requireAuth, requireAdmin, async (req, res) => {
  try {
    const college = await College.findByIdAndUpdate(
      req.params.id,
      { status: "active" },
      { returnDocument: "after", runValidators: true }
    );

    if (!college) return res.status(404).send("College not found");

    res.redirect("/colleges");
  } catch (error) {
    res.status(400).send("Could not restore college");
  }
});

connectDB()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Server running at http://localhost:${PORT}`);
    });
  })
  .catch((error) => {
    console.error("MongoDB connection failed:", error.message);
  });