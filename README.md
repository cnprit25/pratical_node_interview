# pratical_node_interview

## How to run this code

1. Install dependencies:

```bash
npm install
```

2. Make sure MongoDB is running and accessible at `mongodb://127.0.0.1:27017/bulkdb`  
   (you can change this URI in `config.js` if needed).

3. Ensure the Excel file `large_file.xlsx` is present in the project root.

4. Start the processing script:

```bash
node index.js
```

This will connect to MongoDB, start a worker thread, and begin processing the Excel file.

## How the code works

- `index.js` connects to MongoDB, looks for an existing job for `large_file.xlsx`,
  creates one if needed, and then starts a worker thread using `worker.js`.
- The worker reads `large_file.xlsx` as a stream, builds batches of users, and
  writes them to MongoDB in bulk.
- Progress (processed rows, failed rows, duplicates, current batch, etc.) is
  stored in the `Job` collection so a job can resume if restarted.
- Invalid rows and duplicate emails are stored in the `ErrorLog` collection for
  later inspection.

## Logs and monitoring

- While `node index.js` is running, you will see progress and status messages
  printed directly in your terminal.
- Structured JSON logs are also appended to `worker-execution.log` in the
  project root. These logs contain timestamps, process IDs, memory snapshots,
  progress details, and error information.
