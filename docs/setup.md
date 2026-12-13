# セットアップ手順

## 前提

- mise で Bun 1.2.18 と Node.js 26.13.0 を管理する。Void CLI は Node.js を使用する。
- 開発時は Cloudflare の認証情報なしで起動する。GitHub OAuth の実際のログインには GitHub OAuth アプリの設定が必要である。本番構成は [設計書](./design.md) を参照する。

## ローカル開発

初回コミットがリモートに反映された後は、次の手順で取得して起動する。既存の作業フォルダーでは clone と cd を省略する。

```powershell
gh repo clone cocor-au-lait/hayaoshi
cd hayaoshi
mise install
mise exec -- bun install --frozen-lockfile
mise exec -- bun x lefthook install
if (-not (Test-Path .env)) {
  [IO.File]::WriteAllText((Join-Path (Get-Location) '.env'), "AUTH_GITHUB_CLIENT_ID=local-placeholder`nAUTH_GITHUB_CLIENT_SECRET=local-placeholder`n", [Text.UTF8Encoding]::new($false))
}
mise exec -- bun run dev
```

起動先は端末の表示を確認する。既定は http://localhost:5173 である。ビルド確認は mise exec -- bun run build で行う。

## スターターを再生成する場合

新規の空ディレクトリに適用する手順である。

```powershell
git init -b main
mise exec -- bun init -y
mise exec -- bun add -d --exact void@1.14.0
mise exec -- bun x void init --toolchain vite-plus --framework react --starter sqlite --deploy none
```

選択肢は Vite+ または Vite、React・Vue・Svelte・Solid、SQLite・PostgreSQL・MySQL・Static、Cloudflare・Void Platform・後で設定である。Git は先に初期化済みなら既存設定を使用する。

## Cloudflare へのデプロイ

1. Workers Free のアカウントと使用量を確認する。R2 Standard の購読と非公開バケットを準備し、公開アクセスを無効にして Worker にバインドする。検証用と本番用を分離する場合は別の Worker・DB・バケットを使用する。
2. GitHub OAuth の本番コールバックと許可対象を設定し、OAuth シークレットとホスト許可リストをサーバー側で管理する。秘密値は Void のシークレット管理を使用する。
3. D1 マイグレーション、Durable Object のクラスとマイグレーション、R2 の削除と利用上限を確認する。画像中心の負荷試験を経て全体上限を確定する。
4. `mise exec -- bun x void deploy --platform cloudflare` で対象アカウントを確認して手動公開する。Durable Object のクラス変更を伴う場合は CLI の指示を確認し、必要に応じて `--atomic` を指定する。アトミックデプロイは準備完了の確認前に新バージョンへトラフィックを切り替える。

- [Void Quickstart](https://void.cloud/guide/quickstart)
- [Void CLI Project Setup](https://void.cloud/reference/cli/setup)
- [Void Deployment](https://void.cloud/guide/deployment)
- [Cloudflare R2 Standard の料金](https://developers.cloudflare.com/r2/pricing/)

## UI コンポーネント

Tailwind CSS の設定は pages/style.css、shadcn/ui の設定は components.json に置く。コンポーネントは mise exec -- bun x shadcn@latest add button のように追加し、src/components/ui に生成したコードを管理する。

画面のスタイルは Tailwind CSS のユーティリティと shadcn/ui コンポーネントを使用する。色などの共通トークンは pages/style.css に集約し、現在の値は仮設定である。

コミット時は Lefthook が Vite+ のフォーマット・lint・型検査を実行する。依存関係のインストール時にフックを設定し、必要に応じて mise exec -- bun x lefthook install で再設定する。検査はリポジトリ全体に対して行う。

## GitHub 認証の準備

GitHub 認証のテーブルとマイグレーションを用意している。ローカルでログインせず画面を確認する場合も、Void が認証設定を読み込むため、Git 管理外の .env に AUTH_GITHUB_CLIENT_ID=local-placeholder と AUTH_GITHUB_CLIENT_SECRET=local-placeholder を設定する。実際の GitHub ログインを確認する場合は OAuth アプリの値に置き換える。仮の値ではログインできない。本番では OAuth アプリのコールバック、秘密値、およびホストとして許可する GitHub の数値 ID をカンマ区切りにした ALLOWED_GITHUB_IDS を設定する。許可リストが未設定の場合、ホスト権限確認 API は拒否する。許可されたアカウントのみがルームを作成できる。GitHub OAuth の設定後にログインから実際のルーム作成まで確認する。

## 利用量と自動削除

本番のルーム作成はホスト 1 人につき同時に 1 室、24 時間につき 20 回までである。部屋への HTTP 接続はアプリ全体で 24 時間につき 5,000 回、GitHub 認証の開始とコールバックは合計 100 回、1 部屋あたりメッセージ 10,000 件、画像の保存 60 回と取得 1,000 回を上限とする。固定窓は最初の操作から 24 時間で更新される。上限は予告なく料金が増えるリスクを減らすためのものであり、他の Cloudflare リソースを含めた請求額の上限ではない。

部屋は 6 時間後に利用できなくなり、15 分ごとの定期処理で画像と状態を削除する。R2 の `rooms/` 配下には、削除漏れに備える 24 時間のライフサイクルを設定する。Cloudflare の R2 Standard は無料枠を超えると従量課金される。Workers と Durable Objects の利用上限・課金通知は R2 の費用を上限で止めるものではないため、アカウント全体の使用量と請求を継続して確認する。

GitHub の許可リストはユーザー名ではなく数値 ID で指定する。Void の `secret put` を使い、値をリポジトリに保存しない。ルームの一覧、問題、回答、参加用トークンは公開しない。
