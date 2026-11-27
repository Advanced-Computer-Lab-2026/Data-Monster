const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
const mongoose = require('mongoose');

dotenv.config();
if (!process.env.MONGO_URI) dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const CourseOffering = require('../models/CourseOffering');
const { ROOM_CODE_FORMAT, normalizeRoomCode, normalizeExistingRoomCode } = require('../utils/roomCode');

const args = process.argv.slice(2);
const option = (name) => {
  const index = args.indexOf(name);
  return index < 0 ? null : args[index + 1] || null;
};

async function main() {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is missing. Set it in the project .env file.');
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 10000 });

  const restore = option('--restore');
  const backupDirectory = path.resolve(__dirname, '../migration-backups');
  if (restore) {
    const backupPath = path.resolve(restore);
    if (!backupPath.startsWith(`${backupDirectory}${path.sep}`) || !fs.existsSync(backupPath)) throw new Error('Choose a backup file inside server/migration-backups.');
    const backup = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
    if (!Array.isArray(backup.rooms)) throw new Error('The selected room backup is invalid.');
    const writes = backup.rooms.map(({ offeringId, slotId, room }) => ({ updateOne: { filter: { _id: offeringId, 'slots._id': slotId }, update: { $set: { 'slots.$.room': room } } } }));
    if (writes.length) await CourseOffering.bulkWrite(writes, { ordered: true });
    console.log(`Restored ${writes.length} room value(s) from ${backupPath}.`);
    return;
  }

  const offerings = await CourseOffering.find({}).select('slots').lean();
  const changes = [];
  const unresolvedCounts = new Map();
  for (const offering of offerings) {
    for (const slot of offering.slots || []) {
      const room = String(slot.room || '');
      if (normalizeRoomCode(room)) continue;
      const normalized = normalizeExistingRoomCode(room);
      if (normalized) changes.push({ offeringId: offering._id, slotId: slot._id, oldRoom: room, newRoom: normalized });
      else unresolvedCounts.set(room || '(empty)', (unresolvedCounts.get(room || '(empty)') || 0) + 1);
    }
  }

  console.log(`Checked ${offerings.length} offerings. ${changes.length} room value(s) can be normalized without changing their building/branch/floor/room digits.`);
  console.log(`${unresolvedCounts.size} distinct legacy value(s) need an explicit building/room mapping.`);
  for (const [room, count] of unresolvedCounts) console.log(`  ${JSON.stringify(room)}: ${count} slot(s)`);

  const mappingPath = option('--mapping');
  const mapping = mappingPath ? JSON.parse(fs.readFileSync(path.resolve(mappingPath), 'utf8')) : {};
  if (!mapping || typeof mapping !== 'object' || Array.isArray(mapping)) throw new Error('The mapping file must contain a JSON object of old room value to actual room code.');
  const unresolved = [...unresolvedCounts.keys()];
  const invalidMappings = unresolved.filter((room) => mapping[room] && !normalizeRoomCode(mapping[room]));
  const missingMappings = unresolved.filter((room) => !normalizeRoomCode(mapping[room]));
  if (invalidMappings.length) throw new Error(`Mapping values must match A1.105. Invalid source key(s): ${invalidMappings.map(JSON.stringify).join(', ')}`);

  const mappedChanges = [];
  if (mappingPath) {
    for (const offering of offerings) for (const slot of offering.slots || []) {
      const roomKey = String(slot.room || '(empty)');
      if (unresolvedCounts.has(roomKey) && normalizeRoomCode(mapping[roomKey])) {
        mappedChanges.push({ offeringId: offering._id, slotId: slot._id, oldRoom: String(slot.room || ''), newRoom: normalizeRoomCode(mapping[roomKey]) });
      }
    }
  }
  const allChanges = [...changes, ...mappedChanges];
  if (!args.includes('--apply')) {
    if (missingMappings.length) console.log(`Preview only. Supply --mapping <file> and --apply after assigning real room codes. Format: ${ROOM_CODE_FORMAT}`);
    else if (allChanges.length) console.log('Preview only. Add --apply to save these room-code changes.');
    else console.log('All room values already match the required format.');
    return;
  }
  if (missingMappings.length) throw new Error(`No changes applied. Add real room codes for: ${missingMappings.map(JSON.stringify).join(', ')}`);

  if (!allChanges.length) { console.log('No room changes are needed.'); return; }
  fs.mkdirSync(backupDirectory, { recursive: true });
  const backupPath = path.join(backupDirectory, `rooms-before-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  fs.writeFileSync(backupPath, JSON.stringify({ createdAt: new Date().toISOString(), rooms: allChanges.map(({ offeringId, slotId, oldRoom }) => ({ offeringId, slotId, room: oldRoom })) }, null, 2));
  await CourseOffering.bulkWrite(allChanges.map(({ offeringId, slotId, newRoom }) => ({ updateOne: { filter: { _id: offeringId, 'slots._id': slotId }, update: { $set: { 'slots.$.room': newRoom } } } })), { ordered: true });
  console.log(`Updated ${allChanges.length} room value(s). Backup: ${backupPath}`);
}

main().catch((error) => { console.error(`Room-code migration failed: ${error.message}`); process.exitCode = 1; }).finally(() => mongoose.disconnect());
