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
