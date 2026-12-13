# セットアップ手順

## 前提

- Node.js 24.22 以上の 24 系、または 26.12 以上を使用する。初期セットアップの構成は Node.js 24.24.0、npm 11.21.3、Void 1.14.0 である。
- 開発時は Cloudflare の認証情報なしで起動する。本番構成は [設計書](./design.md) を参照する。

## ローカル開発

初回コミットがリモートに反映された後は、次の手順で取得して起動する。既存の作業フォルダーでは clone と cd を省略する。

```powershell
gh repo clone cocor-au-lait/hayaoshi
cd hayaoshi
npm ci
npm exec -- void prepare
npm run dev
```

Windows で npm の PowerShell スクリプトが実行ポリシーで止まる場合は npm.cmd を使う。Windows で better-sqlite3 のビルドが C++ ツールセット不足で失敗する場合、現行スターターは npm ci --ignore-scripts の後に npm exec -- void prepare を実行して起動できる。ネイティブビルドが必要な機能を追加した場合は C++ ツールセットを導入して通常の npm ci を実行する。起動先は端末の表示を確認する。既定は http://localhost:5173 である。ビルド確認は npm run build で行う。

## スターターを再生成する場合

新規の空ディレクトリに適用する手順である。

```powershell
git init -b main
npm init -y
npm pkg set "packageManager=npm@11.21.3" "type=module"
npm install -D --save-exact void@1.14.0
npm exec -- void init --toolchain vite-plus --framework react --starter sqlite --deploy none
```

選択肢は Vite+ または Vite、React・Vue・Svelte・Solid、SQLite・PostgreSQL・MySQL・Static、Cloudflare・Void Platform・後で設定である。Git は先に初期化済みなら既存設定を使用する。

## 本番公開前

1. Workers Free のアカウントと使用量を確認する。R2 Standard の購読と非公開バケットを準備し、公開アクセスを無効にして Worker にバインドする。検証用と本番用は別リソースにする。
2. GitHub OAuth の本番コールバックと許可対象を設定し、OAuth シークレットとホスト許可リストをサーバー側で管理する。秘密値は Void のシークレット管理を使用する。
3. D1 マイグレーション、Durable Object のクラスとマイグレーション、R2 の削除と利用上限を確認する。画像中心の負荷試験を経て全体上限を確定する。
4. アプリ機能の実装・検証後、初回は `npm exec -- void deploy --platform cloudflare` で対象アカウントを確認して手動公開する。以降の自動デプロイは信頼済みブランチに限定する。

- [Void Quickstart](https://void.cloud/guide/quickstart)
- [Void CLI Project Setup](https://void.cloud/reference/cli/setup)
- [Void Deployment](https://void.cloud/guide/deployment)
- [Cloudflare R2 Standard の料金](https://developers.cloudflare.com/r2/pricing/)
