import mongoose from 'mongoose';
import dns from 'dns';

const schemaRegistry = (globalThis.__mongooseSchemas ??= new Map());

let cached = globalThis.mongoose;

if (!cached) {
  cached = globalThis.mongoose = { conn: null, promise: null, indexBuilds: new Map() };
}

function getMongoUri() {
  const uri = process.env.MONGO_DB_URI || process.env.MONGODB_URI || process.env.DATABASE_URL;
  if (!uri) {
    throw new Error('Please define DATABASE_URL or MONGO_DB_URI in the environment');
  }
  return uri;
}

function ensureIndexes() {
  return Promise.all(Object.values(mongoose.models).map((model) => {
    if (!cached.indexBuilds.has(model.modelName)) {
      cached.indexBuilds.set(
        model.modelName,
        model.createIndexes().catch((err) => {
          if (model.modelName === 'User' && (err.code === 85 || err.code === 86)) {
            console.warn('Legacy users.email_1 index found; it is replaced on the first login (or run scripts/migrate-mobile-login.mjs).');
            return;
          }
          console.error(`Could not build indexes for ${model.modelName}:`, err.message);
        })
      );
    }
    return cached.indexBuilds.get(model.modelName);
  }));
}

export function getDbConnection() {
  return mongoose.connection;
}

export function defineModel(name, schema, { reloadInDev = false } = {}) {
  schemaRegistry.set(name, schema);
  if (reloadInDev && process.env.NODE_ENV !== 'production') {
    delete mongoose.models[name];
  }
  return mongoose.models[name] || mongoose.model(name, schema);
}

async function dbConnect() {
  const MONGODB_URI = getMongoUri();

  try {
    dns.setServers(['8.8.8.8', '8.8.4.4']);
  } catch {
    // Ignore runtimes that do not support custom DNS resolvers.
  }

  if (cached.conn && mongoose.connection.readyState === 1) {
    await ensureIndexes();
    return cached.conn;
  }

  if (cached.conn && (mongoose.connection.readyState === 0 || mongoose.connection.readyState === 3)) {
    cached.conn = null;
    cached.promise = null;
  }

  if (!cached.promise) {
    cached.promise = mongoose.connect(MONGODB_URI, {
      bufferCommands: false,
      family: 4,
    }).catch((err) => {
      cached.promise = null;
      throw err;
    });
  }

  try {
    cached.conn = await cached.promise;
  } catch (err) {
    cached.promise = null;
    throw err;
  }

  await ensureIndexes();
  return cached.conn;
}

export default dbConnect;
