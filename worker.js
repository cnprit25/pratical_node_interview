// worker.js
const { workerData, parentPort } = require("worker_threads");
const Excel = require("exceljs");
const connectDB = require("./db");
const { BATCH_SIZE, MAX_RETRY, ENABLE_RETRY } = require("./config"); // MAX_RETRY config
const Job = require("./models/Job");
const User = require("./models/User");
const ErrorLog = require("./models/ErrorLog");
const fs = require("fs");
const { monitorEventLoopDelay, performance } = require("perf_hooks");

const LOG_FILE = "./worker-execution.log";

// Structured Logging Helper
function log(data) {
    const entry = {
        timestamp: new Date().toISOString(),
        worker: workerData.jobId,
        pid: process.pid,
        ...data,
    };
    fs.appendFileSync(LOG_FILE, JSON.stringify(entry) + "\n");
}

const h = monitorEventLoopDelay({ resolution: 20 });
h.enable();

function logMemory(stage) {
    const mem = process.memoryUsage();
    log({ event: "memory", stage, memory: mem });
}

// 🔁 Batch Processor Function with MAX_RETRY
async function processBatch(batch, jobId) {
    let insertedCount = 0;
    let duplicateCount = 0;
    let attempt = 0;

    // Keep track of ops to retry (exclude duplicates)
    let opsToRetry = [...batch];

    while (opsToRetry.length > 0) {
        try {
            const result = await User.bulkWrite(opsToRetry, { ordered: false });
            insertedCount += result.insertedCount || opsToRetry.length;
            break; // Success → exit loop
        } catch (err) {
            const newOpsToRetry = [];
            const retryReasons = [];

            if (err.writeErrors) {
                for (const e of err.writeErrors) {
                    const rowNumber = e.err.op?.rowNumber;

                    if (e.code === 11000) {
                        // Duplicate → log once
                        duplicateCount++;
                        await ErrorLog.create({
                            jobId,
                            rowNumber,
                            errorMessage: "Duplicate Email",
                            rawData: e.err.op,
                        });
                        log({ event: "duplicate", row: rowNumber, message: "Duplicate Email" });
                        // Do NOT add to retry list
                    } else {
                        // Other errors → retry
                        newOpsToRetry.push(e.err.op);
                        retryReasons.push({
                            code: e.code,
                            message: e.err.message,
                            row: rowNumber
                        });

                        await ErrorLog.create({
                            jobId,
                            rowNumber,
                            errorMessage: e.err.message,
                            rawData: e.err.op,
                        });
                        log({ event: "error", row: rowNumber, message: e.err.message });
                    }
                }
            }

            attempt++;

            if (!ENABLE_RETRY || attempt >= MAX_RETRY) {
                log({ event: "maxRetryReached", batchSize: batch.length, attempt });
                break;
            }

            opsToRetry = newOpsToRetry; // retry only non-duplicate errors
            log({ event: "retrying", attempt, batchSize: opsToRetry.length, reasons: retryReasons });

            // Wait before retry (can be small, e.g., 500ms)
            await new Promise(r => setTimeout(r, 500));
        }
    }

    return { inserted: insertedCount, duplicates: duplicateCount };
}

// 📊 Progress Update Function
async function updateProgress(jobId, data) {
    const { processed, failed, duplicateRows, batchNumber, lastProcessedRow, totalRows } = data;
    const progressPercent = totalRows ? Math.round((lastProcessedRow / totalRows) * 100) : null;

    await Job.findByIdAndUpdate(jobId, {
        processedRows: processed,
        failedRows: failed,
        duplicateRows: duplicateRows,
        currentBatch: batchNumber,
        lastProcessedRow: lastProcessedRow,
        totalRows: totalRows || undefined,
        progressPercent,
    });
}

