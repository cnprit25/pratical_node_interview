const { Worker } = require("worker_threads");
const path = require("path");
const connectDB = require("./db");
const Job = require("./models/Job");
const fs = require("fs");
const LOG_FILE = path.join(__dirname, "worker-execution.log");

// Function to log structured JSON messages
function log(message) {
    const logEntry = {
        timestamp: new Date().toISOString(),
        worker: "Main",
        pid: process.pid,
        message,
    };
    fs.appendFileSync(LOG_FILE, JSON.stringify(logEntry) + "\n");
}

(async () => {
    await connectDB();

    const filePath = "./large_file.xlsx";

    // Check for unfinished job
    let job = await Job.findOne({
        filePath,
        status: { $in: ["RUNNING", "FAILED"] },
    });

    if (!job) {
        job = await Job.create({ filePath, status: "RUNNING" });
    } else {
        job.status = "RUNNING";
        await job.save();
    }

    const worker = new Worker(path.resolve(__dirname, "worker.js"), {
        workerData: {
            jobId: job._id.toString(),
            filePath: job.filePath,
        },
    });

    // Worker timeout 5 minutes
    const timeout = setTimeout(() => {
        log({ event: "timeout", message: "Worker exceeded 5 minutes" });
        worker.terminate();
    }, 300_000); // 300,000 ms = 5 minutes

    worker.on("message", (msg) => {
        log({ event: "message", message: msg });
        console.log("Worker:", msg);
    });

    worker.on("error", async (err) => {
        clearTimeout(timeout);
        console.error("Worker Error:", err);
        log({ event: "error", error: err.message });
        await Job.findByIdAndUpdate(job._id, { status: "FAILED" });
    });

    worker.on("exit", (code) => {
        clearTimeout(timeout);
        log({ event: "exit", message: `Worker exited with code: ${code}` });
        console.log("Worker exited with code:", code);
    });
})();
