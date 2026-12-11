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
  const connectionUri = standardUri || srvUri;

  if (!connectionUri) {
    console.error('MongoDB Connection Error: Set MONGO_URI or MONGO_URI_STANDARD in server/.env.');
    process.exit(1);
  }

  if (standardUri && !standardUri.startsWith('mongodb://')) {
    console.error('MongoDB Connection Error: MONGO_URI_STANDARD must be an Atlas standard mongodb:// URI.');
    process.exit(1);
  }

  try {
    await mongoose.connect(connectionUri);
    console.log(standardUri ? 'MongoDB Connected using MONGO_URI_STANDARD.' : 'MongoDB Connected...');
  } catch (err) {
    console.error(standardUri ? 'MongoDB standard-URI connection failed:' : 'MongoDB Connection Error:', err.message);
    if (!standardUri && srvUri?.startsWith('mongodb+srv://') && hasSrvLookupFailure(err)) {
      console.error('This is an Atlas SRV DNS lookup failure. Set MONGO_URI_STANDARD to the standard mongodb:// URI from Atlas Connect, or use a DNS resolver that supports SRV records.');
    }
    process.exit(1);
  }
};

module.exports = connectDB;
