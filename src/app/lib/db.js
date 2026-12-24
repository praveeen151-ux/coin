import mongoose from 'mongoose';
import dns from 'dns';

const CF_CONTEXT_SYMBOL = Symbol.for('__cloudflare-context__');

function getCfContext() {
  return typeof globalThis !== 'undefined' ? globalThis[CF_CONTEXT_SYMBOL] || null : null;
}

function isCloudflareWorkers() {
  return (
    typeof globalThis !== 'undefined' &&
    (Boolean(getCfContext()) ||
      globalThis.navigator?.userAgent === 'Cloudflare-Workers')
  );
}

const schemaRegistry = (globalThis.__mongooseSchemas ??= new Map());
const isolateIndexedModels = (globalThis.__mongooseIndexedModels ??= new Set());

let cached = globalThis.mongoose;

if (!cached) {
  cached = globalThis.mongoose = { conn: null, promise: null, indexBuilds: new Map() };
}

function getMongoUri() {
  const uri = process.env.MONGO_DB_URI || process.env.MONGODB_URI || process.env.DATABASE_URL;
  if (!uri) {
    throw new Error('Please define the DATABASE_URL or MONGO_DB_URI environment variable inside .env.local');
  }
  return uri;
}

// Register all known schemas on a request-scoped connection and build missing indexes once per isolate.
function attachSchemas(conn) {
  for (const [name, schema] of schemaRegistry) {
    if (!conn.models[name]) {
      conn.model(name, schema);
    }
  }
}

async function ensureWorkerIndexes(conn) {
  const pending = [];
  for (const [name, model] of Object.entries(conn.models)) {
    if (isolateIndexedModels.has(name)) continue;
    pending.push(
      model.createIndexes()
        .then(() => {
          isolateIndexedModels.add(name);
        })
        .catch((err) => {
          if (name === 'User' && (err.code === 85 || err.code === 86)) {
            isolateIndexedModels.add(name);
            console.warn('Legacy users.email_1 index found; it is replaced on the first login (or run scripts/migrate-mobile-login.mjs).');
            return;
          }
          console.error(`⚠️ Could not build indexes for ${name}:`, err.message);
        })
    );
  }
  if (pending.length) await Promise.all(pending);
}

// Models are imported before the connection opens, and with bufferCommands off Mongoose's
// automatic index build fails silently at that point, so unique indexes (wallet per user,
// unique Txid, ...) would never be created. Build each model's indexes once per process,
// after connecting. createIndexes() only adds missing indexes and is a no-op otherwise.
function ensureIndexes() {
  return Promise.all(Object.values(mongoose.models).map((model) => {
    if (!cached.indexBuilds.has(model.modelName)) {
      cached.indexBuilds.set(
        model.modelName,
        model.createIndexes().catch((err) => {
          // 85/86: an index with this name exists with older options. For users that's the
          // pre-mobile-login email index, which lib/userIndexes.js replaces on the first login.
          if (model.modelName === 'User' && (err.code === 85 || err.code === 86)) {
            console.warn('Legacy users.email_1 index found; it is replaced on the first login (or run scripts/migrate-mobile-login.mjs).');
            return;
          }
          console.error(`⚠️ Could not build indexes for ${model.modelName}:`, err.message);
        })
      );
    }
    return cached.indexBuilds.get(model.modelName);
  }));
}

async function connectCloudflareRequest(cfCtx) {
  if (cfCtx.__mongooseConn && cfCtx.__mongooseConn.readyState === 1) {
    attachSchemas(cfCtx.__mongooseConn);
    await ensureWorkerIndexes(cfCtx.__mongooseConn);
    return cfCtx.__mongooseConn;
  }

  if (!cfCtx.__mongoosePromise) {
    const uri = getMongoUri();
    const conn = mongoose.createConnection(uri, {
      bufferCommands: false,
      family: 4,
      autoIndex: false,
      autoCreate: false,
      maxPoolSize: 5,
      minPoolSize: 0,
      serverSelectionTimeoutMS: 12000,
    });
    // Detach per-request connections from mongoose.connections so warm Worker isolates never accumulate references
    const idx = mongoose.connections.indexOf(conn);
    if (idx > 0) mongoose.connections.splice(idx, 1);

    cfCtx.__mongoosePromise = conn.asPromise()
      .then((readyConn) => {
        attachSchemas(readyConn);
        cfCtx.__mongooseConn = readyConn;
        return readyConn;
      })
      .catch((err) => {
        cfCtx.__mongoosePromise = null;
        conn.destroy?.(true).catch?.(() => {});
        throw err;
      });
  }

  const readyConn = await cfCtx.__mongoosePromise;
  attachSchemas(readyConn);
  await ensureWorkerIndexes(readyConn);
  return readyConn;
}

export function getDbConnection() {
  return getCfContext()?.__mongooseConn || mongoose.connection;
}

function getActiveModel(name, fallback) {
  const conn = getCfContext()?.__mongooseConn;
  if (!conn) return fallback;
  return conn.models[name] || conn.model(name, schemaRegistry.get(name));
}

export function defineModel(name, schema, { reloadInDev = false } = {}) {
  schemaRegistry.set(name, schema);
  if (reloadInDev && process.env.NODE_ENV !== 'production') {
    delete mongoose.models[name];
  }
  const baseModel = mongoose.models[name] || mongoose.model(name, schema);

  if (typeof Proxy === 'undefined') return baseModel;

  return new Proxy(baseModel, {
    get(target, prop) {
      const active = getActiveModel(name, target);
      const value = Reflect.get(active, prop, active);
      if (typeof value === 'function' && prop !== 'constructor' && !/^[A-Z]/.test(String(prop))) {
        return value.bind(active);
      }
      return value;
    },
    set(target, prop, value) {
      const active = getActiveModel(name, target);
      return Reflect.set(active, prop, value, active);
    },
    has(target, prop) {
      const active = getActiveModel(name, target);
      return Reflect.has(active, prop);
    },
    construct(target, args) {
      const active = getActiveModel(name, target);
      return Reflect.construct(active, args, active);
    },
  });
}

async function dbConnect() {
  const cfCtx = getCfContext();
  if (cfCtx) {
    // Isolate TCP sockets and connection promises per Worker request context so workerd
    // never cancels or rejects I/O across concurrent or sequential requests.
    return connectCloudflareRequest(cfCtx);
  }

  const MONGODB_URI = getMongoUri();

  // Force Node.js to use Google DNS for SRV lookups on Node; Cloudflare Workers does not implement dns.setServers
  if (!isCloudflareWorkers()) {
    try {
      dns.setServers(['8.8.8.8', '8.8.4.4']);
    } catch {
      // Ignore in runtimes where dns.setServers is unsupported
    }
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
    const opts = {
      bufferCommands: false,
      family: 4,
    };

    cached.promise = mongoose.connect(MONGODB_URI, opts).then((mongoose) => {
      return mongoose;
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
