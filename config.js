module.exports = {
    MONGO_URI: "mongodb://127.0.0.1:27017/bulkdb",
    BATCH_SIZE: 2000,
    MAX_RETRY: 3,
    ENABLE_RETRY: true  // <-- set to true to allow retry, false to disable
};
