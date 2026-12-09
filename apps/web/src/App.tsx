import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Socket } from "socket.io-client";
import {
  connectRealtime,
  getChannels,
  getMessages,
  postMessage,
  type Channel,
  type Message,
  type MessagePostedEvent,
} from "./api";
const MAX_LENGTH = 4000;
const COUNTER_FROM = 3500;
/**
 * Skeleton screen: pick a channel, read messages, post one, see others' messages live.
 * Works on laptops and phones; installable as a PWA when served over HTTPS (or localhost).
 */
export default function App() {
  const [user, setUser] = useState(() => localStorage.getItem("devUser") ?? "");
  const [loggedIn, setLoggedIn] = useState(() => Boolean(localStorage.getItem("devUser")));
  const [channels, setChannels] = useState<Channel[]>([]);
  const [channel, setChannel] = useState("general");
  const [messages, setMessages] = useState<Message[]>([]);
  const [loadedChannel, setLoadedChannel] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [socket, setSocket] = useState<Socket | null>(null);
  const listEnd = useRef<HTMLDivElement>(null);
  const messageInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    getChannels()
      .then(setChannels)
      .catch(() => setError("Cannot reach the API. Is `npm run dev:api` running?"));
    const s = connectRealtime();
    setSocket(s);
    return () => {
      s.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!socket) return;
    let active = true;
    setMessages([]);
    setLoadedChannel(null);
    getMessages(channel)
      .then((loadedMessages) => {
        if (!active) return;
        setMessages((currentMessages) => {
          const loadedIds = new Set(loadedMessages.map((message) => message.messageId));
          return [
            ...loadedMessages,
            ...currentMessages.filter((message) => !loadedIds.has(message.messageId)),
          ];
        });
        setLoadedChannel(channel);
      })
      .catch(() => {
        if (active) setError("Cannot load messages");
      });
    socket.emit("join", channel);
    const onEvent = (event: MessagePostedEvent) => {
      if (!active || event.type !== "message.posted" || event.payload.channelId !== channel) return;
      setMessages((prev) =>
        prev.some((m) => m.messageId === event.payload.messageId)
          ? prev
          : [...prev, { ...event.payload, author: event.actor, occurredAt: event.occurredAt }],
      );
    };
    socket.on("event", onEvent);
    return () => {
      active = false;
      socket.emit("leave", channel);
      socket.off("event", onEvent);
    };
  }, [socket, channel]);

  useEffect(() => {
    listEnd.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function send(e: FormEvent) {
    e.preventDefault();
    const text = draft.trim();
        if (!text || text.length > MAX_LENGTH) return;
    setDraft("");
    try {
      await postMessage(channel, text, user);
    } catch (err) {
      setError(`Send failed (${(err as Error).message})`);
    }
  }

  function insertEmoji(emoji: string) {
    const input = messageInput.current;
    if (!input) return;

    const start = input.selectionStart ?? draft.length;
    const end = input.selectionEnd ?? start;
    const nextDraft = `${draft.slice(0, start)}${emoji}${draft.slice(end)}`;
    setDraft(nextDraft);
    requestAnimationFrame(() => {
      input.focus();
      input.setSelectionRange(start + emoji.length, start + emoji.length);
    });
  }

  function login(e: FormEvent) {
    e.preventDefault();
    if (!user.trim()) return;
    localStorage.setItem("devUser", user.trim());
    setLoggedIn(true);
  }
    const draftLength = draft.trim().length;
  const tooLong = draftLength > MAX_LENGTH;
  const showCounter = draftLength >= COUNTER_FROM;
  if (!loggedIn) {
    return (
      <main className="login">
        <h1>app-ata 😊</h1>
        <p className="muted">Dev login: your GitHub username</p>
        <form onSubmit={login}>
          <input value={user} onChange={(e) => setUser(e.target.value)} placeholder="octocat" autoCapitalize="none" autoFocus />
          <button type="submit">Enter</button>
        </form>
      </main>
    );
  }

  return (
    <main className="app">
      <header className="tabs">
        {channels.map((c) => (
          <button key={c.id} className={c.id === channel ? "tab active" : "tab"} onClick={() => setChannel(c.id)}>
            #{c.name}
          </button>
        ))}
      </header>
      {error && (
        <p className="error" onClick={() => setError(null)}>
          {error}
        </p>
      )}
      <ul className="messages">
        {loadedChannel === channel && messages.length === 0 && (
          <li className="empty-state">No messages yet. Say hi 👋</li>
        )}
        {messages.map((m) => (
          <li key={m.messageId}>
            <b>{m.author}</b>
            <span>{m.text}</span>
          </li>
        ))}
        <div ref={listEnd} />
      </ul>
      <form className="composer" onSubmit={send}>
        <input
          ref={messageInput}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={`Message #${channel}`}
        />
        <button type="button" className="emoji-button" aria-label="Insert 😄" onClick={() => insertEmoji("😄")}>
          😄
        </button> 
         <button type="button" className="emoji-button" aria-label="Insert ✌️" onClick={() => insertEmoji("✌️")}>
          ✌️
        </button>
                {showCounter && (
          <span className={tooLong ? "counter over" : "counter"} aria-live="polite">
            {draftLength} / {MAX_LENGTH}
          </span>
        )}
        <button type="submit" disabled={tooLong}>
          Send
        </button>
       
      </form>
      
    </main>
  );
}
