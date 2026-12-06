import { MongoClient, type Collection } from 'mongodb';
import type { DraftRecord, DraftState, LogEntry, Roster, Team } from '@draft/shared';

/** The durable part of a room (no connections, hover or votes). */
export interface StoredRoom {
  id: string;
  draftNumber: number;
  draft: DraftState;
  log: LogEntry[];
  names: Record<Team, string>;
  tokens: Record<Team, string | null>;
  roster: Roster | null;
  lastNames: string[];
  nextLogId: number;
  savedDrafts: number;
  createdAt: string;
  updatedAt: string;
}

export interface Repo {
  loadRoom(id: string): Promise<StoredRoom | null>;
  saveRoom(room: StoredRoom): Promise<void>;
  saveDraft(record: DraftRecord): Promise<void>;
  /** Newest first. */
  listDrafts(roomId: string): Promise<DraftRecord[]>;
  getDraft(roomId: string, number: number): Promise<DraftRecord | null>;
  close(): Promise<void>;
}

const clone = <T>(v: T): T => structuredClone(v);

/** Used for tests and local development (data lives as long as the process). */
export class MemoryRepo implements Repo {
  private rooms = new Map<string, StoredRoom>();
  private drafts = new Map<string, DraftRecord[]>();

  async loadRoom(id: string) {
    const r = this.rooms.get(id);
    return r ? clone(r) : null;
  }
  async saveRoom(room: StoredRoom) {
    this.rooms.set(room.id, clone(room));
  }
  async saveDraft(record: DraftRecord) {
    const list = (this.drafts.get(record.roomId) ?? []).filter((d) => d.number !== record.number);
    list.push(clone(record));
    this.drafts.set(record.roomId, list);
  }
  async listDrafts(roomId: string) {
    return clone([...(this.drafts.get(roomId) ?? [])].sort((a, b) => b.number - a.number));
  }
  async getDraft(roomId: string, number: number) {
    const d = this.drafts.get(roomId)?.find((x) => x.number === number);
    return d ? clone(d) : null;
  }
  async close() {}
}

type RoomDoc = Omit<StoredRoom, 'id'> & { _id: string };

/** Permanent storage on MongoDB (e.g. a free Atlas M0 cluster). */
export class MongoRepo implements Repo {
  private constructor(
    private client: MongoClient,
    private rooms: Collection<RoomDoc>,
    private drafts: Collection<DraftRecord>,
  ) {}

  static async connect(uri: string, dbName = 'lol-draft'): Promise<MongoRepo> {
    const client = new MongoClient(uri, { serverSelectionTimeoutMS: 15000 });
    await client.connect();
    const db = client.db(dbName);
    const drafts = db.collection<DraftRecord>('drafts');
    await drafts.createIndex({ roomId: 1, number: 1 }, { unique: true });
    return new MongoRepo(client, db.collection<RoomDoc>('rooms'), drafts);
  }

  async loadRoom(id: string) {
    const doc = await this.rooms.findOne({ _id: id });
    if (!doc) return null;
    const { _id, ...rest } = doc;
    return { id: _id, ...rest };
  }
  async saveRoom(room: StoredRoom) {
    const { id, ...rest } = room;
    await this.rooms.replaceOne({ _id: id }, rest, { upsert: true });
  }
  async saveDraft(record: DraftRecord) {
    await this.drafts.replaceOne({ roomId: record.roomId, number: record.number }, record, { upsert: true });
  }
  async listDrafts(roomId: string) {
    return this.drafts.find({ roomId }, { projection: { _id: 0 } }).sort({ number: -1 }).toArray();
  }
  async getDraft(roomId: string, number: number) {
    return this.drafts.findOne({ roomId, number }, { projection: { _id: 0 } });
  }
  async close() {
    await this.client.close();
  }
}
