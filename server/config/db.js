const mongoose = require('mongoose');

const hasSrvLookupFailure = (error) => {
  const messages = [];
  const seen = new Set();
  for (let current = error; current && !seen.has(current); current = current.cause) {
    seen.add(current);
    messages.push(current.message || '');
  }
  return /query(?:Srv|Txt)\s+(?:ECONNREFUSED|ENOTFOUND|ETIMEOUT|ENODATA|ESERVFAIL)|_mongodb\._tcp/i.test(messages.join(' '));
};

const connectDB = async () => {
  const srvUri = process.env.MONGO_URI;
  const standardUri = process.env.MONGO_URI_STANDARD;

  if (!srvUri) {
    console.error('MongoDB Connection Error: MONGO_URI is missing.');
    process.exit(1);
  }

  if (standardUri && !standardUri.startsWith('mongodb://')) {
    console.error('MongoDB Connection Error: MONGO_URI_STANDARD must be an Atlas standard mongodb:// URI.');
    process.exit(1);
  }

  try {
    await mongoose.connect(srvUri);
    console.log('MongoDB Connected...');
  } catch (err) {
    if (srvUri.startsWith('mongodb+srv://') && standardUri && hasSrvLookupFailure(err)) {
      console.warn('MongoDB SRV DNS lookup failed; retrying with MONGO_URI_STANDARD.');
      await mongoose.disconnect().catch(() => {});
      try {
        await mongoose.connect(standardUri);
        console.log('MongoDB Connected using the standard URI.');
        return;
      } catch (fallbackError) {
        console.error('MongoDB standard-URI connection failed:', fallbackError.message);
        process.exit(1);
      }
    }

    console.error('MongoDB Connection Error:', err.message);
    if (srvUri.startsWith('mongodb+srv://') && hasSrvLookupFailure(err)) {
      console.error('This is an Atlas SRV DNS lookup failure. Set MONGO_URI_STANDARD to the standard mongodb:// URI from Atlas Connect, or use a DNS resolver that supports SRV records.');
    }
    process.exit(1);
  }
};

module.exports = connectDB;
