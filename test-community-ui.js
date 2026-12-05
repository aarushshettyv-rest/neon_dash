"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

class Element {
  constructor(tagName) {
    this.tagName = tagName;
    this.children = [];
    this.dataset = {};
    this.listeners = {};
    this.attributes = {};
    this.className = "";
    this.hidden = false;
    this.disabled = false;
    this.style = {
      setProperty(name, value) {
        this[name] = value;
      },
    };
    this.classList = {
      add: (name) => {
        if (!this.className.split(/\s+/).includes(name)) {
          this.className = `${this.className} ${name}`.trim();
        }
      },
    };
  }

  set textContent(value) {
    this._textContent = String(value);
    this.children = [];
  }

  get textContent() {
    return `${this._textContent || ""}${this.children.map((child) => child.textContent).join("")}`;
  }

  appendChild(child) {
    this.children.push(child);
    return child;
  }

  replaceChildren(...children) {
    this.children = children;
  }

  addEventListener(type, listener) {
    (this.listeners[type] ||= []).push(listener);
  }

  async dispatch(type, event = {}) {
    const dispatchedEvent = {
      target: this,
      currentTarget: this,
      preventDefault() {},
      ...event,
    };
    for (const listener of this.listeners[type] || []) {
      await listener(dispatchedEvent);
    }
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
  }

  removeAttribute(name) {
    delete this.attributes[name];
  }
}

function find(root, predicate) {
  if (predicate(root)) return root;
  for (const child of root.children) {
    const match = find(child, predicate);
    if (match) return match;
  }
  return null;
}

function findAll(root, predicate, matches = []) {
  if (predicate(root)) matches.push(root);
  for (const child of root.children) findAll(child, predicate, matches);
  return matches;
}

async function run() {
  const elements = new Map();
  for (const id of ["community-modal", "community-content", "community-status", "community-close"]) {
    elements.set(id, new Element("div"));
  }
  const tabs = ["profile", "achievements", "shop", "levels", "moderation"].map((page) => {
    const tab = new Element("button");
    tab.dataset.communityPage = page;
    return tab;
  });
  const document = {
    visibilityState: "hidden",
    getElementById: (id) => elements.get(id),
    createElement: (tagName) => new Element(tagName),
    querySelectorAll: () => tabs,
  };
  const window = {
    location: { href: "http://localhost:8000/?old=1" },
    addEventListener() {},
    setInterval() {},
  };
  global.document = document;
  global.window = window;
  vm.runInThisContext(fs.readFileSync("community.js", "utf8"), { filename: "community.js" });

  const items = [
    {
      item_id: "gradient_sunset",
      title: "Sunset Gradient",
      item_type: "gradient",
      price: 250,
      item_data: { from: "#ff4f81", to: "#ffb347" },
    },
    {
      item_id: "effect_spark",
      title: "Spark Trail",
      item_type: "effect",
      price: 500,
      item_data: { color: "#ffd43b", style: "spark" },
    },
  ];
  const publicProfile = {
    username: "NeonTester",
    skin: "cube",
    base_color: "#44ddff",
    is_public: true,
    badges: [],
  };
  const userId = "01234567-89ab-cdef-0123-456789abcdef";
  const player = { balance: 700, owned: [], profile: publicProfile };
  const client = {
    async rpc(name) {
      if (name === "get_shop_items") return { data: items, error: null };
      if (name === "get_my_player_data") return { data: player, error: null };
      if (name === "purchase_shop_item") {
        player.balance = 450;
        player.owned = ["gradient_sunset"];
        return { data: { ok: true, message: "Purchased!" }, error: null };
      }
      if (name === "redeem_promo_code") {
        player.balance += 100;
        return { data: { ok: true, message: "Promo applied!" }, error: null };
      }
      if (name === "get_public_player_profile") return { data: publicProfile, error: null };
      if (name === "is_community_moderator") return { data: false, error: null };
      return { data: true, error: null };
    },
  };

  window.NDCommunity.configure({
    client,
    getUser: () => ({ id: userId }),
    getEditor: () => ({ name: "Test", objs: [] }),
    loadHostedLevel: () => false,
    applyProfile() {},
    openSignIn() {},
  });
  window.NDCommunity.open("shop");
  await new Promise(setImmediate);

  const content = elements.get("community-content");
  const status = elements.get("community-status");
  assert.equal(content.children.find((child) => child.className === "community-shop-grid").children.length, 2);
  assert.equal(find(content, (element) => element.className.startsWith("community-item-preview")).style.background,
    "linear-gradient(135deg, #ff4f81, #ffb347)");
  assert.ok(find(content, (element) => element.className.includes("community-item-preview-effect")));

  const buy = find(content, (element) => element.tagName === "button" && element.textContent === "Buy");
  await buy.dispatch("click");
  assert.equal(status.textContent, "Purchased!");
  assert.equal(find(content, (element) => element.tagName === "button" && element.textContent === "Owned").disabled, true);
  assert.equal(find(content, (element) => element.className === "community-shop-balance").textContent, "Your orb balance450 orbs");

  const form = find(content, (element) => element.tagName === "form");
  const code = find(form, (element) => element.tagName === "input");
  code.value = "TEST-CODE";
  await form.dispatch("submit");
  assert.equal(status.textContent, "Promo applied!");

  window.NDCommunity.open("profile");
  await new Promise(setImmediate);
  const sharedUrls = findAll(content, (element) => element.tagName === "input")
    .map((input) => input.value)
    .filter((value) => typeof value === "string" && value.startsWith("http://localhost:8000/"));
  assert.ok(sharedUrls.includes("http://localhost:8000/"));
  assert.ok(sharedUrls.includes(`http://localhost:8000/?player=${userId}`));

  window.NDCommunity.open("profile", userId);
  await new Promise(setImmediate);
  assert.ok(find(content, (element) => element.textContent.includes("NeonTester")));

  console.log("Player Hub shop UI tests passed");
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
