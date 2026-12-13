import { defineEnv, string } from "void/env";

export default defineEnv({
  // GitHub の数値ユーザー ID をカンマ区切りで設定する。未設定ならホスト権限を与えない。
  ALLOWED_GITHUB_IDS: string().optional(),
});
