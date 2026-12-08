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

  reset() {
    this.resetCalled = true;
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
  const tabs = [
    "profile", "achievements", "shop", "levels", "bug-report", "security", "moderation", "admin",
  ].map((page) => {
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
    confirm: () => true,
  };
  Object.defineProperty(global, "navigator", {
    configurable: true,
    value: { clipboard: { async writeText() {} } },
  });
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
  let moderator = false;
  const calls = [];
  const client = {
    auth: {
      async registerPasskey() {
        return { data: { id: "passkey-1", friendly_name: "Test passkey" }, error: null };
      },
      passkey: {
        async list() {
          return {
            data: [{ id: "passkey-1", friendly_name: "Test passkey", created_at: "2025-01-01T00:00:00Z" }],
            error: null,
          };
        },
        async delete() {
          return { data: null, error: null };
        },
      },
    },
    async rpc(name, args) {
      calls.push({ name, args });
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
      if (name === "is_community_moderator") return { data: moderator, error: null };
      if (name === "get_bug_report_queue") {
        return {
          data: [{
            report_id: "report-1",
            category: "editor",
            reporter: "Tester",
            created_at: "2025-01-01T00:00:00Z",
            title: "Editor issue",
            details: "The editor did not save my level.",
          }],
          error: null,
        };
      }
      if (name === "get_community_moderation_queue") return { data: [], error: null };
      if (name === "submit_bug_report") return { data: "report-2", error: null };
      if (name === "create_admin_promo_code") {
        return {
          data: { code: "NEON1234", orb_amount: args.p_orb_amount, max_uses: args.p_max_uses },
          error: null,
        };
      }
      return { data: true, error: null };
    },
  };

  window.NDCommunity.configure({
    client,
    getUser: () => ({ id: userId }),
    isDiscordActivity: false,
    getEditor: () => ({ name: "Test", objs: [] }),
    loadHostedLevel: () => false,
    applyProfile() {},
    openSignIn() {},
  });
  window.NDCommunity.open("shop");
  await new Promise(setImmediate);

  const content = elements.get("community-content");
  const status = elements.get("community-status");
  const adminTab = tabs.find((tab) => tab.dataset.communityPage === "admin");
  const reportTab = tabs.find((tab) => tab.dataset.communityPage === "bug-report");
  const securityTab = tabs.find((tab) => tab.dataset.communityPage === "security");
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

  window.NDCommunity.open("bug-report");
  await new Promise(setImmediate);
  const reportForm = find(content, (element) => element.tagName === "form");
  const reportCategory = find(reportForm, (element) => element.tagName === "select");
  reportCategory.value = "gameplay";
  const reportTitle = find(reportForm, (element) => element.tagName === "input");
  reportTitle.value = "A bug title";
  const details = find(reportForm, (element) => element.tagName === "textarea");
  details.value = "This is a detailed report with steps to reproduce.";
  await reportForm.dispatch("submit");
  assert.ok(calls.some((call) =>
    call.name === "submit_bug_report" &&
    call.args.p_title === "A bug title" &&
    call.args.p_details === details.value
  ));
  assert.equal(status.textContent, "Bug report sent. Thank you for helping improve Neon Dash.");

  window.NDCommunity.open("security");
  await new Promise(setImmediate);
  assert.ok(find(content, (element) => element.textContent.includes("Test passkey")));
  const register = find(content, (element) => element.tagName === "button" && element.textContent === "Add a passkey");
  await register.dispatch("click");
  assert.match(status.textContent, /Passkey added/);

  moderator = true;
  window.NDCommunity.open("admin");
  await new Promise(setImmediate);
  assert.equal(adminTab.hidden, false);
  assert.ok(find(content, (element) => element.textContent.includes("The editor did not save my level.")));
  const promoForm = find(content, (element) => element.tagName === "form");
  const promoInputs = findAll(promoForm, (element) => element.tagName === "input");
  promoInputs[0].value = "200";
  promoInputs[1].value = "3";
  await promoForm.dispatch("submit");
  assert.ok(find(content, (element) => element.textContent.includes("NEON1234")));
  assert.match(status.textContent, /Code generated/);

  window.NDCommunity.configure({
    client,
    getUser: () => ({ id: userId }),
    isDiscordActivity: true,
    getEditor: () => ({ name: "Test", objs: [] }),
    loadHostedLevel: () => false,
    applyProfile() {},
    openSignIn() {},
  });
  window.NDCommunity.open("profile");
  await new Promise(setImmediate);
  assert.equal(reportTab.hidden, true);
  assert.equal(securityTab.hidden, true);
  assert.equal(adminTab.hidden, true);
  window.NDCommunity.open("bug-report");
  await new Promise(setImmediate);
  assert.equal(find(content, (element) => element.tagName === "form"), null);
  assert.match(status.textContent, /not in Discord Activity/);
  window.NDCommunity.open("admin");
  await new Promise(setImmediate);
  assert.match(status.textContent, /admin panel is available on the website/);

  console.log("Player Hub UI tests passed");
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
