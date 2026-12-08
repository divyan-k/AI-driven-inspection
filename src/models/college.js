const mongoose = require("mongoose");

const collegeSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    address: { type: String, required: true, trim: true },
    status: {
  type: String,
  enum: ["active", "archived"],
  default: "active"
}
  },
  { timestamps: true }
);

module.exports = mongoose.model("College", collegeSchema);