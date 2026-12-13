import { sql } from "void/db";
import { integer, sqliteTable, text } from "void/schema-d1";

// 既存のローカル DB の適用済みマイグレーションとの互換性を保つ。
export const messages = sqliteTable("messages", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  text: text("text").notNull(),
  createdAt: text("created_at")
    .notNull()
    .default(sql`(datetime('now'))`),
});

// ホストごとに有効なルームを一つだけ確保し、招待コードの衝突を防ぐ。
export const hostRooms = sqliteTable("host_rooms", {
  hostId: text("host_id").primaryKey(),
  code: text("code").notNull().unique(),
  expiresAt: integer("expires_at").notNull(),
});
