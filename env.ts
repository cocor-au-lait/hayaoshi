import { defineEnv, string } from "void/env";

export default defineEnv({
  // GitHub OAuth の認証情報は本番環境の秘密情報として管理する。
  AUTH_GITHUB_CLIENT_ID: string(),
  AUTH_GITHUB_CLIENT_SECRET: string(),
  // GitHub の数値ユーザー ID をカンマ区切りで設定する。未設定ならホスト権限を与えない。
  ALLOWED_GITHUB_IDS: string().optional(),
});