// ===============================
// 🚀 Main Worker Execution
// ===============================
(async () => {
    const startTime = performance.now();
    await connectDB();
    logMemory("start");

    const { jobId, filePath } = workerData;
    let batch = [];
    let processed = 0;
    let failed = 0;
    let duplicateRows = 0;
    let batchNumber = 0;
    let lastProcessedRow = 1;
    let totalRows = 0;

    try {
        const job = await Job.findById(jobId);

        processed = job.processedRows || 0;
        failed = job.failedRows || 0;
        duplicateRows = job.duplicateRows || 0;
        batchNumber = job.currentBatch || 0;
        lastProcessedRow = job.lastProcessedRow || 1;

        // Count total rows for progress
        const workbookCounter = new Excel.stream.xlsx.WorkbookReader(filePath);
        for await (const ws of workbookCounter) {
            for await (const row of ws) {
                if (row.number === 1) continue;
                totalRows++;
            }
        }
        await Job.findByIdAndUpdate(jobId, { totalRows });

        // Start actual processing
        const workbook = new Excel.stream.xlsx.WorkbookReader(filePath);

        for await (const worksheetReader of workbook) {
            for await (const row of worksheetReader) {
                if (row.number === 1) continue;
                if (row.number <= lastProcessedRow) continue;

                const record = {
                    name: row.getCell(1).value,
                    email: row.getCell(2).value,
                    age: row.getCell(3).value,
                    rowNumber: row.number,
                };

                if (!record.name || !record.email) {
                    await ErrorLog.create({
                        jobId,
                        rowNumber: row.number,
                        errorMessage: "Missing required fields",
                        rawData: record,
                    });
                    log({ event: "failed", row: row.number, message: "Missing required fields" });
                    failed++;
                    continue;
                }

                batch.push({ insertOne: { document: record } });

                if (batch.length >= BATCH_SIZE) {
                    batchNumber++;
                    const result = await processBatch(batch, jobId); // MAX_RETRY applied here

                    processed += result.inserted;
                    duplicateRows += result.duplicates;
                    lastProcessedRow = row.number;
                    batch = [];

                    await updateProgress(jobId, {
                        processed,
                        failed,
                        duplicateRows,
                        batchNumber,
                        lastProcessedRow,
                        totalRows,
                    });

                    console.log(
                        `Progress | Total: ${totalRows} | Processed: ${processed} | Failed: ${failed} | Batch: ${batchNumber} | Duplicates: ${duplicateRows} | ${Math.round((lastProcessedRow / totalRows) * 100) || 0}%`
                    );
                }
            }
        }

        // Process remaining batch
        if (batch.length > 0) {
            batchNumber++;
            const result = await processBatch(batch, jobId); // MAX_RETRY applied here

            processed += result.inserted;
            duplicateRows += result.duplicates;
            lastProcessedRow += batch.length;

            await updateProgress(jobId, {
                processed,
                failed,
                duplicateRows,
                batchNumber,
                lastProcessedRow,
                totalRows,
            });

            console.log(
                `Progress | Total: ${totalRows} | Processed: ${processed} | Failed: ${failed} | Batch: ${batchNumber} | Duplicates: ${duplicateRows} | ${Math.round((lastProcessedRow / totalRows) * 100) || 0}%`
            );
        }

        await Job.findByIdAndUpdate(jobId, {
            status: "COMPLETED",
            processedRows: processed,
            failedRows: failed,
            duplicateRows: duplicateRows,
        });

        const endTime = performance.now();
        log({ event: "completed", processed, failed, duplicateRows, duration_ms: endTime - startTime });

        h.disable();
        log({ event: "eventLoopDelay", min: h.min, max: h.max, mean: h.mean, stddev: h.stddev });

        logMemory("end");
        parentPort.postMessage("Job Completed 🚀");

    } catch (err) {
        const endTime = performance.now();
        console.error("Worker crashed:", err);

        await Job.findByIdAndUpdate(jobId, { status: "FAILED" });
        log({ event: "failed", error: err.message, duration_ms: endTime - startTime });
        logMemory("error");

        parentPort.postMessage("Job Failed ❌");
    }

    process.exit();
})();
