require("dotenv").config();

const express = require("express");
const cors = require("cors");
const helmet = require("helmet");

const { getDB } = require("./config/database");

const authRoutes = require("./routes/auth.routes");
const adminRoutes = require("./routes/admin.routes");
const activationRoutes = require("./routes/activation.routes");
const registrationRoutes = require("./routes/registration.routes");
const registrationReviewRoutes = require("./routes/registration-review.routes");
const notificationsRoutes = require("./routes/notifications.routes");
const incomingDocumentsRoutes = require("./routes/incoming-documents.routes");
const incomingDocumentFilesRoutes = require("./routes/incoming-document-files.routes");
const documentWorkflowRoutes = require("./routes/document-workflow.routes");
const myAssignmentsRoutes = require("./routes/my-assignments.routes");
const outgoingDocumentsRoutes = require("./routes/outgoing-documents.routes");
const dashboardStatsRoutes = require("./routes/dashboard-stats.routes");

const app = express();

app.use(helmet());

app.use(
  cors({
    origin: process.env.CLIENT_URL || "http://localhost:5173",
  }),
);

app.use(
  express.json({
    limit: "1mb",
  }),
);

app.use("/api/my-assignments", myAssignmentsRoutes);
app.use("/api/outgoing-documents", outgoingDocumentsRoutes);
app.use("/api/dashboard", dashboardStatsRoutes);

app.get("/", (req, res) => {
  return res.json({
    success: true,
    application: "QNU Document Management System",
    message: "Backend dang hoat dong",
    version: "1.0.0",
  });
});

app.get("/api/health", (req, res) => {
  return res.json({
    success: true,
    message: "QNU API OK",
  });
});

app.get("/api/health/database", async (req, res) => {
  try {
    const db = await getDB();

    const result = await db.request().query(`
      SELECT
        DB_NAME() AS DatabaseName,
        COUNT(*) AS TotalTables
      FROM sys.tables
      WHERE is_ms_shipped = 0
    `);

    return res.json({
      success: true,
      database: result.recordset[0],
    });
  } catch (error) {
    console.error("Database health:", error.message);

    return res.status(503).json({
      success: false,
      message: "Khong the ket noi database",
    });
  }
});

app.use("/api/auth", authRoutes);
app.use("/api/admin/registration-reviews", registrationReviewRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/activation", activationRoutes);
app.use("/api/registration", registrationRoutes);
app.use("/api/notifications", notificationsRoutes);
app.use("/api/incoming-documents", incomingDocumentsRoutes);
app.use("/api/incoming-document-files", incomingDocumentFilesRoutes);
app.use("/api/document-workflow", documentWorkflowRoutes);

app.use("/api", (req, res) => {
  return res.status(404).json({
    success: false,
    message: "API khong ton tai",
  });
});

module.exports = app;
