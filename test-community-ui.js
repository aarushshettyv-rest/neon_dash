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
    "profile", "friends", "achievements", "shop", "levels", "bug-report", "security", "moderation", "admin",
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
      item_id: "gradient_aurora",
      title: "Aurora Gradient",
      item_type: "gradient",
      price: 400,
      item_data: { from: "#00e5ff", to: "#a66bff" },
    },
    {
      item_id: "gradient_deep_space",
      title: "Deep Space",
      item_type: "gradient",
      price: 550,
      item_data: { from: "#182848", to: "#7b2ff7" },
    },
    {
      item_id: "gradient_toxic_bloom",
      title: "Toxic Bloom",
      item_type: "gradient",
      price: 450,
      item_data: { from: "#39e98a", to: "#d4ff4f" },
    },
    {
      item_id: "gradient_candy_neon",
      title: "Candy Neon",
      item_type: "gradient",
      price: 500,
      item_data: { from: "#ff4fa3", to: "#8c52ff" },
    },
    {
      item_id: "effect_spark",
      title: "Spark Trail",
      item_type: "effect",
      price: 500,
      item_data: { color: "#ffd43b", style: "spark" },
    },
    {
      item_id: "effect_pulse",
      title: "Pulse Aura",
      item_type: "effect",
      price: 300,
      item_data: { color: "#44ddff", style: "pulse" },
    },
    {
      item_id: "effect_crimson_pulse",
      title: "Crimson Pulse",
      item_type: "effect",
      price: 400,
      item_data: { color: "#ff4f6d", style: "pulse" },
    },
    {
      item_id: "effect_violet_spark",
      title: "Violet Comet",
      item_type: "effect",
      price: 650,
      item_data: { color: "#b58aff", style: "spark" },
    },
    {
      item_id: "effect_mint_spark",
      title: "Mint Spark",
      item_type: "effect",
      price: 600,
      item_data: { color: "#62ffd2", style: "spark" },
    },
    {
      item_id: "effect_power_surge",
      title: "Power Surge",
      item_type: "effect",
      price: 750,
      item_data: { color: "#ff8b38", style: "power" },
    },
    {
      item_id: "ship_kunai",
      title: "Kunai",
      item_type: "ship",
      price: 800,
      item_data: { style: "kunai", color: "#ff643d" },
    },
    {
      item_id: "trail_shuriken",
      title: "Shuriken Trail",
      item_type: "trail",
      price: 700,
      item_data: { style: "shuriken", color: "#ff643d" },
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
  const friendshipData = {
    friends: [{ user_id: "friend-id", username: "ExistingFriend", online: true }],
    incoming: [
      { user_id: "incoming-id", username: "IncomingFriend" },
      { user_id: "decline-id", username: "DeclineFriend" },
    ],
    outgoing: [{ user_id: "outgoing-id", username: "PendingFriend" }],
  };
  const searchPlayer = { user_id: "search-result-id", username: "SearchFriend", online: false };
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
      if (name === "get_my_friends") return { data: friendshipData, error: null };
      if (name === "search_public_player_profiles") return { data: [searchPlayer], error: null };
      if (name === "send_friend_request") {
        friendshipData.outgoing.push(searchPlayer);
        return { data: null, error: null };
      }
      if (name === "respond_friend_request") {
        friendshipData.incoming = friendshipData.incoming.filter(
          (entry) => entry.user_id !== args.p_requester_id
        );
        if (args.p_accept) {
          friendshipData.friends.push({
            user_id: args.p_requester_id,
            username: args.p_requester_id === "incoming-id" ? "IncomingFriend" : "DeclineFriend",
            online: false,
          });
        }
        return { data: null, error: null };
      }
      if (name === "cancel_friend_request") {
        friendshipData.outgoing = friendshipData.outgoing.filter(
          (entry) => entry.user_id !== args.p_recipient_id
        );
        return { data: null, error: null };
      }
      if (name === "remove_friend") {
        friendshipData.friends = friendshipData.friends.filter(
          (entry) => entry.user_id !== args.p_friend_id
        );
        return { data: null, error: null };
      }
      if (name === "set_player_profile") return { data: player, error: null };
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
  assert.equal(content.children.find((child) => child.className === "community-shop-grid").children.length, 13);
  assert.equal(find(content, (element) => element.className.startsWith("community-item-preview")).style.background,
    "linear-gradient(135deg, #ff4f81, #ffb347)");
  assert.ok(find(content, (element) => element.className.includes("community-item-preview-effect")));
  assert.ok(find(content, (element) => element.className.includes("community-item-preview-ship")));
  assert.ok(find(content, (element) => element.className.includes("community-item-preview-trail")));
  assert.equal(
    find(content, (element) => element.className.includes("community-item-preview-ship"))
      .style["--item-color"],
    "#ff643d"
  );
  assert.ok(find(content, (element) => element.textContent === "Power Surge"));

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

  player.owned = ["ship_kunai", "trail_shuriken"];
  window.NDCommunity.open("profile");
  await new Promise(setImmediate);
  const profileForm = find(content, (element) => element.tagName === "form");
  const shipField = findAll(profileForm, (element) => element.tagName === "label")
    .find((label) => label.textContent.startsWith("Owned ship"));
  const trailField = findAll(profileForm, (element) => element.tagName === "label")
    .find((label) => label.textContent.startsWith("Owned trail"));
  assert.ok(shipField);
  assert.ok(trailField);
  find(shipField, (element) => element.tagName === "select").value = "ship_kunai";
  find(trailField, (element) => element.tagName === "select").value = "trail_shuriken";
  await profileForm.dispatch("submit");
  const profileCall = calls.find((call) => call.name === "set_player_profile");
  assert.equal(profileCall.args.p_ship_item, "ship_kunai");
  assert.equal(profileCall.args.p_trail_item, "trail_shuriken");

  window.NDCommunity.open("profile");
  await new Promise(setImmediate);
  const sharedUrls = findAll(content, (element) => element.tagName === "input")
    .map((input) => input.value)
    .filter((value) => typeof value === "string" && value.startsWith("http://localhost:8000/"));
  assert.ok(sharedUrls.includes("http://localhost:8000/"));
  assert.ok(sharedUrls.includes(`http://localhost:8000/?player=${userId}`));

  const searchForm = findAll(content, (element) => element.tagName === "form")
    .find((formElement) => find(formElement, (element) => element.type === "search"));
  const searchInput = find(searchForm, (element) => element.type === "search");
  searchInput.value = "Search";
  await searchForm.dispatch("submit");
  const addFriend = find(content, (element) => element.tagName === "button" && element.textContent === "Add friend");
  assert.ok(addFriend);
  await addFriend.dispatch("click");
  assert.ok(calls.some((call) =>
    call.name === "send_friend_request" && call.args.p_recipient_id === searchPlayer.user_id
  ));
  assert.equal(status.textContent, "Friend request sent.");

  const friendsTab = tabs.find((tab) => tab.dataset.communityPage === "friends");
  await friendsTab.dispatch("click");
  await new Promise(setImmediate);
  assert.ok(find(content, (element) => element.textContent.includes("IncomingFriend")));
  const acceptRequest = find(content, (element) => element.tagName === "button" && element.textContent === "Accept");
  await acceptRequest.dispatch("click");
  await new Promise(setImmediate);
  assert.ok(calls.some((call) =>
    call.name === "respond_friend_request" &&
    call.args.p_requester_id === "incoming-id" &&
    call.args.p_accept === true
  ));
  const declineRequest = find(content, (element) => element.tagName === "button" && element.textContent === "Decline");
  await declineRequest.dispatch("click");
  await new Promise(setImmediate);
  assert.ok(calls.some((call) =>
    call.name === "respond_friend_request" &&
    call.args.p_requester_id === "decline-id" &&
    call.args.p_accept === false
  ));
  const cancelRequest = find(content, (element) => element.tagName === "button" && element.textContent === "Cancel request");
  await cancelRequest.dispatch("click");
  await new Promise(setImmediate);
  assert.ok(calls.some((call) => call.name === "cancel_friend_request"));
  const removeFriend = find(content, (element) => element.tagName === "button" && element.textContent === "Remove friend");
  await removeFriend.dispatch("click");
  await new Promise(setImmediate);
  assert.ok(calls.some((call) => call.name === "remove_friend"));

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
