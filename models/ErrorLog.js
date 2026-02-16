const mongoose = require("mongoose");

const errorSchema = new mongoose.Schema(
    {
        jobId: mongoose.Schema.Types.ObjectId,
        rowNumber: Number,
        errorMessage: String,
        rawData: Object,
    },
    { timestamps: true }
);

module.exports = mongoose.model("ErrorLog", errorSchema);
