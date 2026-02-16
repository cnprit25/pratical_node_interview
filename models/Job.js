const mongoose = require("mongoose");

const jobSchema = new mongoose.Schema(
    {
        filePath: { type: String, required: true },
        totalRows: { type: Number, default: 0 },
        processedRows: { type: Number, default: 0 },
        failedRows: { type: Number, default: 0 },
        duplicateRows: { type: Number, default: 0 }, // ✅ NEW FIELD
        currentBatch: { type: Number, default: 0 },
        lastProcessedRow: { type: Number, default: 1 },
        status: {
            type: String,
            enum: ["PENDING", "RUNNING", "FAILED", "COMPLETED"],
            default: "PENDING",
        },
    },
    { timestamps: true }
);

module.exports = mongoose.model("Job", jobSchema);
