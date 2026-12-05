const mongoose = require('mongoose');

const DEFAULT_URI = process.env.MONGODB_URI;

// Performance optimization: Configure Mongoose for production
mongoose.set('strictQuery', false);

async function connectDB() {
  try {
    await mongoose.connect(DEFAULT_URI, {
      // Performance optimizations
      maxPoolSize: 10, // Connection pool size
      minPoolSize: 2, // Minimum connections
      socketTimeoutMS: 45000, // Close sockets after 45s of inactivity
      serverSelectionTimeoutMS: 5000, // Timeout after 5s if no server available
      // Compression for better performance over network
      compressors: ['zlib'],
    });
    console.log('MongoDB connected with optimized settings');
  } catch (err) {
    console.error('MongoDB connection error', err);
    throw err;
  }
}

module.exports = { connectDB };
