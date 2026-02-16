const mongoose = require("mongoose");
const { MONGO_URI } = require("./config");

module.exports = async function connectDB() {
    try {
        await mongoose.connect(MONGO_URI, {
            maxPoolSize: 20,

            // 🔥 IMPORTANT FOR FAILURE HANDLING
            serverSelectionTimeoutMS: 5000, // fail fast if DB not reachable
            socketTimeoutMS: 45000,
            autoIndex: false,
        });

        console.log("MongoDB Connected 🚀");

    } catch (err) {
        console.error("Initial MongoDB Connection Failed ❌");
        console.error(err);
        process.exit(1); // stop app if DB not available at start
    }

    // 🔁 Connection Events
    mongoose.connection.on("connected", () => {
        console.log("MongoDB Connected Event 🔗");
    });

    mongoose.connection.on("disconnected", () => {
        console.log("MongoDB Disconnected ⚠");
    });

    mongoose.connection.on("reconnected", () => {
        console.log("MongoDB Reconnected 🔄");
    });

    mongoose.connection.on("error", (err) => {
        console.error("MongoDB Error ❌:", err);
    });

    // 💣 If connection fully closed → crash app
    mongoose.connection.on("close", () => {
        console.log("MongoDB Connection Closed ❌");
    });
};
