const mongoose = require("mongoose");

const userSchema = new mongoose.Schema({
    name: {
        type: String
    },
    email: {
        type: String,
        required: true,
        unique: true,
        trim: true,
        lowercase: true 
    },
    age: {
        type: Number
    },
}, {
    autoIndex: true
});

const User = mongoose.model("User", userSchema);

// (e.g., if you already have duplicate emails in your database)
User.on('index', (err) => {
    if (err) {
        console.error('❌ MongoDB Index Error:', err.message);
    } else {
        console.log('✅ Unique index for "email" verified/created.');
    }
});

module.exports = User;