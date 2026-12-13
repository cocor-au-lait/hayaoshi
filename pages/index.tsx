import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import "./style.css";

const roomNames = ["ぷりん", "だんご", "かすてら", "まかろん"];
const animalNames = ["きつね", "らっこ", "ねこ", "うさぎ"];
const roomIcons = ["🍮", "🍡", "🍰", "🍪"];
const animalIcons = ["🦊", "🦦", "🐈", "🐇"];

function randomIndex(length: number) {
  return Math.floor(Math.random() * length);
}

export default function HomePage() {
  const [roomIndex, setRoomIndex] = useState(0);
  const [animalIndex, setAnimalIndex] = useState(0);
  const [roomName, setRoomName] = useState(() => roomNames[roomIndex]);
  const [hostName, setHostName] = useState(() => animalNames[animalIndex]);
  const [code, setCode] = useState("");

  useEffect(() => {
    shuffleRoom();
    shuffleHost();
  }, []);

  function shuffleRoom() {
    const index = randomIndex(roomNames.length);
    setRoomIndex(index);
    setRoomName(roomNames[index]);
  }

  function shuffleHost() {
    const index = randomIndex(animalNames.length);
    setAnimalIndex(index);
    setHostName(animalNames[index]);
  }

  return (
    <main className="home">
      <header className="topbar">
        <a className="brand" href="/">🎈 <span>はやおしのへや</span></a>
        <span className="badge">開発中</span>
      </header>
      <section className="hero">
        <p className="eyebrow">みんなであつまって、ひらめきを競おう</p>
        <h1>ひらめいたら、<br /><span>いちばんに。</span></h1>
        <p className="intro">好きな問題を持ち寄って、友だちと早押しクイズ。<br />観戦だけでも楽しめる、小さなクイズのへや。</p>
        <div className="illustration" aria-hidden="true"><span>💡</span><span>⚡</span><span>🎉</span></div>
      </section>
      <section className="choices" aria-label="ルームの操作">
        <article className="card create">
          <div className="card-icon">✨</div>
          <h2>へやをつくる</h2>
          <p>ホストになって、クイズをはじめよう。</p>
          <label htmlFor="room-name">へやの名前</label>
          <div className="field"><span aria-hidden="true">{roomIcons[roomIndex]}</span><input id="room-name" maxLength={30} value={roomName} onChange={(event) => setRoomName(event.target.value)} /><button type="button" onClick={shuffleRoom} aria-label="へやの名前を再抽選">↻</button></div>
          <label htmlFor="host-name">あなたの名前</label>
          <div className="field"><span aria-hidden="true">{animalIcons[animalIndex]}</span><input id="host-name" maxLength={30} value={hostName} onChange={(event) => setHostName(event.target.value)} /><button type="button" onClick={shuffleHost} aria-label="あなたの名前を再抽選">↻</button></div>
          <Button className="action" disabled>へやをつくる</Button>
          <small>ルーム作成機能を準備中です</small>
        </article>
        <article className="card join">
          <div className="card-icon">🔑</div>
          <h2>へやにはいる</h2>
          <p>教えてもらったコードで参加しよう。</p>
          <label htmlFor="room-code">ルームコード</label>
          <div className="field"><input id="room-code" placeholder="コードを入力" autoComplete="off" value={code} onChange={(event) => setCode(event.target.value)} /></div>
          <Button className="action" variant="outline" disabled>へやにはいる</Button>
          <small>入室機能を準備中です</small>
          <div className="note">👀 <span>参加するか、観戦するかは入室時に選べます。</span></div>
        </article>
      </section>
      <footer>ひらめきが集まる場所。</footer>
    </main>
  );
}
