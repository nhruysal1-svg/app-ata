import { describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { EventBus } from "../src/bus";
import { InMemoryEventStore, type StoredEvent } from "../src/eventStore";

async function setup() {
  const store = new InMemoryEventStore();
  const bus = new EventBus();
  const published: StoredEvent[] = [];
  bus.subscribe("message.posted", (e) => {
    published.push(e);
  });
  const app = await buildApp({ store, bus });
  return { app, store, published };
}

describe("POST /channels/:id/messages", () => {
  it("appends a message.posted event and publishes it", async () => {
    const { app, store, published } = await setup();
    const res = await app.inject({
      method: "POST",
      url: "/channels/general/messages",
      headers: { "x-dev-user": "octocat" },
      payload: { text: "hello class" },
    });
    expect(res.statusCode).toBe(201);
    expect(await store.list()).toHaveLength(1);
    expect(published).toHaveLength(1);
    expect(published[0]!.actor).toBe("octocat");
  });

  it("requires a user", async () => {
    const { app } = await setup();
    const res = await app.inject({ method: "POST", url: "/channels/general/messages", payload: { text: "hi" } });
    expect(res.statusCode).toBe(401);
  });

  it("rejects empty text", async () => {
    const { app, store } = await setup();
    const res = await app.inject({
      method: "POST",
      url: "/channels/general/messages",
      headers: { "x-dev-user": "octocat" },
      payload: { text: "   " },
    });
    expect(res.statusCode).toBe(400);
    expect(await store.list()).toHaveLength(0);
  });

  it("accepts the peace emoji in normal message text", async () => {
    const { app, store } = await setup();
    const res = await app.inject({
      method: "POST",
      url: "/channels/general/messages",
      headers: { "x-dev-user": "octocat" },
      payload: { text: "See you there ✌️" },
    });
    expect(res.statusCode).toBe(201);
    expect(await store.list()).toMatchObject([
      { payload: { text: "See you there ✌️" } },
    ]);
  });

  it("returns 404 for unknown channels", async () => {
    const { app } = await setup();
    const res = await app.inject({
      method: "POST",
      url: "/channels/nope/messages",
      headers: { "x-dev-user": "octocat" },
      payload: { text: "hi" },
    });
    expect(res.statusCode).toBe(404);
  });
});

describe("GET /channels/:id/messages", () => {
  it("lists messages of one channel in order", async () => {
    const { app } = await setup();
    for (const [channel, text] of [["general", "one"], ["random", "other"], ["general", "two"]]) {
      await app.inject({
        method: "POST",
        url: `/channels/${channel}/messages`,
        headers: { "x-dev-user": "octocat" },
        payload: { text },
      });
    }
    const res = await app.inject({ method: "GET", url: "/channels/general/messages" });
    expect(res.json().map((m: { text: string }) => m.text)).toEqual(["one", "two"]);
  });
});

describe("EventBus", () => {
  it("keeps going when one handler throws", async () => {
    const errors: unknown[] = [];
    const bus = new EventBus((err) => errors.push(err));
    let called = false;
    bus.subscribe("*", () => {
      throw new Error("boom");
    });
    bus.subscribe("*", () => {
      called = true;
    });
    const store = new InMemoryEventStore();
    const app = await buildApp({ store, bus });
    const res = await app.inject({
      method: "POST",
      url: "/channels/general/messages",
      headers: { "x-dev-user": "octocat" },
      payload: { text: "hi" },
    });
    expect(res.statusCode).toBe(201);
    expect(called).toBe(true);
    expect(errors).toHaveLength(1);
  });
});
