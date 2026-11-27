'use strict';

const { MongoClient } = require('mongodb');
const config = require('./config');

let client = null;
let database = null;

function assertConfigured() {
  if (!config.mongo.uri) {
    throw new Error('MONGODB_URI não configurado.');
  }
}

async function connect() {
  if (database) return database;
  assertConfigured();
  client = new MongoClient(config.mongo.uri, {
    connectTimeoutMS: config.mongo.connectTimeoutMS,
    serverSelectionTimeoutMS: config.mongo.serverSelectionTimeoutMS,
    retryWrites: true,
  });
  await client.connect();
  database = client.db(config.mongo.database);
  return database;
}

async function getDb() {
  return connect();
}

async function collection(name) {
  return (await connect()).collection(name);
}

async function withTransaction(work) {
  const db = await connect();
  const session = client.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await work(db, session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

async function ping() {
  const db = await connect();
  await db.command({ ping: 1 });
  return true;
}

async function close() {
  if (client) await client.close();
  client = null;
  database = null;
}

module.exports = { connect, getDb, collection, withTransaction, ping, close };
