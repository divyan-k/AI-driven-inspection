const mongoose = require("mongoose");

const answerSchema = new mongoose.Schema(
  {
    questionId: { type: String, required: true },
    section: { type: String, required: true },
    questionText: { type: String, required: true },
    response: { type: String, enum: ["yes", "no", "na"], required: true },
    remark: { type: String, default: "" }
  },
  { _id: false }
);

const inspectionSchema = new mongoose.Schema(
  {
    collegeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "College",
      required: true
    },
    collegeSnapshot: {
      name: { type: String, required: true },
      address: { type: String, required: true }
    },
    inspectorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    },
    answers: { type: [answerSchema], required: true },
    score: {
      yesCount: Number,
      applicableCount: Number,
      percentage: Number
    },
    aiDraft: { type: String, default: "" },
    aiSummary: { type: String, default: "" },
    aiSummaryStatus: {
      type: String,
      enum: ["pending", "draft", "approved"],
      default: "pending"
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model("Inspection", inspectionSchema);